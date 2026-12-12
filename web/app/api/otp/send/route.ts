// Sends a 6-digit sign-in code. The backend creates, stores and rate-limits it; this
// site mails it (the backend's host blocks SMTP). Always answers 200 with {ok, message}
// so the login form can show the wording inline. The code never reaches the browser.
import { NextResponse } from "next/server";

import { BackendError, serviceFetch } from "@/lib/backend";
import { mailConfigured, sendCodeMail } from "@/lib/mail";

export const dynamic = "force-dynamic";
export const maxDuration = 45; // backend (20 s) + mail server (10 s), with room to spare

const MAIL_FAILED = "Couldn't send the e-mail right now. Please try again, or use Google sign-in.";
const SERVER_SLOW = "The pipeline server didn't answer in time. Wait a minute and try again.";

const reply = (ok: boolean, message: string) => NextResponse.json({ ok, message });

export async function POST(req: Request) {
  let email = "";
  try {
    const body = (await req.json()) as { email?: unknown };
    email = String(body?.email ?? "").trim().toLowerCase();
  } catch {
    return reply(false, "Enter a valid e-mail address.");
  }

  const mailHere = mailConfigured();
  let issued: { ok: boolean; message: string; code?: string | null };
  try {
    // without a mail account here (local development) the backend sends it itself
    issued = await serviceFetch(mailHere ? "/api/auth/otp/issue" : "/api/auth/otp/send", { email });
  } catch (e) {
    console.error("[otp] backend:", e);
    return reply(false, e instanceof BackendError ? e.message : SERVER_SLOW);
  }
  if (!issued.ok || !mailHere) return reply(Boolean(issued.ok), String(issued.message ?? ""));

  try {
    if (!issued.code) throw new Error("the backend returned no code");
    await sendCodeMail(email, issued.code);
  } catch (e) {
    console.error("[otp] mail:", e);
    return reply(false, MAIL_FAILED);
  }
  return reply(true, issued.message);
}
