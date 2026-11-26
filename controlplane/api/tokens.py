"""
Short-lived user tokens shared between the Next.js site and this backend.

Format (identical in web/lib/token.ts):
    cp1.<b64url(payload JSON)>.<b64url(HMAC-SHA256(secret, b64url-payload-string))>
payload = {"uid", "email", "name", "exp"}  (exp = epoch seconds)

The Next.js server mints one from its Auth.js session (TTL 600 s); the browser
presents it to every backend call. Only its HMAC is checked here - no database
lookup, so a token identifies the user even while the DB is waking up.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from typing import Any, Dict, Optional

PREFIX = "cp1"


def _b64u(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _unb64u(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def _sig(encoded_payload: str, secret: str) -> str:
    return _b64u(hmac.new(secret.encode("utf-8"), encoded_payload.encode("utf-8"), hashlib.sha256).digest())


def mint_user_token(user: Dict[str, Any], secret: str, ttl_s: int = 600,
                    now: Optional[float] = None) -> str:
    now = time.time() if now is None else now
    payload = {"uid": str(user["id"]), "email": str(user.get("email", "")),
               "name": str(user.get("name") or ""), "exp": int(now) + int(ttl_s)}
    enc = _b64u(json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8"))
    return f"{PREFIX}.{enc}.{_sig(enc, secret)}"


def verify_user_token(token: str, secret: str, now: Optional[float] = None) -> Optional[Dict[str, Any]]:
    """Payload dict for a well-formed, correctly signed, unexpired token; else None."""
    try:
        prefix, enc, sig = (token or "").split(".")
        if prefix != PREFIX or not hmac.compare_digest(sig, _sig(enc, secret)):
            return None
        payload = json.loads(_unb64u(enc).decode("utf-8"))
        exp = int(payload["exp"])
        if (time.time() if now is None else now) >= exp:
            return None
        return {"uid": str(payload["uid"]), "email": str(payload.get("email", "")),
                "name": str(payload.get("name") or ""), "exp": exp}
    except Exception:
        return None
