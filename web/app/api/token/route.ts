// Mints the short-lived backend token for the signed-in user. The browser calls
// this, caches the token, and talks to the backend directly (streaming included).
import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { mintUserToken, TOKEN_TTL_S } from "@/lib/token";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  const user = session?.user;
  if (!user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const secret = (process.env.BACKEND_SECRET ?? "").trim();
  if (!secret) {
    return NextResponse.json({ error: "BACKEND_SECRET is not configured" }, { status: 500 });
  }
  const now = Date.now() / 1000;
  const token = mintUserToken(
    { uid: user.id, email: user.email ?? "", name: user.name ?? "" },
    secret,
    TOKEN_TTL_S,
    now,
  );
  return NextResponse.json(
    { token, exp: Math.floor(now) + TOKEN_TTL_S, backendUrl: process.env.NEXT_PUBLIC_BACKEND_URL ?? "" },
    { headers: { "cache-control": "no-store" } },
  );
}
