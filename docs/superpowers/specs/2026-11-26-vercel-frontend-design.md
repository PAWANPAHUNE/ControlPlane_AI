# ControlPlane.ai on Vercel — design (approved 2026-11-26)

## Intent
Make the project reachable at a Vercel URL with a distinctive, futuristic front end,
sign-in via Google or an e-mailed 6-digit code, and strictly per-user conversation
history. Everything must stay on free tiers. It is a portfolio project: a handful
of visitors, each of whom must be able to sign in and try it.

## Constraint that shapes everything
Vercel runs serverless functions (≈250 MB, ~1 min max, no persistent process, no
long-lived streams). The pipeline is a 2.5 GB image holding 1.2 GB of models in
memory with a 45 s warm-up and token streaming. It cannot run on Vercel, and
Streamlit cannot either.

## Approaches considered
1. **Next.js on Vercel + pipeline as a private API on the Hugging Face Space** (chosen).
   Visitors see only the Vercel URL. The HF container (already built/tested) gains
   a FastAPI layer. Free.
2. Everything on the HF Space (Streamlit, restyled). Rejected: not on Vercel.
3. Rewrite the pipeline to fit Vercel. Impossible: models alone exceed the limits.

## Decisions
- **Identity in Next.js** (Auth.js, JWT sessions, Google provider). E-mail codes:
  the backend keeps the OTP table + sending (already written, tested); Next.js
  calls `send_code` / `verify_code` then mints its own session.
- **Data in the backend**: users, threads, messages, per-user semantic cache,
  hourly limit — reuse `controlplane/app/store.py` (isolation already tested).
  Postgres on Neon in production, SQLite locally.
- **Trust between the two**: shared `BACKEND_SECRET`. Next.js server routes mint
  short-lived HMAC tokens (`user_id`, `email`, `exp`); the browser calls the
  backend's streaming endpoint directly with that token (bypasses Vercel's
  function time limit when the Space is waking). Backend CORS allows only the
  configured site origin.
- **Streaming**: Server-Sent Events from `POST /api/query` and `/api/resume`,
  carrying the same events `stream_run` yields today (node / answer_start /
  token / reset / answer_done / interrupt / final).
- **Sleeping Space**: the site shows a "waking the engine" state when
  `/api/health` fails or reports warm-up in progress; keep-alive ping stays.
- **UI parity** with the Streamlit app: chat (stage strip, mulling ticker,
  streamed tokens, verdict/badges, HITL panel), conversations sidebar, KB
  selector, demo prompts, clear-my-cache, dashboard, workflow graph (SVG), evidence.
- **Design**: frontend-design skill pass; dark, futuristic, responsive.
- **Production container runs the API only** (Streamlit UI kept in-repo for local dev).

## Non-goals
Multi-turn memory inside the pipeline; admin panel; paid tiers; mobile apps.

## Left to the builder
Exact component structure, chart library, token/animation details, copy.
