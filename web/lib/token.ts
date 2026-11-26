// Server-only. Mints the short-lived user token the browser presents to the
// Python backend. Format (identical to controlplane/api/tokens.py):
//   cp1.<b64url(payload JSON)>.<b64url(HMAC-SHA256(secret, b64url-payload-string))>
// payload = {"uid","email","name","exp"} in that key order, compact JSON, exp = epoch seconds.
import { createHmac } from "node:crypto";

export const TOKEN_TTL_S = 600;

export interface TokenUser {
  uid: string;
  email: string;
  name: string;
}

function b64url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function mintUserToken(
  user: TokenUser,
  secret: string,
  ttlS: number = TOKEN_TTL_S,
  now: number = Date.now() / 1000,
): string {
  const payload = {
    uid: String(user.uid),
    email: String(user.email ?? ""),
    name: String(user.name ?? ""),
    exp: Math.floor(now) + Math.floor(ttlS),
  };
  const enc = b64url(Buffer.from(JSON.stringify(payload), "utf8"));
  const sig = b64url(createHmac("sha256", Buffer.from(secret, "utf8")).update(enc, "utf8").digest());
  return `cp1.${enc}.${sig}`;
}
