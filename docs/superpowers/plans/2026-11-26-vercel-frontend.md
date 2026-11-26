# ControlPlane.ai on Vercel — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Next.js site on Vercel (futuristic UI, Google / e-mail-code sign-in, private per-user history) driving the existing pipeline, which runs as a private FastAPI service inside the Hugging Face Space container.

**Architecture:** The browser talks to the backend directly over SSE with a short-lived HMAC "user token" minted by a Next.js server route from the Auth.js session (so Vercel's function timeout never sits in the streaming path). Next.js server routes talk to the backend's auth endpoints with the shared `BACKEND_SECRET`. All user data (users, threads, messages, per-user cache, OTP codes) stays in the backend's existing `store.py` (Neon Postgres in prod).

**Tech Stack:** Python 3.12 · FastAPI 0.116 · uvicorn · existing LangGraph pipeline · Next.js 16.4 (App Router, TypeScript) · Auth.js `next-auth@5.0.0-beta` · Tailwind CSS 4 · recharts · vitest.

**Spec:** `docs/superpowers/specs/2026-11-26-vercel-frontend-design.md`

## Global Constraints

- Free tiers only: HF Space (Docker, CPU basic), Vercel Hobby, Neon, Gmail SMTP.
- Backend CORS allows only origins in `ALLOWED_ORIGINS` (comma list); `Authorization` header allowed.
- Every non-health backend endpoint requires either the service secret or a valid user token; every thread/message/cache access is filtered by `user_id` from the token (never from the request body).
- User token format (identical in Python and TypeScript): `cp1.<b64url(payload JSON)>.<b64url(HMAC-SHA256(secret, b64url-payload-string))>`, payload `{"uid","email","name","exp"}` with `exp` epoch seconds; TTL 600 s.
- SSE event names: `meta`, `node`, `answer_start`, `token`, `reset`, `answer_done`, `interrupt`, `final`, `error`, `done`. Data is always JSON.
- Per-user hourly question limit `CP_USER_HOURLY_LIMIT` (default 40) enforced in the backend (HTTP 429).
- The Streamlit app keeps working locally (`CP_SERVE=streamlit`); production container serves the API (`CP_SERVE=api`, default).
- Chat input max 2000 chars (backend validates too).

## Review Focus

1. Space asleep / warming: `/api/health` unreachable or `warm.done=false` → site shows a "waking the engine" screen with progress and retries every 3 s; never a blank error. (Task 8)
2. User token expired mid-session (backend 401) → client re-mints once and retries; only then shows "please sign in again". (Task 7)
3. HITL resume after the backend restarted (checkpoint gone) → backend returns `error` event `hitl_expired`; UI tells the user to ask again. (Task 3, 9)
4. E-mail code when SMTP is down / rate-limited → the send route returns the backend's message (`ok=false`), the login form shows it inline and stays usable. (Task 2, 6)
5. Hourly limit reached → backend 429 with JSON `{detail}`; chat shows that message and keeps the history intact. (Task 3, 9)

---

## File map

Backend (new package `controlplane/api/`, reusing `controlplane/app/store.py`, `warm.py`, `runner.py`):
- `controlplane/api/__init__.py` — empty.
- `controlplane/api/tokens.py` — `mint_user_token`, `verify_user_token` (HMAC format above).
- `controlplane/api/otp.py` — e-mail-code logic without Streamlit (moved out of `app/auth.py`): `request_code`, `check_code`, `send_mail`, `smtp_configured`.
- `controlplane/api/chat.py` — `run_chat(...)` generator: persistence + `stream_run` events → `(event, data)` tuples.
- `controlplane/api/server.py` — FastAPI app factory `create_app()`, routes, CORS, auth dependencies.
- `controlplane/app/auth.py` — Streamlit auth now imports from `controlplane/api/otp.py` (no behaviour change).
- `start.py` — serves uvicorn (default) or Streamlit.
- `deploy/requirements.txt` — add `fastapi`, `uvicorn[standard]`.
- `deploy/deploy_hf.py` — `SECRET_KEYS` += `BACKEND_SECRET`, `ALLOWED_ORIGINS`.
- `controlplane/tests/test_api.py`.

Frontend (new directory `web/`, Vercel Root Directory = `web`):
- `web/auth.ts`, `web/app/api/auth/[...nextauth]/route.ts`, `web/app/api/otp/send/route.ts`, `web/app/api/token/route.ts`
- `web/lib/backend.ts` (server-side service calls), `web/lib/token.ts` (mint), `web/lib/sse.ts` (parser), `web/lib/api.ts` (browser client), `web/lib/types.ts`, `web/lib/mull.ts`, `web/lib/stages.ts`
- `web/app/layout.tsx`, `web/app/globals.css`, `web/app/page.tsx`, `web/app/login/page.tsx`
- `web/components/` — `LoginPanel`, `Workspace`, `Sidebar`, `ChatView`, `StageStrip`, `MullTicker`, `Verdict`, `Badges`, `HitlPanel`, `WakeScreen`, `Dashboard`, `WorkflowGraph`, `Evidence`, `ChunkCard`
- `web/lib/__tests__/token.test.ts`, `sse.test.ts`, `mull.test.ts` (vitest)
- `DEPLOYMENT.md` rewritten; `.github/workflows/keepalive.yml` unchanged.

---

### Task 1: User tokens (backend)

**Files:**
- Create: `controlplane/api/__init__.py`, `controlplane/api/tokens.py`
- Test: `controlplane/tests/test_api.py`

**Interfaces:**
- Produces: `mint_user_token(user: dict, secret: str, ttl_s: int = 600, now: float | None = None) -> str`; `verify_user_token(token: str, secret: str, now: float | None = None) -> dict | None` (returns payload or `None` if malformed / bad signature / expired). Payload keys: `uid`, `email`, `name`, `exp`.

- [ ] **Step 1: Write the failing tests**

```python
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
```

- [ ] **Step 2: Run** `cd controlplane && python -m pytest -q tests/test_api.py::test_token_roundtrip_and_tamper` → FAIL (ModuleNotFoundError).
- [ ] **Step 3: Implement** in `tokens.py` (base64url without padding; `hmac.compare_digest`; sign the encoded payload string's UTF-8 bytes).
- [ ] **Step 4: Run** the test → PASS.
- [ ] **Step 5: Commit** `feat(api): HMAC user tokens`.

### Task 2: OTP logic without Streamlit

**Files:**
- Create: `controlplane/api/otp.py`
- Modify: `controlplane/app/auth.py` (delegate `_send_mail`, `smtp_configured`, `smtp_selftest`, rate limits to `otp.py`; keep the Streamlit session-state parts)
- Test: `controlplane/tests/test_api.py`

**Interfaces:**
- Produces: `request_code(email: str, *, send: Callable[[str, str], None] | None = None) -> tuple[bool, str]` (validates e-mail, per-address limits 3/15 min and 10/day, global `CP_OTP_GLOBAL_PER_HOUR`, stores HMAC of code, sends via `send` or SMTP; when env `CP_OTP_DEV_ECHO=1` **and** SMTP is not configured, the message ends with ` [dev code: 123456]`); `check_code(email: str, code: str) -> tuple[dict | None, str]` (returns `(user_dict, "Signed in.")` after `store.upsert_user(email, "", "email")`, else `(None, reason)`); `smtp_configured() -> bool`; `smtp_selftest() -> tuple[bool, str]`.
- Consumes: `store.otp_store/otp_check/otp_count_since/upsert_user`.

- [ ] **Step 1: Write the failing tests** (use the `store` fixture pattern from `tests/test_isolation.py` with a tmp SQLite path)

```python
def test_otp_request_and_check(store, monkeypatch):
    from controlplane.api import otp
    sent = {}
    ok, msg = otp.request_code("Bob@Example.com", send=lambda to, code: sent.update(to=to, code=code))
    assert ok and sent["to"] == "bob@example.com" and len(sent["code"]) == 6
    assert otp.check_code("bob@example.com", "000000")[0] is None
    user, msg = otp.check_code("bob@example.com", sent["code"])
    assert user["email"] == "bob@example.com" and user["provider"] == "email"
    assert otp.check_code("bob@example.com", sent["code"])[0] is None   # single use

def test_otp_rejects_bad_email_and_rate_limits(store):
    from controlplane.api import otp
    assert otp.request_code("not-an-email", send=lambda *a: None)[0] is False
    for _ in range(3):
        assert otp.request_code("c@x.io", send=lambda *a: None)[0] is True
    ok, msg = otp.request_code("c@x.io", send=lambda *a: None)
    assert ok is False and "Too many" in msg
```

- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** `otp.py`; refactor `app/auth.py` to call it (`send_code`/`verify_code` keep their signatures and session-state side effects).
- [ ] **Step 4: Run** `python -m pytest -q tests/test_api.py tests/test_isolation.py` → PASS. Also `python -c "import controlplane.app.auth"` → no error.
- [ ] **Step 5: Commit** `refactor(auth): OTP logic in controlplane.api.otp`.

### Task 3: `run_chat` generator (persistence + events)

**Files:**
- Create: `controlplane/api/chat.py`
- Test: `controlplane/tests/test_api.py`

**Interfaces:**
- Consumes: `controlplane.app.runner.stream_run`, `has_checkpoint`, `store.*`.
- Produces: `run_chat(user_id: str, *, query: str | None, thread_id: str | None, forced_kb: str | None, resume: str | None = None, graph_thread: str | None = None, hourly_limit: int = 40) -> Iterator[tuple[str, dict]]`. Yields `("meta", {"thread_id"})` first (creating the thread titled from the first 60 chars of the query), then runner events mapped 1:1 (`node` → `{"node"}`, `token` → `{"token"}`, `answer_start`/`reset` → `{}`, `answer_done` → `{"answer"}`, `interrupt` → payload incl. `graph_thread`, `final` → `{"state": <state without keys starting with "_" >}`), persists user + assistant messages exactly like `streamlit_app._run` did (payload keys `verdict`, `badges`, `meta`), and ends with `("done", {})`. Raises `PermissionError` for a thread the user doesn't own, `LookupError("hitl_expired")` when `resume` is given but `has_checkpoint(graph_thread)` is false, `RuntimeError("rate_limited")` when `store.count_user_queries_since(uid, now-3600) >= hourly_limit`.

- [ ] **Step 1: Write the failing tests** (mock LLM via conftest)

```python
def test_run_chat_streams_and_persists(store):
    from controlplane.api.chat import run_chat
    u = store.upsert_user("d@x.io", "", "email")
    ev = list(run_chat(u["id"], query="How do I get a refund for my order?", thread_id=None, forced_kb=None))
    kinds = [k for k, _ in ev]
    assert kinds[0] == "meta" and kinds[-1] == "done" and "final" in kinds
    tid = ev[0][1]["thread_id"]
    hist, state = store.load_thread(u["id"], tid)
    assert [m["role"] for m in hist] == ["user", "assistant"] and state["final_decision"]
    assert not any(k.startswith("_") for k in state)

def test_run_chat_rejects_foreign_thread_and_rate_limit(store):
    from controlplane.api.chat import run_chat
    a = store.upsert_user("a@x.io", "", "email"); b = store.upsert_user("b@x.io", "", "email")
    tid = store.create_thread(a["id"], "t")
    with pytest.raises(PermissionError):
        next(run_chat(b["id"], query="hi", thread_id=tid, forced_kb=None))
    with pytest.raises(RuntimeError):
        next(run_chat(a["id"], query="hi", thread_id=None, forced_kb=None, hourly_limit=0))

def test_run_chat_hitl_expired(store):
    from controlplane.api.chat import run_chat
    u = store.upsert_user("e@x.io", "", "email")
    tid = store.create_thread(u["id"], "t")
    with pytest.raises(LookupError):
        next(run_chat(u["id"], query=None, thread_id=tid, forced_kb=None, resume="x", graph_thread="gone"))
```

- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS. **Step 5: Commit** `feat(api): run_chat event generator`.

### Task 4: FastAPI server

**Files:**
- Create: `controlplane/api/server.py`
- Modify: `deploy/requirements.txt` (+`fastapi==0.116.1`, `uvicorn[standard]==0.35.0`), `requirements.txt`, `controlplane/requirements.txt`
- Test: `controlplane/tests/test_api.py` (FastAPI `TestClient`)

**Interfaces:**
- Produces `create_app() -> FastAPI` and module-level `app`. Env: `BACKEND_SECRET` (required unless `CP_LLM_MOCK`/tests set it), `ALLOWED_ORIGINS`, `CP_USER_HOURLY_LIMIT`.
- Auth dependencies: `service_auth` (header `Authorization: Bearer <BACKEND_SECRET>`), `user_auth` (Bearer user token → payload). 401 JSON `{"detail": "unauthorized"}`.
- Routes:
  - `GET /api/health` → `{"ok": true, "warm": warm.status(), "llm": settings.has_any_llm(), "db": store.backend_name()}` (no auth)
  - `GET /api/meta` (user) → `{"kbs": [{"id","label","description"}], "demo_prompts": DEMO_PROMPTS, "hourly_limit": int}`
  - `POST /api/auth/upsert` (service) `{email,name,provider}` → user dict
  - `POST /api/auth/otp/send` (service) `{email}` → `{"ok", "message"}`
  - `POST /api/auth/otp/verify` (service) `{email, code}` → `{"ok", "message", "user"?}`
  - `GET /api/threads` (user) → `{"threads": [...]}`; `GET /api/threads/{id}` → `{"history","state"}` (404 if not owned); `DELETE /api/threads/{id}` → `{"ok": true}`
  - `GET /api/cache` → `{"size"}`; `DELETE /api/cache` → `{"ok": true}` (namespace = uid)
  - `POST /api/query` (user) `{query (1..2000 chars), thread_id?, forced_kb?}` → `text/event-stream` from `run_chat`; `POST /api/resume` `{thread_id, graph_thread, reply}` → same. Errors inside the stream become an `error` event `{"code": "hitl_expired"|"internal", "message"}`; `PermissionError` → 404 before streaming; `RuntimeError("rate_limited")` → 429 `{"detail": "You've reached the limit of N questions per hour…"}` before streaming. Response headers `Cache-Control: no-cache`, `X-Accel-Buffering: no`.
- SSE framing: `event: <name>\ndata: <json>\n\n`.

- [ ] **Step 1: Write the failing tests**

```python
@pytest.fixture()
def client(store, monkeypatch):
    monkeypatch.setenv("BACKEND_SECRET", "s3cret"); monkeypatch.setenv("CP_SKIP_WARMUP", "1")
    from fastapi.testclient import TestClient
    from controlplane.api.server import create_app
    return TestClient(create_app())

def _utok(uid, email="u@x.io"):
    from controlplane.api.tokens import mint_user_token
    return {"Authorization": "Bearer " + mint_user_token({"id": uid, "email": email, "name": ""}, "s3cret")}

def test_health_open_and_auth_required(client):
    assert client.get("/api/health").json()["ok"] is True
    assert client.get("/api/threads").status_code == 401
    assert client.get("/api/threads", headers={"Authorization": "Bearer nope"}).status_code == 401

def test_otp_endpoints_need_service_secret(client, store):
    r = client.post("/api/auth/otp/send", json={"email": "x@x.io"})
    assert r.status_code == 401
    r = client.post("/api/auth/upsert", json={"email": "g@x.io", "name": "G", "provider": "google"},
                    headers={"Authorization": "Bearer s3cret"})
    assert r.status_code == 200 and r.json()["email"] == "g@x.io"

def test_query_stream_and_thread_isolation(client, store):
    a = store.upsert_user("a@x.io", "", "email"); b = store.upsert_user("b@x.io", "", "email")
    r = client.post("/api/query", json={"query": "How do I get a refund for my order?"}, headers=_utok(a["id"]))
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/event-stream")
    body = r.text
    assert "event: meta" in body and "event: final" in body and body.rstrip().endswith("data: {}")
    tid = client.get("/api/threads", headers=_utok(a["id"])).json()["threads"][0]["id"]
    assert client.get(f"/api/threads/{tid}", headers=_utok(b["id"])).status_code == 404
    assert client.get("/api/threads", headers=_utok(b["id"])).json()["threads"] == []
    assert client.delete(f"/api/threads/{tid}", headers=_utok(a["id"])).json()["ok"] is True

def test_query_validation_and_rate_limit(client, store, monkeypatch):
    a = store.upsert_user("c@x.io", "", "email")
    assert client.post("/api/query", json={"query": ""}, headers=_utok(a["id"])).status_code == 422
    assert client.post("/api/query", json={"query": "x" * 2001}, headers=_utok(a["id"])).status_code == 422
    monkeypatch.setenv("CP_USER_HOURLY_LIMIT", "0")
    from controlplane.api.server import create_app
    from fastapi.testclient import TestClient
    assert TestClient(create_app()).post("/api/query", json={"query": "hi"}, headers=_utok(a["id"])).status_code == 429
```

- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** `server.py` (CORS via `CORSMiddleware`, SSE via `StreamingResponse` over the sync generator). **Step 4: Run** → PASS. **Step 5: Commit** `feat(api): FastAPI service`.

### Task 5: Container serves the API

**Files:**
- Modify: `start.py` (default `CP_SERVE=api` → `uvicorn.run("controlplane.api.server:app", host="0.0.0.0", port=PORT, workers=1)` after `warm.start()`; `CP_SERVE=streamlit` keeps today's path), `Dockerfile` (HEALTHCHECK → `/api/health`), `deploy/deploy_hf.py` (`SECRET_KEYS` += `BACKEND_SECRET`, `ALLOWED_ORIGINS`), `controlplane/scripts/check_keys.py` (print whether `BACKEND_SECRET`/`ALLOWED_ORIGINS` are set).

- [ ] **Step 1:** `docker build -t controlplane-ai:api .` → exit 0.
- [ ] **Step 2:** `docker run -d --name cp-api -p 7860:7860 --env-file .env -e BACKEND_SECRET=devsecret -e ALLOWED_ORIGINS=http://localhost:3000 -e CP_WARMUP_REAL=0 controlplane-ai:api`; `curl localhost:7860/api/health` → `{"ok":true,...}`; after `[warmup] done`, a `curl -N -X POST /api/query` with a minted token (via `python -c` using `tokens.py`) streams `event: token` lines; `curl -H 'Origin: http://evil.com'` gets no `access-control-allow-origin` header.
- [ ] **Step 3: Commit** `feat: container serves FastAPI`.

### Task 6: Next.js scaffold, auth, server routes

**Files:**
- Create: `web/` via `npx create-next-app@16.4.6 web --ts --tailwind --eslint --app --no-src-dir --import-alias "@/*" --use-npm --yes`; then `npm i next-auth@5.0.0-beta.32 recharts@3.11.1`, `npm i -D vitest@latest`.
- Create: `web/auth.ts`, `web/app/api/auth/[...nextauth]/route.ts`, `web/app/api/otp/send/route.ts`, `web/app/api/token/route.ts`, `web/lib/backend.ts`, `web/lib/token.ts`, `web/lib/types.ts`, `web/.env.example`, `web/lib/__tests__/token.test.ts`, `web/vitest.config.ts`

**Interfaces:**
- `lib/backend.ts`: `serviceFetch<T>(path: string, body: unknown): Promise<T>` → `POST ${BACKEND_URL}${path}` with `Authorization: Bearer ${BACKEND_SECRET}`; throws on non-2xx with the backend `detail`.
- `lib/token.ts`: `mintUserToken(u: {uid: string; email: string; name: string}, secret: string, ttlS = 600, now = Date.now()/1000): string` — same format as Python (Node `crypto`).
- `auth.ts`: `NextAuth({ session: {strategy: "jwt"}, providers: [Google, Credentials({id: "otp", credentials: {email, code}, authorize → serviceFetch("/api/auth/otp/verify") → user {id, email, name} or null})], callbacks: { async jwt({token, user, account}) { on sign-in: if account.provider === "google" → serviceFetch("/api/auth/upsert", {email, name, provider: "google"}) and set token.uid = backend id; for credentials token.uid = user.id; token.email/name }, session({session, token}) { session.user.id = token.uid } }, pages: {signIn: "/login"}, trustHost: true })`. Reject Google sign-in when `profile.email_verified === false`.
- `app/api/token/route.ts`: `GET` → `auth()`; 401 if no session; returns `{token, exp, backendUrl: process.env.NEXT_PUBLIC_BACKEND_URL}`.
- `app/api/otp/send/route.ts`: `POST {email}` → `serviceFetch("/api/auth/otp/send")` → `{ok, message}` (200 even when `ok=false`).
- Env (`web/.env.example`): `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `BACKEND_URL`, `NEXT_PUBLIC_BACKEND_URL`, `BACKEND_SECRET`.

- [ ] **Step 1: Write the failing test** `token.test.ts`: minting with secret `s3cret`, now `1000`, ttl `60`, user `{uid:"u1", email:"a@x.io", name:"A"}` yields a token that the Python side verifies — pin the exact expected string by running Python `mint_user_token` once with `now=1000.0` and pasting it: `expect(mintUserToken(u, "s3cret", 60, 1000)).toBe("<python output>")`.
- [ ] **Step 2: Run** `npx vitest run` → FAIL. **Step 3: Implement.** **Step 4:** PASS; `npm run build` passes; `npm run dev` + `curl -i localhost:3000/api/token` → 401.
- [ ] **Step 5: Commit** `feat(web): Next.js scaffold with Auth.js and backend bridge`.

### Task 7: Browser client (token cache, SSE parser, API)

**Files:**
- Create: `web/lib/sse.ts`, `web/lib/api.ts`, `web/lib/__tests__/sse.test.ts`

**Interfaces:**
- `sse.ts`: `parseSSE(chunk: string, carry: string): {events: {event: string; data: string}[]; carry: string}` — handles partial frames across chunks and `\r\n`.
- `api.ts` (client-only): `getToken(force = false): Promise<{token, backendUrl}>` (memoised, refreshes when `exp - 60 s` passed); `apiFetch<T>(path, init?)` (adds Bearer; on 401 re-mints once and retries; throws `ApiError {status, message}`); `streamChat(path: "/api/query" | "/api/resume", body, onEvent: (name: string, data: any) => void, signal: AbortSignal): Promise<void>` (fetch + `ReadableStream`, uses `parseSSE`; a 429/401/404 before the stream throws `ApiError`); `health(): Promise<{ok, warm}>` (no auth, 4 s timeout).

- [ ] **Step 1: Write the failing test** for `parseSSE`: two events split across three chunks reassemble into exactly two `{event, data}` records; trailing partial stays in `carry`.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(web): backend client with SSE streaming`.

### Task 8: Workspace shell, wake screen, login page

**Files:**
- Create: `web/app/page.tsx` (server component: `const s = await auth(); if (!s?.user) redirect("/login"); return <Workspace user={...}/>`), `web/app/login/page.tsx` (redirect to `/` when signed in), `web/components/LoginPanel.tsx` (client: Google button → `signIn("google")`; e-mail form → `fetch("/api/otp/send")` → code form → `signIn("otp", {email, code, redirect: false})`, errors inline, resend/other-email), `web/components/WakeScreen.tsx` (polls `health()` every 3 s, shows step + progress from `warm.steps_done/steps_total`), `web/components/Workspace.tsx` (state: `threads`, `threadId`, `history`, `finalState`, `progress {stage, visited}`, `pendingInterrupt`, `forcedKb`, `view: "chat"|"dashboard"|"workflow"|"evidence"`, `backendReady`), `web/lib/stages.ts` (port `STAGE_STEPS`, `_NODE_TO_STAGE`), `web/lib/mull.ts` (port `MullFeed` + `_SCRIPT`), `web/lib/__tests__/mull.test.ts`.
- Invoke `frontend-design:frontend-design` **before** writing any component in this task; record the chosen direction (type, palette tokens, motion) in `web/app/globals.css` comments.

**Interfaces:**
- `Workspace` loads `/api/meta` + `/api/threads` after `backendReady`; `openThread(id)`, `newChat()`, `deleteThread(id)`, `send(query)`, `resume(reply)`, `clearCache()`; `send` wires `streamChat` events: `meta` → set `threadId`; `node` → progress; `token` → append; `interrupt` → `pendingInterrupt` (+history entry); `final` → `finalState`, history entry with `verdict/badges/meta` (same fields as the Streamlit app); `error` → inline error bubble.

- [ ] **Step 1: Write the failing test** `mull.test.ts`: `new MullFeed()` → `addStage("guardrails")` → three `pump()` calls return growing text whose word count equals 3, 6, 9.
- [ ] **Step 2–4:** FAIL → implement libs + components → PASS; `npm run build` passes.
- [ ] **Step 5:** Manual check against the local container (Task 5): login via dev-echo OTP (`CP_OTP_DEV_ECHO=1`, SMTP unset), ask a demo prompt, tokens stream, verdict shows, thread appears in sidebar, reload keeps session + history.
- [ ] **Step 6: Commit** `feat(web): workspace, login, wake screen`.

### Task 9: Chat view, stage strip, HITL

**Files:**
- Create: `web/components/ChatView.tsx` (history bubbles with `Verdict` + `Badges` + meta caption; composer with 2000-char limit; demo-prompt send), `StageStrip.tsx` (10 steps: done/now/pending; PERFORMANCE and RESPONSIBILITY light together), `MullTicker.tsx`, `Verdict.tsx`, `Badges.tsx` (class by substring: safe/block/harm/cache/info exactly as `_badge_html`), `HitlPanel.tsx` (question, routed-to, performance, "what the pipeline had so far", textarea, Submit & re-run, sends `/api/resume` with `graph_thread` from the interrupt payload; a new query while pending dismisses it).

- [ ] **Step 1:** Implement; `npm run build` passes.
- [ ] **Step 2: Manual checks:** "Has my leave request been approved?" → HITL panel → submit "casual leave" → answer; typing a new question while pending dismisses the panel; after restarting the container, submitting the stale HITL shows the "expired" message (Review Focus 3); set `CP_USER_HOURLY_LIMIT=1` and ask twice → limit message, history intact (Review Focus 5).
- [ ] **Step 3: Commit** `feat(web): chat, stages, HITL`.

### Task 10: Sidebar

**Files:**
- Create: `web/components/Sidebar.tsx` — user chip + sign out (`signOut({callbackUrl: "/login"})`), New chat, conversation list (title, delete), KB selector (Auto + 5 KBs from `/api/meta`), demo prompts filtered by forced KB (same rule as Streamlit: forced KB → prompts with that `kb`, else all), Clear my cache (shows size), collapsible on mobile.

- [ ] **Step 1:** Implement; build passes. **Step 2:** Manual: two browsers / two e-mails see disjoint conversation lists; delete removes; clear cache resets the count. **Step 3: Commit** `feat(web): sidebar`.

### Task 11: Dashboard, workflow graph, evidence

**Files:**
- Create: `web/components/Dashboard.tsx` (stat row: latency, decision, route+reason, model, cost, retries/HITL; node-latency bars (recharts `BarChart`, sorted asc); model-calls table (node, category, model, tier, tokens, latency, cost — Groq forced $0); RAGAS radar (recharts `RadarChart`); XGBoost gauge (SVG arc, thresholds 20/60); entity-drift panel (drift score, overlap, verdict, matched/added/removed lists, relation pairs); toxicity bars (3 models, max); responsibility status/reasoning/rules/report; retrieved chunk tabs vector/BM25/RRF/responsibility; bottom metrics), `WorkflowGraph.tsx` (hand-laid SVG DAG of the 10 stages with the edges from `tab_workflow._EDGES`, fills: current / visited / idle, retry & resume edges dashed; chips Route/Performance/Responsibility/Verdict; router reason + semantic scores; path line), `Evidence.tsx` + `ChunkCard.tsx` (verdict badge, query, laws implicated when `resp_status==="unsafe"` or decision harmful, sections: RAG RRF, vector, BM25, responsibility RRF; each card: title, RRF score, retrieval types, ranks, law_or_article, source_url, text ≤ 1800 chars).

- [ ] **Step 1:** Implement; build passes. **Step 2:** Manual: after a harmful query ("Is calling a group 'subhuman' hate speech?") Evidence shows rules + responsibility chunks; after a safe query Dashboard shows node bars and RAGAS radar; Workflow shows the visited path. **Step 3: Commit** `feat(web): dashboard, workflow, evidence`.

### Task 12: Design polish + responsiveness

- [ ] **Step 1:** With the frontend-design direction from Task 8, polish: login hero, hero header, motion on stage strip / mulling, mobile layout (sidebar drawer at < 900 px, 16 px gutters, no horizontal scroll), focus states, reduced-motion media query.
- [ ] **Step 2:** `npm run build` + Lighthouse-style sanity (no console errors in dev). **Step 3: Commit** `style(web): design pass`.

### Task 13: End-to-end, docs, push

- [ ] **Step 1:** Fresh container (`CP_OTP_DEV_ECHO=1`, no SMTP) + `npm run dev`: full flow for two users (OTP), demo prompts across all 5 KBs, HITL, delete thread, sign out, sign in again (history persists). Record results.
- [ ] **Step 2:** Rewrite `DEPLOYMENT.md`: free services, Google redirect URI `https://<project>.vercel.app/api/auth/callback/google`, Vercel import (Root Directory `web`, env vars), HF secrets (`BACKEND_SECRET`, `ALLOWED_ORIGINS=https://<project>.vercel.app`), `deploy_hf.py` run, keep-alive, verification, troubleshooting (CORS, redirect mismatch, Space asleep).
- [ ] **Step 3:** `python -m pytest -q` (backend), `npx vitest run` (web), `npm run build`. **Step 4:** Commit `docs: Vercel deployment guide`; push branch.
