"""Per-user isolation + auth storage + per-run graph threads (mock LLM)."""

from __future__ import annotations

import hashlib
import time

import pytest


@pytest.fixture()
def store(tmp_path, monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("CP_DB_PATH", str(tmp_path / "t.db"))
    from controlplane.app import store as s

    s._engine, s._initialised = None, False
    yield s
    s._engine, s._initialised = None, False


def test_threads_are_private_per_user(store):
    a = store.upsert_user("Alice@Example.com", "Alice", "google")
    b = store.upsert_user("bob@example.com", "", "email")
    assert store.upsert_user("alice@example.com", "", "email")["id"] == a["id"]   # one user per e-mail

    ta = store.create_thread(a["id"], "alice question")
    store.add_message(a["id"], ta, "user", "secret alice question")
    store.add_message(a["id"], ta, "assistant", "answer", payload={"verdict": "SAFE"},
                      state={"final_answer": "answer", "_next": "x"})

    assert [t["id"] for t in store.list_threads(a["id"])] == [ta]
    assert store.list_threads(b["id"]) == []
    assert not store.owns_thread(b["id"], ta)
    hist_b, state_b = store.load_thread(b["id"], ta)
    assert hist_b == [] and state_b == {}
    with pytest.raises(PermissionError):
        store.add_message(b["id"], ta, "user", "intrusion")
    store.delete_thread(b["id"], ta)                     # not the owner -> no effect
    hist_a, state_a = store.load_thread(a["id"], ta)
    assert [m["content"] for m in hist_a] == ["secret alice question", "answer"]
    assert hist_a[1]["verdict"] == "SAFE"
    assert state_a == {"final_answer": "answer"}         # private keys stripped
    assert store.count_user_queries_since(a["id"], time.time() - 60) == 1
    assert store.count_user_queries_since(b["id"], time.time() - 60) == 0


def test_sessions_and_otp(store):
    u = store.upsert_user("carol@example.com", "", "email")
    store.create_session(u["id"], "tok-123456789012345678901234", 60)
    assert store.session_user("tok-123456789012345678901234")["id"] == u["id"]
    assert store.session_user("wrong-token") is None
    store.delete_session("tok-123456789012345678901234")
    assert store.session_user("tok-123456789012345678901234") is None

    h = lambda c: hashlib.sha256(c.encode()).hexdigest()  # noqa: E731
    store.otp_store("carol@example.com", h("111111"), 600)
    assert store.otp_check("carol@example.com", h("000000"), 3) == "invalid"
    assert store.otp_check("carol@example.com", h("111111"), 3) == "ok"
    assert store.otp_check("carol@example.com", h("111111"), 3) == "expired"   # single use

    store.otp_store("carol@example.com", h("222222"), 600)
    for _ in range(2):
        assert store.otp_check("carol@example.com", h("999999"), 3) == "invalid"
    assert store.otp_check("carol@example.com", h("999999"), 3) == "locked"
    assert store.otp_check("carol@example.com", h("222222"), 3) == "expired"   # locked code is dead

    store.otp_store("carol@example.com", h("333333"), -1)                      # already expired
    assert store.otp_check("carol@example.com", h("333333"), 3) == "expired"


def test_semantic_cache_is_isolated_per_user():
    from controlplane.cache import get_cache

    a, b = get_cache("user-a"), get_cache("user-b")
    a.clear(), b.clear()
    assert a is not b and get_cache("user-a") is a
    a.add("How do I get a refund for my order?", "Alice's cached answer", meta={"selected_kb": "customer_support"})
    assert a.lookup("How do I get a refund for my order?") is not None
    assert b.lookup("How do I get a refund for my order?") is None
    b.clear()
    assert len(a) == 1                                    # clearing B leaves A untouched
    a.clear()


def test_each_run_gets_a_fresh_graph_thread():
    from controlplane.app.runner import has_checkpoint, stream_run

    def run(q):
        final = None
        for kind, payload in stream_run(q, "chat-1", cache_ns="iso-test"):
            if kind == "final":
                final = payload
        return final

    s1 = run("How do I get a refund for my order?")
    s2 = run("How do I reset my password?")
    # stages / LLM calls of query 1 must not leak into query 2 (same chat thread)
    assert s2["stages_visited"].count("guardrails") == 1
    assert len(s2.get("llm_calls", [])) <= len(s1.get("llm_calls", [])) + 3
    assert s2["original_query"] == "How do I reset my password?"
    assert not has_checkpoint("chat-1")
