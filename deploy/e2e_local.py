"""
End-to-end check of site + API without a browser.

    python deploy/e2e_local.py --site http://localhost:3000 --api http://localhost:7860 --secret devsecret

Flow (exactly what the browser does):
  1. POST <site>/api/otp/send          -> code (needs CP_OTP_DEV_ECHO=1 on the API, SMTP unset)
  2. POST <site>/api/auth/callback/otp -> Auth.js session cookie (Credentials provider "otp")
  3. GET  <site>/api/token             -> short-lived backend token
  4. POST <api>/api/query (SSE)        -> events: meta, node..., token..., final, done
  5. GET  <api>/api/threads            -> the new thread, owned by this user only
  6. a second user sees an empty thread list
Exit code 0 = all checks passed.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import time

import httpx


def _sse(resp: httpx.Response):
    buf = ""
    for chunk in resp.iter_text():
        buf += chunk
        while "\n\n" in buf:
            frame, buf = buf.split("\n\n", 1)
            ev, data = "message", ""
            for line in frame.splitlines():
                if line.startswith("event:"):
                    ev = line[6:].strip()
                elif line.startswith("data:"):
                    data += line[5:].strip()
            yield ev, (json.loads(data) if data else {})


def sign_in(site: str, email: str) -> httpx.Client:
    c = httpx.Client(base_url=site, timeout=60, follow_redirects=False)
    r = c.post("/api/otp/send", json={"email": email})
    j = r.json()
    assert j.get("ok"), f"otp send failed: {j}"
    m = re.search(r"dev code: (\d{6})", j["message"])
    assert m, f"no dev code in message (set CP_OTP_DEV_ECHO=1 on the API, SMTP unset): {j['message']}"
    code = m.group(1)
    csrf = c.get("/api/auth/csrf").json()["csrfToken"]
    r = c.post("/api/auth/callback/otp", data={"csrfToken": csrf, "email": email, "code": code, "redirect": "false"})
    assert r.status_code in (200, 302), f"callback HTTP {r.status_code}: {r.text[:200]}"
    assert any("session-token" in k for k in c.cookies.keys()), f"no session cookie; cookies={list(c.cookies.keys())}"
    print(f"  signed in as {email}")
    return c


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", default="http://localhost:3000")
    ap.add_argument("--api", default="http://localhost:7860")
    ap.add_argument("--query", default="How do I get a refund for an order I never received?")
    args = ap.parse_args()
    t0 = time.time()

    h = httpx.get(f"{args.api}/api/health", timeout=10).json()
    assert h["ok"] and h["warm"]["done"], f"API not warm: {h['warm']}"
    print(f"  API healthy (db={h['db']}, llm={h['llm']})")

    alice = sign_in(args.site, "alice.e2e@example.com")
    tok = alice.get("/api/token").json()
    assert tok.get("token", "").startswith("cp1."), tok
    hdr = {"Authorization": f"Bearer {tok['token']}"}
    api = httpx.Client(base_url=tok["backendUrl"] or args.api, timeout=120, headers=hdr)

    meta = api.get("/api/meta").json()
    assert len(meta["kbs"]) == 5 and meta["demo_prompts"], meta.keys()

    kinds, tokens, final = [], 0, None
    with api.stream("POST", "/api/query", json={"query": args.query}) as r:
        assert r.status_code == 200, r.read()[:200]
        for ev, data in _sse(r):
            kinds.append(ev)
            if ev == "token":
                tokens += 1
            if ev == "final":
                final = data
    assert kinds[0] == "meta" and kinds[-1] == "done" and final, kinds[:5]
    st = final["state"]
    print(f"  streamed {tokens} tokens; verdict={final.get('verdict')} route={st.get('selected_kb')} "
          f"model={(st.get('model_used') or '-').split('/')[-1]} graph={(st.get('total_latency_ms') or 0)/1000:.1f}s")
    assert "node" in kinds

    threads = api.get("/api/threads").json()["threads"]
    assert len(threads) == 1, threads
    th = api.get(f"/api/threads/{threads[0]['id']}").json()
    assert [m["role"] for m in th["history"]] == ["user", "assistant"], th["history"]
    print(f"  thread persisted: {threads[0]['title']!r}")

    bob = sign_in(args.site, "bob.e2e@example.com")
    btok = bob.get("/api/token").json()["token"]
    bapi = httpx.Client(base_url=tok["backendUrl"] or args.api, timeout=30, headers={"Authorization": f"Bearer {btok}"})
    assert bapi.get("/api/threads").json()["threads"] == [], "bob can see alice's threads!"
    assert bapi.get(f"/api/threads/{threads[0]['id']}").status_code == 404
    print("  isolation ok: second user sees nothing of the first")

    assert api.delete(f"/api/threads/{threads[0]['id']}").json()["ok"]
    assert api.get("/api/threads").json()["threads"] == []
    print(f"PASS in {time.time() - t0:.1f}s")


if __name__ == "__main__":
    try:
        main()
    except AssertionError as e:
        print(f"FAIL: {e}")
        sys.exit(1)
