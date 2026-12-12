"""
E-mail one-time codes (framework-free; used by the FastAPI service and the
Streamlit app).

Codes are 6 digits, stored only as an HMAC (peppered with AUTH_COOKIE_SECRET
or BACKEND_SECRET), expire after 10 minutes, allow 5 attempts, and are
rate-limited per address (3 / 15 min, 10 / day) and server-wide
(CP_OTP_GLOBAL_PER_HOUR, default 80 - protects the Gmail account).

Hugging Face Spaces block outgoing SMTP, so in production the web app calls
/api/auth/otp/issue and mails the code from Vercel (web/lib/mail.ts).

Sending from here: SMTP_USER / SMTP_PASSWORD (+ SMTP_HOST, SMTP_PORT, SMTP_FROM). When
SMTP is NOT configured and CP_OTP_DEV_ECHO=1 is set (local development / e2e
tests only), no mail is sent and the code is appended to the returned message.
"""

from __future__ import annotations

import hashlib
import hmac
import html
import os
import re
import secrets
import smtplib
import ssl
import threading
import time
from collections import deque
from email.message import EmailMessage
from typing import Any, Callable, Dict, Optional, Tuple

from controlplane.app import store

OTP_TTL_S = 10 * 60
OTP_MAX_ATTEMPTS = 5
OTP_PER_EMAIL_15MIN = 3
OTP_PER_EMAIL_DAY = 10
OTP_GLOBAL_PER_HOUR = int(os.getenv("CP_OTP_GLOBAL_PER_HOUR", "80"))

_EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+\-]{1,64}@[A-Za-z0-9.\-]{1,253}\.[A-Za-z]{2,24}$")
_global_sends: deque = deque()
_global_lock = threading.Lock()
SMTP_TIMEOUT_S = 8        # tried per IP address; must end before the web app's 20 s limit
_FALLBACK_PEPPER = secrets.token_hex(32)


def _pepper() -> bytes:
    return (os.getenv("AUTH_COOKIE_SECRET") or os.getenv("BACKEND_SECRET") or _FALLBACK_PEPPER).encode("utf-8")


def _code_hash(email: str, code: str) -> str:
    return hmac.new(_pepper(), f"{email}|{code}".encode("utf-8"), hashlib.sha256).hexdigest()


def valid_email(email: str) -> bool:
    return bool(_EMAIL_RE.match((email or "").strip()))


def smtp_configured() -> bool:
    return bool(os.getenv("SMTP_USER") and os.getenv("SMTP_PASSWORD"))


def dev_echo() -> bool:
    return (not smtp_configured()
            and os.getenv("CP_OTP_DEV_ECHO", "").strip().lower() in {"1", "true", "yes"})


def _global_allow() -> bool:
    now = time.time()
    with _global_lock:
        while _global_sends and _global_sends[0] < now - 3600:
            _global_sends.popleft()
        if len(_global_sends) >= OTP_GLOBAL_PER_HOUR:
            return False
        _global_sends.append(now)
        return True


def send_mail(to: str, code: str) -> None:
    host = os.getenv("SMTP_HOST", "smtp.gmail.com")
    port = int(os.getenv("SMTP_PORT", "465"))
    user, pwd = os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"]
    sender = os.getenv("SMTP_FROM") or user
    app = os.getenv("CP_APP_NAME", "ControlPlane.ai")

    msg = EmailMessage()
    msg["Subject"] = f"{code} is your {app} sign-in code"
    msg["From"] = f"{app} <{sender}>" if "<" not in sender else sender
    msg["To"] = to
    msg.set_content(
        f"Your {app} sign-in code is: {code}\n\n"
        f"It expires in {OTP_TTL_S // 60} minutes. If you didn't request it, ignore this e-mail."
    )
    msg.add_alternative(
        f"""<div style="font-family:Arial,sans-serif;max-width:420px">
        <p>Your <b>{html.escape(app)}</b> sign-in code is</p>
        <p style="font-size:30px;font-weight:700;letter-spacing:6px;margin:12px 0">{code}</p>
        <p style="color:#555">It expires in {OTP_TTL_S // 60} minutes. If you didn't request it,
        you can ignore this e-mail.</p></div>""",
        subtype="html",
    )
    ctx = ssl.create_default_context()
    if port == 465:
        with smtplib.SMTP_SSL(host, port, context=ctx, timeout=SMTP_TIMEOUT_S) as s:
            s.login(user, pwd)
            s.send_message(msg)
    else:
        with smtplib.SMTP(host, port, timeout=SMTP_TIMEOUT_S) as s:
            s.starttls(context=ctx)
            s.login(user, pwd)
            s.send_message(msg)


def smtp_selftest() -> Tuple[bool, str]:
    """Log in to the SMTP server without sending anything."""
    host = os.getenv("SMTP_HOST", "smtp.gmail.com")
    port = int(os.getenv("SMTP_PORT", "465"))
    try:
        ctx = ssl.create_default_context()
        if port == 465:
            with smtplib.SMTP_SSL(host, port, context=ctx, timeout=15) as s:
                s.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
        else:
            with smtplib.SMTP(host, port, timeout=15) as s:
                s.starttls(context=ctx)
                s.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
        return True, f"authenticated to {host}:{port}"
    except Exception as e:  # noqa: BLE001
        return False, f"{type(e).__name__}: {str(e)[:120]}"


def request_code(email: str, *, send: Optional[Callable[[str, str], None]] = None) -> Tuple[bool, str]:
    """Generate, store and send a code. Returns (ok, message for the user)."""
    email = (email or "").strip().lower()
    if not valid_email(email):
        return False, "Enter a valid e-mail address."
    now = time.time()
    if store.otp_count_since(email, now - 900) >= OTP_PER_EMAIL_15MIN or \
            store.otp_count_since(email, now - 86400) >= OTP_PER_EMAIL_DAY:
        return False, "Too many codes requested for this address. Try again later or use Google sign-in."
    if not _global_allow():
        return False, "The sign-in service is busy right now. Please try again in a few minutes."
    code = f"{secrets.randbelow(10 ** 6):06d}"
    store.otp_store(email, _code_hash(email, code), OTP_TTL_S)
    base = f"We sent a 6-digit code to {email}. It expires in {OTP_TTL_S // 60} minutes."
    if send is None:
        if dev_echo():
            return True, f"{base} [dev code: {code}]"
        if not smtp_configured():
            return False, "E-mail sign-in is not configured on this server. Please use Google sign-in."
        send = send_mail
    try:
        send(email, code)
    except Exception as e:  # noqa: BLE001
        print(f"[otp] e-mail to @{email.split('@')[-1]} failed: {type(e).__name__}: {e}", flush=True)
        return False, "Couldn't send the e-mail right now. Please try again, or use Google sign-in."
    return True, base


def check_code(email: str, code: str) -> Tuple[Optional[Dict[str, Any]], str]:
    """Verify a code. Returns (user dict, message) on success, (None, reason) otherwise."""
    email = (email or "").strip().lower()
    code = re.sub(r"\D", "", code or "")
    if len(code) != 6:
        return None, "The code has 6 digits."
    res = store.otp_check(email, _code_hash(email, code), OTP_MAX_ATTEMPTS)
    if res == "ok":
        user = store.upsert_user(email, "", "email")
        return {**user, "provider": "email"}, "Signed in."
    if res == "locked":
        return None, "Too many wrong attempts - request a new code."
    if res == "expired":
        return None, "That code has expired - request a new one."
    return None, "That code isn't right. Check the e-mail and try again."
