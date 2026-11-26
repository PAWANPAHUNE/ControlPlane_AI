"""Backend API: tokens, OTP, run_chat, FastAPI routes (mock LLM via conftest)."""

from __future__ import annotations

import pytest


@pytest.fixture()
def store(tmp_path, monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("CP_DB_PATH", str(tmp_path / "t.db"))
    from controlplane.app import store as s

    s._engine, s._initialised = None, False
    yield s
    s._engine, s._initialised = None, False


def test_token_roundtrip_and_tamper():
    from controlplane.api.tokens import mint_user_token, verify_user_token

    u = {"id": "u1", "email": "a@x.io", "name": "A"}
    t = mint_user_token(u, "s3cret", ttl_s=60, now=1000.0)
    assert t.startswith("cp1.")
    p = verify_user_token(t, "s3cret", now=1030.0)
    assert p == {"uid": "u1", "email": "a@x.io", "name": "A", "exp": 1060}
    assert verify_user_token(t, "s3cret", now=1061.0) is None          # expired
    assert verify_user_token(t, "other", now=1030.0) is None           # wrong secret
    assert verify_user_token(t[:-2] + "zz", "s3cret", now=1030.0) is None
    assert verify_user_token("garbage", "s3cret") is None
