# Deploying ControlPlane.ai (Vercel site + Hugging Face API, all free)

The reference deployment of this repository runs at **https://controlplane-ai-gold.vercel.app**. Below, `<your-site>` stands for the Vercel host you get in Step 5 (for example `controlplane-ai-gold`). Project names are global on Vercel, so pick the name first, then use it in Step 4.

What you end up with:

| Piece | Where | Free tier | Why |
|---|---|---|---|
| **The website** (sign-in, chat, dashboard, workflow, evidence) | **Vercel** | Hobby | this is the URL you share |
| **The pipeline** (models, knowledge bases, LangGraph) | **Hugging Face Space**, Gradio SDK on ZeroGPU | 2 Spaces per personal account; RAM is the Spaces default (16 GB), not a ZeroGPU guarantee | Vercel can't run 2.5 GB of models; the Space can. Docker Spaces now need PRO, ZeroGPU Spaces stay free |
| Per-user history | **Neon** Postgres | 0.5 GB | survives restarts, wakes in ~0.5 s |
| Google sign-in | Google Cloud OAuth client | free | no review needed for basic scopes |
| E-mail codes | Gmail SMTP app password | 500 mails/day | sign in with any e-mail |
| LLMs | Groq (your 3 keys) | free | already in `.env` |
| Stay awake | GitHub Actions cron | free | free Spaces sleep after 48 h idle |

How it fits together: the browser loads the site from Vercel, signs in there, and
the site's server hands the browser a short-lived token. The browser then talks to
the Space's API directly (streaming answers), and the API checks the token and keeps
every user's threads, messages and cache separate.

Total time: about 45 minutes, most of it waiting for the first Space build.

---

## Before you start (5 min)

1. Make sure the code is pushed to GitHub (branch `main`). Vercel deploys from GitHub.
2. Run the key checker (it never prints secrets):
   ```bash
   source .venv/bin/activate        # or your Python 3.12 environment
   python -m controlplane.scripts.check_keys
   ```
   Groq keys must say OK. Gemini is optional (both of your current Gemini keys are invalid; either create a new key at <https://aistudio.google.com/app/apikey> or delete them from `.env`).
3. Generate two secrets and keep them in a note; you'll paste each in two places:
   ```bash
   python -c "import secrets; print('BACKEND_SECRET=' + secrets.token_hex(32))"
   python -c "import secrets; print('AUTH_SECRET=' + secrets.token_hex(32))"
   ```

## Step 1 — Neon database (3 min)

1. Sign up at <https://neon.tech> (GitHub or Google login, no card).
2. **Create project**: name `controlplane`, region **AWS US East (N. Virginia)**, latest Postgres.
3. Click **Connect**, copy the connection string (`postgresql://neondb_owner:...@ep-xxx.us-east-1.aws.neon.tech/neondb?sslmode=require`).
4. Add to the root `.env`:
   ```
   DATABASE_URL=postgresql://...   (the string you copied)
   BACKEND_SECRET=...              (from "Before you start")
   ```
   Tables are created automatically on first start.

## Step 2 — Gmail app password for e-mail codes (3 min)

1. In the Gmail account that will send codes, turn on **2-Step Verification**: <https://myaccount.google.com/security>.
2. Create an app password at <https://myaccount.google.com/apppasswords> (name it `ControlPlane`), copy the 16 characters without spaces.
3. Add to `.env`:
   ```
   SMTP_USER=yourname@gmail.com
   SMTP_PASSWORD=abcdefghijklmnop
   ```

## Step 3 — Deploy the API to Hugging Face (15 min, mostly waiting)

Hugging Face stopped hosting Docker / CPU Spaces for free accounts (creating one fails with `402 Payment Required`). A free **personal** account in good standing (verified e-mail, older than 30 days) may still host **two Gradio Spaces on ZeroGPU** hardware, so the API is deployed as one of those: same code, started by `app.py` instead of the Dockerfile. The pipeline never uses the GPU; the Space is used for its 16 GB of RAM. If you already have two ZeroGPU Spaces, delete one first at <https://huggingface.co/spaces>.

1. Sign up at <https://huggingface.co/join> and verify the e-mail. Create a **Write** token at <https://huggingface.co/settings/tokens>.
2. On your Mac, inside the project environment (the `(base)` Anaconda prompt does not have these tools):
   ```bash
   source .venv/bin/activate        # prompt changes from (base) to (.venv)
   hf auth login                    # paste the token, answer "n" to the git credential question
   ```
3. Decide the Space name. This guide uses `controlplane-ai`. Its URL will be
   `https://<hf-username>-controlplane-ai.hf.space` (lowercase; `_` and `.` become `-`).
4. Deploy (creates the Space on ZeroGPU, uploads the code + the prebuilt indexes, ~300 MB, and copies your `.env` keys into the Space's encrypted secrets):
   ```bash
   python deploy/deploy_hf.py --space <hf-username>/controlplane-ai --dry-run      # no .env in the list? good
   python deploy/deploy_hf.py --space <hf-username>/controlplane-ai --push-secrets
   ```
5. Watch it start: `https://huggingface.co/spaces/<hf-username>/controlplane-ai?logs=build` installs the Python packages (10–15 min the first time: the standard torch build is about 3 GB). Then the **Container** log shows `[start] serving API on :7860`, the models download (2–4 min, this happens on every restart because a Gradio Space has no image build) and finally `[warmup] done in ...s`. The Space's own page shows "Status: ready" at that point.
6. Check it from your Mac: open `https://<hf-username>-controlplane-ai.hf.space/api/health` — you should see `{"ok":true, ...}`.
7. In the Space **Settings** confirm visibility is **Public** (a private Space would require a Hugging Face login to reach the API).

You'll add one more secret (`ALLOWED_ORIGINS`) in Step 6 once you know the site's address.

## Step 4 — Google sign-in client (8 min)

1. <https://console.cloud.google.com/> → project picker → **New project** `ControlPlane` → create and select it.
2. **APIs & Services → OAuth consent screen** (may be called **Google Auth Platform**; click **Get started**): app name `ControlPlane.ai`, your support e-mail, audience **External**, your contact e-mail → **Create**.
3. **Branding** — Google keeps **Publish app** greyed out until these are saved:
   - **Application home page**: `https://<your-site>.vercel.app`
   - **Application privacy policy link**: `https://<your-site>.vercel.app/privacy` (the site ships this page)
   - **Authorized domains**: `<your-site>.vercel.app` — the full host. `vercel.app` alone is rejected ("must be a top private domain").
   - Leave the logo empty: uploading one triggers a Google review.
4. **Audience → Publish app → Confirm.** Without this only listed test users can sign in. Publishing is free; no review is needed for the e-mail/profile scopes. If the button stays grey, hover it: the tooltip names the missing field.
5. **Clients → Create client**: type **Web application**, name `ControlPlane site`. Under **Authorized redirect URIs** add:
   - `https://<your-site>.vercel.app/api/auth/callback/google`
   - `http://localhost:3000/api/auth/callback/google` (local testing)
6. Copy the **Client ID** and **Client secret**.

## Step 5 — Deploy the site to Vercel (8 min)

1. Sign up at <https://vercel.com/signup> with GitHub.
2. **Add New → Project**, import the `ControlPlane_AI` repository.
3. In the import screen:
   - **Project name**: your choice; it becomes `https://<your-site>.vercel.app`. If the name is taken, Vercel adds a suffix (this repository's own deployment became `controlplane-ai-gold`); use the final host everywhere below.
   - **Root Directory**: click **Edit** and choose **`web`**. This is essential.
   - Framework preset: Next.js (detected automatically).
   - **Environment Variables** — add these:

     | Name | Value |
     |---|---|
     | `AUTH_SECRET` | the AUTH_SECRET you generated |
     | `AUTH_GOOGLE_ID` | Client ID from Step 4 |
     | `AUTH_GOOGLE_SECRET` | Client secret from Step 4 |
     | `BACKEND_URL` | `https://<hf-username>-controlplane-ai.hf.space` |
     | `NEXT_PUBLIC_BACKEND_URL` | the same URL |
     | `BACKEND_SECRET` | the BACKEND_SECRET you generated (must match the Space) |
     | `SMTP_USER` | the Gmail address that sends the codes (Hugging Face blocks SMTP, so the site sends them) |
     | `SMTP_PASSWORD` | its Gmail **app password** |
4. **Deploy**. The build takes 1–2 minutes. Note the final URL (`https://<your-site>.vercel.app`).

## Step 6 — Connect the two (2 min)

1. Hugging Face → your Space → **Settings → Variables and secrets → New secret**:
   - `ALLOWED_ORIGINS` = `https://<your-site>.vercel.app` (the exact site URL, no trailing slash).

   The Space restarts automatically (about 2 minutes until `[warmup] done`).
2. If Vercel gave you a different host than you used in Step 4, update the Google redirect URI (Step 4.5) and the Branding fields (Step 4.3).

## Step 7 — Verify (5 min)

Open **`https://<your-site>.vercel.app`**.

1. If the Space is still starting you'll see **Loading the models** with a progress bar; it switches to the app by itself.
2. **Continue with Google** → you land in the chat. Pick a demo prompt from the left and send it: the stage path lights up, the answer streams, a verdict stamp appears, and the conversation shows up in the list.
3. Refresh the page: still signed in, conversation still there.
4. In a private window, sign in with a **different e-mail using a code**. The code e-mail should arrive within a minute (check spam). This account must see **no** conversations from the first one.
5. Try `Has my leave request been approved?` to see the human-in-the-loop pause, answer the clarification, and watch it re-run.
6. **Sign out** → you're back on the sign-in page.

## Step 8 — Keep the Space awake (2 min)

Free Spaces sleep after 48 hours with no requests; the next visitor then waits 3–6 minutes on the "Waking the engine" screen (packages are cached, but the models download again). The repository already contains `.github/workflows/keepalive.yml`:

1. GitHub repo → **Settings → Secrets and variables → Actions → Variables → New repository variable**: `SPACE_URL` = `https://<hf-username>-controlplane-ai.hf.space`.
2. **Actions → keep-space-awake → Run workflow** once to confirm it passes.
3. GitHub pauses scheduled workflows after 60 days without commits; re-enable from the Actions tab if that happens. Alternative that never expires: a free job on <https://cron-job.org> that GETs `.../api/health` every 6 hours.

## Updating later

- **Site**: push to `main`; Vercel redeploys automatically.
- **API**: `python deploy/deploy_hf.py --space <hf-username>/controlplane-ai` (add `--push-secrets` only when keys change).

---

## Local development

```bash
# backend (clean Python 3.12 env; the Anaconda base env crashes on faiss+torch+xgboost)
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r deploy/requirements.txt
source deploy/macos_dev_env.sh           # macOS only: unifies the four OpenMP runtimes (else: segfault 139)
CP_HF_ONLINE=1 CP_DETOXIFY_ALLOW_DOWNLOAD=1 BACKEND_SECRET=devsecret \
ALLOWED_ORIGINS=http://localhost:3000 CP_OTP_DEV_ECHO=1 python start.py       # http://localhost:7860

# site
cd web && npm install && npm run dev                                           # http://localhost:3000
```

`web/.env.local` holds the dev values (`BACKEND_URL=http://localhost:7860`, `BACKEND_SECRET=devsecret`, …).
Add `CP_DISABLE_DETOXIFY=1` to skip the 418 MB Detoxify checkpoint locally (GitHub serves it slowly; the Space downloads it at boot on Hugging Face's network). The toxicity ensemble then runs with its two Hugging Face models.
`CP_OTP_DEV_ECHO=1` (only when SMTP is not configured) prints the sign-in code in the on-screen message instead of e-mailing it, so you can sign in locally without Gmail. Never set it on the Space.
Without `DATABASE_URL`, history goes to `.data/controlplane.db` (SQLite).
The old Streamlit UI still runs with `CP_SERVE=streamlit CP_AUTH_DISABLED=1 python start.py`.
`python app.py` runs exactly what the Space runs (API + status page); `python start.py` is the Docker image's entry point, kept for any Docker host.

## Settings reference

| Variable | Where | Default | Purpose |
|---|---|---|---|
| `BACKEND_SECRET` | Space + Vercel | — | shared secret; signs user tokens, guards auth endpoints |
| `ALLOWED_ORIGINS` | Space | — | comma list of site origins allowed by CORS |
| `DATABASE_URL` | Space | SQLite | Neon Postgres for history |
| `SMTP_USER` / `SMTP_PASSWORD` (`SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`) | Vercel | Gmail 465 | e-mail codes (Spaces block SMTP) |
| `CP_USER_HOURLY_LIMIT` | Space | 40 | questions per user per hour (0 = unlimited) |
| `CP_OTP_GLOBAL_PER_HOUR` | Space | 80 | max code e-mails per hour, server-wide |
| `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Vercel | — | Auth.js session signing + Google |
| `BACKEND_URL`, `NEXT_PUBLIC_BACKEND_URL` | Vercel | — | the Space URL (server-side and browser-side) |

## Troubleshooting

| Symptom | Fix |
|---|---|
| `deploy_hf.py` fails with `402 Payment Required` | Your account already has 2 ZeroGPU Spaces (delete one), or it is younger than 30 days / e-mail not verified (wait or verify), or you are deploying into an **organization** (use your personal account). |
| Space status shows `No @spaces.GPU function detected during startup` (Space page → the error banner; the container log just ends with "Shutting down") | The deployed `app.py` is older than this guide. Pull `main` and rerun the deploy command; the current entry point registers the required GPU probe. |
| `deploy_hf.py` fails at `request_space_hardware` / "hardware ... not valid" | Hugging Face renamed the ZeroGPU tier. Rerun with `--space ...` after setting the hardware by hand: Space → **Settings → Hardware → ZeroGPU**, then rerun the deploy command (it only requests hardware when the Space isn't already on ZeroGPU). |
| Container log: `ImportError` / `spaces` / CUDA mentioned at start, or `torch` fails to import | The ZeroGPU runtime objected to the CPU-only torch build. Paste the first error lines back to me; the fix is a different torch pin in `deploy/requirements.txt`. |
| Container log: the models load, then the container restarts before `[warmup] done` | Out of memory on this hardware. Paste the log; the fallback is dropping one of the three toxicity models. |
| Space page shows the status screen but `https://<space>/api/health` is 404 | Hugging Face started the Gradio object instead of `app.py`. Check the Space README has `app_file: app.py` (the deploy script writes it); rerun the deploy. |
| Space log shows `Runtime error` right after the packages install | Open the Container log; the first lines name the failing import. Rerun `python deploy/deploy_hf.py --space ...` after fixing. |
| Site shows "Waking the engine" for more than 8 minutes | Open `https://<space>/api/health` directly. If it fails, check the Space's Container logs; if the Space is **paused** (HF pauses Spaces that error repeatedly), click **Restart**. |
| Site stays on "Waking the engine" although `https://<space>/api/health` works in a new tab (browser console shows a CORS error) | `ALLOWED_ORIGINS` on the Space must equal the site origin exactly (`https://<your-site>.vercel.app`, no path, no trailing slash). |
| Chat shows "unauthorized" right after signing in, or every question fails with "unauthorized" | `BACKEND_SECRET` differs between Vercel and the Space. Set the same value in both and redeploy the site. |
| Google: `redirect_uri_mismatch` | The URI in Step 4.5 must be exactly `https://<your-site>.vercel.app/api/auth/callback/google`. Click **error details** on Google's error page to see the host the site actually sent. |
| Google: "access blocked: app is in testing" | Publish the consent screen (Step 4.4). |
| Google: **Publish app** is greyed out | Fill in the Branding home page, privacy link and authorized domain (Step 4.3), save, reload the Audience page. |
| No code e-mail, or the code request times out | `SMTP_USER` and `SMTP_PASSWORD` must be set on **Vercel**, then redeploy. Check spam; `SMTP_PASSWORD` must be an **app password**; `python -m controlplane.scripts.check_keys` reports "SMTP login". |
| Vercel build fails | Root Directory must be `web`. Open the build log; `npm run build` must pass locally first. |
| Questions blocked with "limit of 40 questions per hour" | Raise `CP_USER_HOURLY_LIMIT` on the Space (0 = unlimited). |
