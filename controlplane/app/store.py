"""
Per-user persistence: users, sign-in sessions, email OTPs, chat threads, messages.

Backend
-------
* `DATABASE_URL` set (production)  -> Postgres, e.g. a free Neon database.
  `postgres://` / `postgresql://` URLs are normalised to the psycopg3 driver.
* not set (local dev)              -> SQLite file at `CP_DB_PATH`
  (default `<repo>/.data/controlplane.db`).

Isolation
---------
Every thread/message query is filtered by `user_id`, and every thread lookup
checks ownership, so one user can never read, list, or delete another user's
history - even by guessing a thread id.

Timestamps are float epoch seconds (portable across SQLite/Postgres).
"""

from __future__ import annotations

import hashlib
import json
import os
import threading
import time
import uuid
from typing import Any, Dict, List, Optional

from sqlalchemy import (
    Boolean, Column, Float, Index, Integer, MetaData, String, Table, Text,
    create_engine, delete, func, insert, select, update,
)
from sqlalchemy.engine import Engine

from controlplane.config import REPO_ROOT

_meta = MetaData()

users = Table(
    "cp_users", _meta,
    Column("id", String(40), primary_key=True),
    Column("email", String(320), nullable=False, unique=True),
    Column("name", String(200), nullable=False, default=""),
    Column("provider", String(20), nullable=False, default=""),   # google | email
    Column("created_at", Float, nullable=False),
    Column("last_login_at", Float, nullable=False),
)

sessions = Table(
    "cp_sessions", _meta,
    Column("token_hash", String(64), primary_key=True),          # sha256 of the cookie token
    Column("user_id", String(40), nullable=False, index=True),
    Column("created_at", Float, nullable=False),
    Column("expires_at", Float, nullable=False),
)

otps = Table(
    "cp_otps", _meta,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("email", String(320), nullable=False, index=True),
    Column("code_hash", String(64), nullable=False),
    Column("created_at", Float, nullable=False),
    Column("expires_at", Float, nullable=False),
    Column("attempts", Integer, nullable=False, default=0),
    Column("consumed", Boolean, nullable=False, default=False),
)

threads = Table(
    "cp_threads", _meta,
    Column("id", String(40), primary_key=True),
    Column("user_id", String(40), nullable=False),
    Column("title", String(200), nullable=False, default="New chat"),
    Column("created_at", Float, nullable=False),
    Column("updated_at", Float, nullable=False),
    Index("ix_cp_threads_user_updated", "user_id", "updated_at"),
)

messages = Table(
    "cp_messages", _meta,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("thread_id", String(40), nullable=False),
    Column("user_id", String(40), nullable=False),
    Column("role", String(16), nullable=False),                   # user | assistant
    Column("content", Text, nullable=False),
    Column("payload", Text, nullable=True),                       # JSON: verdict, badges, meta
    Column("state", Text, nullable=True),                         # JSON: pipeline state (assistant)
    Column("created_at", Float, nullable=False),
    Index("ix_cp_messages_thread", "thread_id", "id"),
    Index("ix_cp_messages_user_time", "user_id", "created_at"),
)

_engine: Optional[Engine] = None
_init_lock = threading.Lock()
_initialised = False


def _db_url() -> str:
    url = os.getenv("DATABASE_URL", "").strip()
    if url:
        if url.startswith("postgres://"):
            url = "postgresql+psycopg://" + url[len("postgres://"):]
        elif url.startswith("postgresql://"):
            url = "postgresql+psycopg://" + url[len("postgresql://"):]
        return url
    path = os.getenv("CP_DB_PATH", str(REPO_ROOT / ".data" / "controlplane.db"))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    return f"sqlite:///{path}"


def backend_name() -> str:
    return "postgres" if _db_url().startswith("postgresql") else "sqlite"


def engine() -> Engine:
    global _engine
    if _engine is None:
        url = _db_url()
        if url.startswith("sqlite"):
            _engine = create_engine(url, connect_args={"check_same_thread": False}, future=True)
        else:
            # Neon (and most hosted Postgres) closes idle connections and scales
            # to zero; pre_ping + recycle transparently reconnect after a nap.
            _engine = create_engine(
                url, future=True, pool_pre_ping=True, pool_recycle=240,
                pool_size=3, max_overflow=4, connect_args={"connect_timeout": 15},
            )
    return _engine


def init_db() -> None:
    global _initialised
    if _initialised:
        return
    with _init_lock:
        if not _initialised:
            _meta.create_all(engine())
            _initialised = True


def _now() -> float:
    return time.time()


def _sha(s: str) -> str:
    return hashlib.sha256(s.encode("utf-8")).hexdigest()


# ------------------------------------------------------------------- users ----
def upsert_user(email: str, name: str, provider: str) -> Dict[str, Any]:
    init_db()
    email = email.strip().lower()
    now = _now()
    with engine().begin() as c:
        row = c.execute(select(users).where(users.c.email == email)).mappings().first()
        if row:
            c.execute(update(users).where(users.c.id == row["id"]).values(
                last_login_at=now, provider=provider, name=name or row["name"]))
            uid = row["id"]
            name = name or row["name"]
        else:
            uid = uuid.uuid4().hex
            c.execute(insert(users).values(id=uid, email=email, name=name or "", provider=provider,
                                           created_at=now, last_login_at=now))
    return {"id": uid, "email": email, "name": name or email.split("@")[0], "provider": provider}


def get_user(user_id: str) -> Optional[Dict[str, Any]]:
    init_db()
    with engine().connect() as c:
        row = c.execute(select(users).where(users.c.id == user_id)).mappings().first()
    return dict(row) if row else None


# ----------------------------------------------------------------- sessions ----
def create_session(user_id: str, token: str, ttl_s: float) -> None:
    init_db()
    now = _now()
    with engine().begin() as c:
        c.execute(delete(sessions).where(sessions.c.expires_at < now))   # opportunistic GC
        c.execute(insert(sessions).values(token_hash=_sha(token), user_id=user_id,
                                          created_at=now, expires_at=now + ttl_s))


def session_user(token: str) -> Optional[Dict[str, Any]]:
    if not token:
        return None
    init_db()
    with engine().connect() as c:
        row = c.execute(
            select(users).join(sessions, sessions.c.user_id == users.c.id)
            .where(sessions.c.token_hash == _sha(token), sessions.c.expires_at > _now())
        ).mappings().first()
    return dict(row) if row else None


def delete_session(token: str) -> None:
    if not token:
        return
    init_db()
    with engine().begin() as c:
        c.execute(delete(sessions).where(sessions.c.token_hash == _sha(token)))


# --------------------------------------------------------------------- OTPs ----
def otp_count_since(email: str, since: float) -> int:
    init_db()
    with engine().connect() as c:
        return int(c.execute(select(func.count()).select_from(otps).where(
            otps.c.email == email, otps.c.created_at >= since)).scalar() or 0)


def otp_store(email: str, code_hash: str, ttl_s: float) -> None:
    init_db()
    now = _now()
    with engine().begin() as c:
        c.execute(delete(otps).where(otps.c.created_at < now - 86400))    # keep a day for rate limits
        # only the newest code is valid
        c.execute(update(otps).where(otps.c.email == email, otps.c.consumed.is_(False))
                  .values(consumed=True))
        c.execute(insert(otps).values(email=email, code_hash=code_hash, created_at=now,
                                      expires_at=now + ttl_s, attempts=0, consumed=False))


def otp_check(email: str, code_hash: str, max_attempts: int) -> str:
    """Returns 'ok' | 'invalid' | 'expired' | 'locked'. Consumes the code on success
    and after too many wrong attempts."""
    import hmac

    init_db()
    now = _now()
    with engine().begin() as c:
        row = c.execute(
            select(otps).where(otps.c.email == email, otps.c.consumed.is_(False))
            .order_by(otps.c.id.desc()).limit(1)
        ).mappings().first()
        if not row or row["expires_at"] < now:
            return "expired"
        if row["attempts"] >= max_attempts:
            c.execute(update(otps).where(otps.c.id == row["id"]).values(consumed=True))
            return "locked"
        if hmac.compare_digest(row["code_hash"], code_hash):
            c.execute(update(otps).where(otps.c.id == row["id"]).values(consumed=True))
            return "ok"
        attempts = row["attempts"] + 1
        c.execute(update(otps).where(otps.c.id == row["id"]).values(
            attempts=attempts, consumed=attempts >= max_attempts))
        return "locked" if attempts >= max_attempts else "invalid"


# ------------------------------------------------------------------ threads ----
def list_threads(user_id: str, limit: int = 40) -> List[Dict[str, Any]]:
    init_db()
    with engine().connect() as c:
        rows = c.execute(select(threads.c.id, threads.c.title, threads.c.updated_at)
                         .where(threads.c.user_id == user_id)
                         .order_by(threads.c.updated_at.desc()).limit(limit)).mappings().all()
    return [dict(r) for r in rows]


def create_thread(user_id: str, title: str) -> str:
    init_db()
    tid = f"t-{uuid.uuid4().hex[:16]}"
    now = _now()
    with engine().begin() as c:
        c.execute(insert(threads).values(id=tid, user_id=user_id, title=(title or "New chat")[:200],
                                         created_at=now, updated_at=now))
    return tid


def owns_thread(user_id: str, thread_id: str) -> bool:
    init_db()
    with engine().connect() as c:
        return c.execute(select(threads.c.id).where(
            threads.c.id == thread_id, threads.c.user_id == user_id)).first() is not None


def delete_thread(user_id: str, thread_id: str) -> None:
    init_db()
    with engine().begin() as c:
        owned = c.execute(select(threads.c.id).where(
            threads.c.id == thread_id, threads.c.user_id == user_id)).first()
        if owned:
            c.execute(delete(messages).where(messages.c.thread_id == thread_id,
                                             messages.c.user_id == user_id))
            c.execute(delete(threads).where(threads.c.id == thread_id))


# ----------------------------------------------------------------- messages ----
def _json_default(o: Any) -> Any:
    try:
        import numpy as np

        if isinstance(o, np.generic):
            return o.item()
        if isinstance(o, np.ndarray):
            return o.tolist()
    except Exception:
        pass
    if isinstance(o, (set, tuple)):
        return list(o)
    return str(o)


def _dumps(obj: Any) -> Optional[str]:
    if obj is None:
        return None
    return json.dumps(obj, default=_json_default, ensure_ascii=False)


def add_message(user_id: str, thread_id: str, role: str, content: str,
                payload: Optional[Dict[str, Any]] = None,
                state: Optional[Dict[str, Any]] = None) -> None:
    init_db()
    now = _now()
    if state:
        state = {k: v for k, v in state.items() if not str(k).startswith("_")}
    with engine().begin() as c:
        owned = c.execute(select(threads.c.id).where(
            threads.c.id == thread_id, threads.c.user_id == user_id)).first()
        if not owned:
            raise PermissionError("thread does not belong to this user")
        c.execute(insert(messages).values(
            thread_id=thread_id, user_id=user_id, role=role, content=content or "",
            payload=_dumps(payload), state=_dumps(state), created_at=now))
        c.execute(update(threads).where(threads.c.id == thread_id).values(updated_at=now))


def load_thread(user_id: str, thread_id: str) -> tuple[List[Dict[str, Any]], Dict[str, Any]]:
    """(history entries for the chat view, latest assistant pipeline state)."""
    init_db()
    with engine().connect() as c:
        rows = c.execute(
            select(messages.c.role, messages.c.content, messages.c.payload, messages.c.state)
            .where(messages.c.thread_id == thread_id, messages.c.user_id == user_id)
            .order_by(messages.c.id)
        ).mappings().all()
    history: List[Dict[str, Any]] = []
    last_state: Dict[str, Any] = {}
    for r in rows:
        entry: Dict[str, Any] = {"role": r["role"], "content": r["content"]}
        if r["payload"]:
            try:
                entry.update(json.loads(r["payload"]))
            except Exception:
                pass
        history.append(entry)
        if r["state"]:
            try:
                last_state = json.loads(r["state"])
            except Exception:
                pass
    return history, last_state


def count_user_queries_since(user_id: str, since: float) -> int:
    init_db()
    with engine().connect() as c:
        return int(c.execute(select(func.count()).select_from(messages).where(
            messages.c.user_id == user_id, messages.c.role == "user",
            messages.c.created_at >= since)).scalar() or 0)
