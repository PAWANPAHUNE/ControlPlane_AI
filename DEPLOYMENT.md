# Deploying ControlPlane.ai (free)

The app runs as a **Docker Space on Hugging Face** (free CPU tier: 2 vCPU, 16 GB RAM).
Per-user history lives in a **free Neon Postgres** database. Visitors sign in with
**Google**, or with a **6-digit code e-mailed** to any address (sent from your Gmail).
Everything below is free.

| Piece | Service (free tier) | Why |
|---|---|---|
| App server | Hugging Face Spaces, Docker, CPU basic | 16 GB RAM fits the 6 local models; no card needed |
| History DB | Neon Postgres (0.5 GB) | persists across Space restarts; wakes in ~0.5 s |
| Google sign-in | Google Cloud OAuth client | free, no verification needed for e-mail/profile scopes |
| E-mail codes | Gmail SMTP + App password | 500 e-mails/day |
| LLMs | Groq (3 keys) | already in your `.env` |
| Knowledge graph | Neo4j Aura Free (optional) | the bundled triples file is used if it's paused |
| Stay awake | GitHub Actions cron (`.github/workflows/keepalive.yml`) | free Spaces sleep after 48 h idle |

How the pieces fit:
- `start.py` is the container entry point. It writes the Google sign-in config from env vars, starts loading every model in a background thread, then starts Streamlit.
- Models are baked into the image at build time (`deploy/prefetch_models.py`), so nothing downloads at runtime.
- Each user's threads, messages and semantic cache are isolated (`controlplane/app/store.py`, `controlplane/cache`). Each query runs on its own LangGraph checkpoint thread.

---

## Step 1 - Fix the API keys (5 min)

Run the checker. It never prints keys, only pass/fail per key:

```bash
python -m controlplane.scripts.check_keys
```

When this guide was written: Groq #1-#3 **OK**, both Gemini keys **invalid**,
LangSmith key **not a valid `lsv2_...` key**, Neo4j **OK**.

1. **Gemini (optional fallback).** Create a key at <https://aistudio.google.com/app/apikey>. It must start with `AIza`. Put it in `GEMINI_API_KEYS=` in `.env`, or delete the two dead keys from `.env`. Either way stops the router from trying them.
2. **LangSmith (optional tracing).** At <https://smith.langchain.com>, go to Settings, then API Keys, and create a key. It starts with `lsv2_`. Set `LANGCHAIN_API_KEY=` and `LANGCHAIN_TRACING_V2=true`.
3. Run the checker again until the providers you want say OK.

## Step 2 - Create the history database on Neon (3 min)

1. Sign up at <https://neon.tech> with GitHub or Google. No card is needed.
2. Create a project:
   - Name: `controlplane`
   - Postgres: latest version
   - **Region: AWS US East (N. Virginia)**. This is close to the Space's servers, so database calls stay fast.
3. On the project dashboard, click **Connect** and copy the connection string. It looks like `postgresql://neondb_owner:...@ep-xxx.us-east-1.aws.neon.tech/neondb?sslmode=require`.
4. Add it to the root `.env`:
   ```
   DATABASE_URL=postgresql://neondb_owner:...@ep-xxx.us-east-1.aws.neon.tech/neondb?sslmode=require
   ```
   The tables are created automatically on first start.

## Step 3 - Gmail App password for e-mail codes (3 min)

1. Use the Gmail account that should send the codes. Open <https://myaccount.google.com/security> and turn on **2-Step Verification**.
2. Open <https://myaccount.google.com/apppasswords>, create one named `ControlPlane`, and copy the 16 characters without spaces.
3. Add to `.env`:
   ```
   SMTP_USER=yourname@gmail.com
   SMTP_PASSWORD=abcdefghijklmnop
   ```

## Step 4 - Hugging Face account + token (3 min)

1. Sign up at <https://huggingface.co/join>.
2. Go to <https://huggingface.co/settings/tokens>, click **Create new token**, choose type **Write**, and copy it.
3. Log in from your machine:
   ```bash
   pip install -U huggingface_hub
   huggingface-cli login        # paste the token
   ```
4. Pick the Space name. This guide uses `controlplane-ai`. Your app URL will be
   `https://<hf-username>-controlplane-ai.hf.space`. Use your username in lowercase; underscores and dots become `-`.

## Step 5 - Google sign-in client (10 min)

1. Open <https://console.cloud.google.com/>, select the project picker, click **New project**, name it `ControlPlane`, then click **Create** and select it.
2. Go to **APIs & Services**, then **OAuth consent screen**. It may appear as **Google Auth Platform**; click **Get started**.
   - App name: `ControlPlane.ai`. Support e-mail: your e-mail. Audience: **External**. Contact e-mail: your e-mail. Click **Create**.
3. Under **Audience**, click **Publish app**, then **Confirm**.
   This step is important. While the app is in "Testing", only test users you list can sign in. Publishing is free, and no Google review is needed for the basic `openid`/`email`/`profile` scopes.
4. Under **Clients**, click **Create client**:
   - Application type: **Web application**. Name: `ControlPlane Space`.
   - **Authorized redirect URIs**, add both:
     - `https://<hf-username>-controlplane-ai.hf.space/oauth2callback`
     - `http://localhost:7860/oauth2callback` (for local testing)
   - Click **Create**, then copy the **Client ID** and **Client secret**.
5. Generate a cookie secret:
   ```bash
   python -c "import secrets; print(secrets.token_hex(32))"
   ```
6. Add to `.env`:
   ```
   GOOGLE_CLIENT_ID=xxxxxxxx.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=GOCSPX-xxxxxxxx
   AUTH_COOKIE_SECRET=<the 64 hex characters>
   ```
   You don't need to set the redirect URI. On Hugging Face it is derived automatically from the Space host.

## Step 6 - Deploy (one command, ~15 min first build)

From the repo root:

```bash
python deploy/deploy_hf.py --space <hf-username>/controlplane-ai --dry-run          # check the file list (no .env!)
python deploy/deploy_hf.py --space <hf-username>/controlplane-ai --push-secrets
```

What this does:
- Creates the Space (Docker SDK).
- Copies your keys from `.env` into the Space's encrypted **Secrets**. They are never uploaded as files.
- Uploads the code and the prebuilt indexes (about 300 MB, sent over LFS automatically) in a single commit.

Then:
1. Watch the build at `https://huggingface.co/spaces/<hf-username>/controlplane-ai?logs=build`. Installing packages and baking in the models takes about 10–15 minutes the first time.
2. Switch to the **Container** logs. Startup finishes when you see:
   `[start] Google sign-in enabled (redirect URI: https://...hf.space/oauth2callback)`
   and then `[warmup] done in ...s` (about 1–2 minutes after boot).
3. In the Space **Settings**, check:
   - **Variables and secrets** lists your keys.
   - Visibility is **Public**. Private Spaces need a Hugging Face login to view, so visitors couldn't reach your sign-in page.

To redeploy after code changes, run the same command again. Use `--push-secrets` only when the keys change.

## Step 7 - Verify (5 min)

Open **`https://<hf-username>-controlplane-ai.hf.space`** directly. Don't use the huggingface.co Space page: sign-in is blocked inside its embedded frame.

1. Sign in with **Google**. You should land in the app.
2. Ask the demo prompts in the sidebar, then refresh the page. You should still be signed in, and your conversation should be listed.
3. In another browser or a private window, sign in with a **different e-mail using the code option**. Check that the code e-mail arrives, and that this account sees **none** of the first account's conversations.
4. Click **Sign out** and refresh. You should see the sign-in page again.

## Step 8 - Keep it awake (2 min)

Free Spaces sleep after 48 hours with no visitors, and the next visitor then waits for a cold start. Two ways to prevent that:

- **Option A: GitHub Actions** (the workflow is already in `.github/workflows/keepalive.yml`).
  1. Push this repo to GitHub.
  2. In the repo, go to **Settings**, then **Secrets and variables**, **Actions**, **Variables**, and click **New repository variable**: `SPACE_URL` = `https://<hf-username>-controlplane-ai.hf.space`.
  3. In the **Actions** tab, open **keep-space-awake** and click **Run workflow** once to test it.
  4. GitHub pauses scheduled workflows in repos with no commits for 60 days. If that happens, re-enable it in the Actions tab.
- **Option B: <https://cron-job.org>** (free, never expires). Create a job that GETs `https://<hf-username>-controlplane-ai.hf.space/_stcore/health` every 6 hours.

## Step 9 - Neo4j (optional)

Your Aura database has been populated with the responsibility knowledge graph (719 entities, 3,183 relationships) using `python -m controlplane.scripts.load_neo4j`. Re-running it is safe.

Aura Free **pauses after a few days without queries**. The app detects this and uses the identical bundled `graph_triples.json` instead, so nothing breaks. To bring Neo4j back, click **Resume** in the Aura console.

---

## Local development

Use a clean Python 3.12 virtual environment. The Anaconda base env on this Mac segfaults when faiss, torch and xgboost load their OpenMP runtimes together.

```bash
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r deploy/requirements.txt
CP_HF_ONLINE=1 CP_DETOXIFY_ALLOW_DOWNLOAD=1 CP_AUTH_DISABLED=1 python start.py   # http://localhost:7860
```

`CP_AUTH_DISABLED=1` skips sign-in **locally only**. Never set it on the Space.
Without `DATABASE_URL`, history is stored in `.data/controlplane.db` (SQLite).

Alternatively, run the production image itself:

```bash
docker build -t controlplane-ai .
docker run --rm -p 7860:7860 --env-file .env -e CP_AUTH_DISABLED=1 controlplane-ai
```

## Settings reference

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | SQLite file | Postgres URL for history (Neon) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `AUTH_COOKIE_SECRET` | - | Google sign-in |
| `SMTP_USER` / `SMTP_PASSWORD` (`SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`) | Gmail, 465 | e-mail codes |
| `CP_USER_HOURLY_LIMIT` | 40 | questions per user per hour (protects your free LLM quota); 0 = off |
| `CP_OTP_GLOBAL_PER_HOUR` | 80 | max code e-mails per hour, server-wide |
| `CP_REASONING_EFFORT` | low | gpt-oss reasoning effort (see "Fixes" below) |
| `CP_WARMUP_REAL` | 1 | run one real query at boot to warm LLM connections (0 = skip) |

## Troubleshooting

| Symptom | Fix |
|---|---|
| Google shows `redirect_uri_mismatch` | The URI in step 5.4 must match `https://<user>-<space>.hf.space/oauth2callback` exactly. Check the `[start] ... redirect URI` log line. |
| Google says "access blocked: app in testing" | Publish the app (step 5.3). |
| "Sign-in is not configured on this server" | The Space secrets are missing. Check Settings, then Variables and secrets. |
| Code e-mail never arrives | Check spam. Make sure `SMTP_PASSWORD` is an **App password**, not your Gmail password. `check_keys` shows "SMTP login". |
| Build fails | Open `?logs=build`. Re-running `deploy_hf.py` retries the build. |
| First page says "Getting the models ready" | The server just (re)started. It takes about 1–2 minutes, once per restart. The keep-alive prevents most restarts. |
