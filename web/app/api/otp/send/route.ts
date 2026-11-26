// Asks the backend to e-mail a 6-digit sign-in code. Always answers 200 with
// {ok, message} so the login form can show the backend's own wording inline.
import { NextResponse } from "next/server";

import { serviceFetch } from "@/lib/backend";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let email = "";
  try {
    const body = (await req.json()) as { email?: unknown };
    email = String(body?.email ?? "").trim().toLowerCase();
  } catch {
    return NextResponse.json({ ok: false, message: "Enter a valid e-mail address." });
  }
  try {
    const res = await serviceFetch<{ ok: boolean; message: string }>("/api/auth/otp/send", { email });
    return NextResponse.json({ ok: Boolean(res.ok), message: String(res.message ?? "") });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Couldn't reach the sign-in service.";
    return NextResponse.json({ ok: false, message });
  }
}
