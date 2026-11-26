"""
Sign-in for the hosted app: Google (OIDC via Streamlit's native `st.login`) or a
6-digit one-time code e-mailed to any address. Both resolve to ONE user record
per e-mail address, so a person sees the same history either way.

Google      configured by the `[auth]` section of .streamlit/secrets.toml, which
            `start.py` writes from GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET /
            AUTH_COOKIE_SECRET. Streamlit keeps its own signed identity cookie.
Email OTP   SMTP_USER / SMTP_PASSWORD (+ SMTP_HOST / SMTP_PORT / SMTP_FROM).
            Codes are 6 digits, stored only as an HMAC, expire in 10 minutes,
            allow 5 attempts, and are rate-limited per address and per server.
            A verified code creates a server-side session (14 days) whose random
            token lives in the `cp_session` cookie; only its SHA-256 is stored, so
            signing out revokes it immediately.
Local dev   CP_AUTH_DISABLED=1 signs you in as a local user (never set it in production).
"""

from __future__ import annotations

import os
import re
import secrets
import time
from typing import Any, Dict, Optional, Tuple

import streamlit as st

from controlplane.api import otp
from controlplane.app import store

COOKIE = "cp_session"
SESSION_TTL_S = 14 * 86400
OTP_RESEND_COOLDOWN_S = 45
OTP_TTL_S = otp.OTP_TTL_S


def _flag(name: str) -> bool:
    return os.getenv(name, "").strip().lower() in {"1", "true", "yes", "on"}


# ------------------------------------------------------------- configuration ----
def google_configured() -> bool:
    try:
        auth = st.secrets.get("auth", {})
        return bool(auth) and "google" in auth and bool(auth.get("redirect_uri"))
    except Exception:
        return False


def smtp_configured() -> bool:
    return otp.smtp_configured() or otp.dev_echo()


def auth_disabled() -> bool:
    return _flag("CP_AUTH_DISABLED")


# ------------------------------------------------------------- current user ----
def _cookie_token() -> str:
    try:
        return (st.context.cookies.get(COOKIE) or "").strip()
    except Exception:
        return ""


def current_user() -> Optional[Dict[str, Any]]:
    ss = st.session_state
    if ss.get("cp_user"):
        return ss["cp_user"]

    if auth_disabled():
        ss["cp_user"] = store.upsert_user("dev@localhost", "Local developer", "dev")
        return ss["cp_user"]

    if google_configured():
        try:
            if st.user.is_logged_in:
                email = (st.user.get("email") or "").strip().lower()
                if email and st.user.get("email_verified", True) is not False:
                    ss["cp_user"] = store.upsert_user(email, st.user.get("name") or "", "google")
                    return ss["cp_user"]
        except Exception:
            pass

    tok = _cookie_token()
    if tok:
        row = store.session_user(tok)
        if row:
            ss["cp_user"] = {"id": row["id"], "email": row["email"],
                             "name": row["name"] or row["email"].split("@")[0], "provider": "email"}
            ss["cp_token"] = tok
            return ss["cp_user"]
    return None


def logout() -> None:
    ss = st.session_state
    user = ss.get("cp_user") or {}
    tok = ss.get("cp_token") or _cookie_token()
    if tok:
        try:
            store.delete_session(tok)
        except Exception:
            pass
    for k in list(ss.keys()):
        del ss[k]
    if user.get("provider") == "google" and google_configured():
        st.logout()                      # clears Streamlit's identity cookie + reloads
        return
    ss["_cookie_op"] = ("clear", "")
    st.rerun()


def apply_pending_cookie() -> None:
    """Set/clear the OTP session cookie in the browser. Runs in a same-origin
    component iframe (Streamlit's sandbox includes allow-same-origin)."""
    op = st.session_state.pop("_cookie_op", None)
    if not op:
        return
    import streamlit.components.v1 as components

    kind, token = op
    if kind == "set" and re.fullmatch(r"[A-Za-z0-9_\-]{20,128}", token or ""):
        js = (f'var d=window.parent.document;'
              f'd.cookie="{COOKIE}={token}; Path=/; Max-Age={int(SESSION_TTL_S)}; SameSite=Lax"'
              f'+(window.parent.location.protocol==="https:"?"; Secure":"");')
    else:
        js = (f'var d=window.parent.document;'
              f'd.cookie="{COOKIE}=; Path=/; Max-Age=0; SameSite=Lax"'
              f'+(window.parent.location.protocol==="https:"?"; Secure":"");')
    components.html(f"<script>{js}</script>", height=0)


# --------------------------------------------------------------------- OTP ----
smtp_selftest = otp.smtp_selftest


def send_code(email: str) -> Tuple[bool, str]:
    """Streamlit wrapper: per-session resend cool-down + remember the address."""
    ss = st.session_state
    last = ss.get("_otp_last_send", 0.0)
    if time.time() - last < OTP_RESEND_COOLDOWN_S:
        return False, f"Please wait {int(OTP_RESEND_COOLDOWN_S - (time.time() - last))}s before requesting another code."
    ok, msg = otp.request_code(email)
    if ok:
        ss["_otp_last_send"] = time.time()
        ss["_otp_email"] = (email or "").strip().lower()
    return ok, msg


def verify_code(email: str, code: str) -> Tuple[bool, str]:
    """Streamlit wrapper: on success create the server-side session + cookie."""
    user, msg = otp.check_code(email, code)
    if user is None:
        return False, msg
    token = secrets.token_urlsafe(32)
    store.create_session(user["id"], token, SESSION_TTL_S)
    ss = st.session_state
    ss["cp_user"] = user
    ss["cp_token"] = token
    ss["_cookie_op"] = ("set", token)
    ss.pop("_otp_email", None)
    return True, msg


# -------------------------------------------------------------------- page ----
def render_login() -> None:
    """The sign-in page shown to anonymous visitors."""
    st.markdown(
        """<div class="cp-hero" style="max-width:640px;margin:40px auto 18px">
          <h1>🛡️ ControlPlane.ai</h1>
          <p>Real-time AI governance over a multi-knowledge-base RAG system: guardrails,
          semantic cache, agentic routing, hallucination checks (RAGAS · XGBoost · entity drift),
          responsibility &amp; toxicity screening, self-reflection and human-in-the-loop.</p>
          <p style="margin-top:10px">Sign in to try it. Your conversations are private to your account.</p>
        </div>""",
        unsafe_allow_html=True,
    )
    _, mid, _ = st.columns([1, 2, 1])
    with mid:
        if google_configured():
            if st.button("Continue with Google", type="primary", use_container_width=True,
                         icon=":material/login:"):
                st.login("google")
        if smtp_configured():
            if google_configured():
                st.markdown("<div style='text-align:center;color:#7183a6;margin:10px 0'>or sign in with "
                            "any e-mail</div>", unsafe_allow_html=True)
            pending = st.session_state.get("_otp_email")
            if not pending:
                with st.form("otp_send", border=True):
                    email = st.text_input("E-mail address", placeholder="you@example.com")
                    if st.form_submit_button("Send me a sign-in code", use_container_width=True):
                        with st.spinner("Sending code…"):
                            ok, msg = send_code(email)
                        (st.success if ok else st.error)(msg)
                        if ok:
                            st.rerun()
            else:
                st.info(f"We sent a 6-digit code to **{pending}**. Check your inbox (and spam).")
                with st.form("otp_verify", border=True):
                    code = st.text_input("6-digit code", max_chars=6, placeholder="123456")
                    if st.form_submit_button("Verify & sign in", type="primary", use_container_width=True):
                        ok, msg = verify_code(pending, code)
                        if ok:
                            st.rerun()
                        st.error(msg)
                c1, c2 = st.columns(2)
                if c1.button("Resend code", use_container_width=True):
                    ok, msg = send_code(pending)
                    (st.success if ok else st.error)(msg)
                if c2.button("Use another e-mail", use_container_width=True):
                    st.session_state.pop("_otp_email", None)
                    st.rerun()
        if not google_configured() and not smtp_configured():
            st.error("Sign-in is not configured on this server. Set GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET "
                     "/ AUTH_COOKIE_SECRET and/or SMTP_USER / SMTP_PASSWORD (see DEPLOYMENT.md). "
                     "For local development only, set CP_AUTH_DISABLED=1.")
        host = os.getenv("SPACE_HOST", "").strip()
        if host:
            st.caption(f"Sign-in doesn't work inside an embedded frame. If the Google window doesn't open, "
                       f"[open the app in its own tab](https://{host}).")
