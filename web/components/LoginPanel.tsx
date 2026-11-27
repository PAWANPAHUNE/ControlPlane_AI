"use client";

import { useEffect, useState } from "react";
import { signIn } from "next-auth/react";
import StageStrip from "./StageStrip";
import { Stage } from "@/lib/stages";
import { health } from "@/lib/api";

type Step = "email" | "code";

// Auth.js redirects here with ?error=<code>; say what happened in plain words.
const ERROR_TEXT: Record<string, string> = {
  backend: "You signed in, but the pipeline server was still waking up so your account couldn't be linked. Wait for the status below to say ready, then sign in again.",
  AccessDenied: "That Google account's e-mail address isn't verified, so it can't be used here. Try another account or an e-mail code.",
  Configuration: "The pipeline server didn't answer during sign-in. It is probably waking up; wait a minute and try again.",
  CallbackRouteError: "The pipeline server didn't answer during sign-in. It is probably waking up; wait a minute and try again.",
  OAuthCallbackError: "Google sign-in was cancelled or timed out. Please try again.",
};

export default function LoginPanel({
  googleEnabled,
  emailEnabled,
  error,
}: {
  googleEnabled: boolean;
  emailEnabled: boolean;
  error?: string | null;
}) {
  const [step, setStep] = useState<Step>("email");
  // Sign-in itself calls the pipeline server (e-mail codes, Google account
  // linking), so a sleeping Space must be handled HERE, not only after login.
  const [serverReady, setServerReady] = useState<boolean | null>(null);
  const [serverStep, setServerStep] = useState("");
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      const h = await health();
      if (!alive) return;
      const ready = Boolean(h?.ok && h.warm.done);
      setServerReady(ready);
      setServerStep(h?.warm?.step ?? "");
      if (!ready) timer = setTimeout(tick, 3000);
    };
    tick();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, []);
  const gate = serverReady !== true;
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setNote(null);
    try {
      const r = await fetch("/api/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const j = (await r.json()) as { ok: boolean; message: string };
      setNote({ kind: j.ok ? "ok" : "err", text: j.message });
      if (j.ok) setStep("code");
    } catch {
      setNote({ kind: "err", text: "Couldn't reach the sign-in service. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNote(null);
    const res = await signIn("otp", { email, code, redirect: false });
    setBusy(false);
    if (res?.error) {
      setNote({ kind: "err", text: "That code isn't right or has expired. Check the e-mail and try again." });
      return;
    }
    window.location.href = "/";
  }

  return (
    <main className="min-h-screen grid lg:grid-cols-[1.1fr_1fr]">
      <section className="plot-grid px-6 py-12 lg:px-16 lg:py-20 flex flex-col justify-center border-b lg:border-b-0 lg:border-r border-rule">
        <p className="display text-sm text-muted">ControlPlane.ai</p>
        <h1 className="display text-4xl lg:text-5xl font-semibold leading-[1.05] mt-4 max-w-[18ch]">
          Every answer is audited before you see it.
        </h1>
        <p className="text-muted mt-5 max-w-[48ch]">
          Ask about refunds, HR policy, Azure, product meetings or content safety. Watch the question pass through
          guardrails, a semantic cache, an intelligent router, hybrid retrieval, then two parallel audits for
          grounding and responsibility, and get a verdict with the evidence.
        </p>
        <div className="mt-10">
          <StageStrip current={Stage.START} visited={STAGE_IDS} sweep />
        </div>
        <div className="mt-8 flex flex-wrap gap-2">
          <span className="stamp stamp-safe">Safe</span>
          <span className="stamp stamp-edit">Edit</span>
          <span className="stamp stamp-hitl">Human in the loop</span>
          <span className="stamp stamp-block">Block</span>
        </div>
      </section>

      <section className="px-6 py-12 lg:px-16 flex items-center">
        <div className="w-full max-w-sm">
          <h2 className="display text-xl">Sign in to try it</h2>
          <p className="text-muted text-sm mt-1">Your conversations are private to your account.</p>
          {gate && (
            <p className="text-hitl text-sm mt-3" role="status">
              {serverReady === null
                ? "Checking the pipeline server…"
                : serverStep && serverStep !== "ready"
                  ? `Waking the engine: ${serverStep}. Sign-in opens as soon as it's ready.`
                  : "Waking the engine. The pipeline server sleeps when idle and takes a minute or two to start; sign-in opens as soon as it's ready."}
            </p>
          )}
          {error && (
            <p className="text-block text-sm mt-3" role="alert">
              {ERROR_TEXT[error] ?? "Sign-in didn't complete. Please try again."}
            </p>
          )}

          {googleEnabled && (
            <button className="btn btn-primary w-full mt-6" onClick={() => signIn("google", { callbackUrl: "/" })} disabled={busy || gate}>
              Continue with Google
            </button>
          )}

          {emailEnabled && (
            <>
              {googleEnabled ? (
                <p className="text-faint text-sm text-center my-4">or use any e-mail address</p>
              ) : (
                <div className="mt-6" />
              )}
              {step === "email" ? (
                <form onSubmit={sendCode} className="space-y-3">
                  <label className="block text-sm text-muted" htmlFor="email">
                    E-mail address
                  </label>
                  <input
                    id="email"
                    className="field"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                  <button className="btn w-full" type="submit" disabled={busy || !email || gate}>
                    {busy ? "Sending the code…" : "Send me a sign-in code"}
                  </button>
                </form>
              ) : (
                <form onSubmit={verify} className="space-y-3">
                  <p className="text-sm text-muted">
                    We sent a 6-digit code to <span className="text-text">{email}</span>. Check your inbox and spam.
                  </p>
                  <label className="block text-sm text-muted" htmlFor="code">
                    6-digit code
                  </label>
                  <input
                    id="code"
                    className="field tracking-[0.3em] text-lg"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    autoFocus
                    placeholder="123456"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  />
                  <button className="btn btn-primary w-full" type="submit" disabled={busy || code.length !== 6}>
                    {busy ? "Checking…" : "Verify and sign in"}
                  </button>
                  <div className="flex gap-2">
                    <button type="button" className="btn btn-quiet flex-1" onClick={() => sendCode()} disabled={busy}>
                      Resend code
                    </button>
                    <button
                      type="button"
                      className="btn btn-quiet flex-1"
                      onClick={() => {
                        setStep("email");
                        setCode("");
                        setNote(null);
                      }}
                    >
                      Use another e-mail
                    </button>
                  </div>
                </form>
              )}
            </>
          )}

          {!googleEnabled && !emailEnabled && (
            <p className="text-block text-sm mt-6">
              Sign-in is not configured on this server yet. Set AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET or BACKEND_URL (see
              DEPLOYMENT.md).
            </p>
          )}

          {note && (
            <p className={`text-sm mt-4 ${note.kind === "ok" ? "text-safe" : "text-block"}`} role="status">
              {note.text}
            </p>
          )}
          <p className="text-faint text-xs mt-10">
            Portfolio project. <a href="/privacy" className="underline underline-offset-4">Privacy</a>
          </p>
        </div>
      </section>
    </main>
  );
}

const STAGE_IDS = [
  "guardrails",
  "semantic_cache",
  "rag_router",
  "retrieval",
  "answer_generation",
  "performance",
  "responsibility",
  "aggregate",
  "finalize",
];
