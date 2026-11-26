// Auth.js configuration, kept separate from auth.ts so the callbacks can be unit-tested.
// Identity lives here (JWT sessions); user data lives in the Python backend. Google
// sign-ins are upserted in the backend so both sign-in methods resolve to ONE backend
// user per e-mail address.
import type { NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";

import { serviceFetch } from "@/lib/backend";

interface BackendUser {
  id: string;
  email: string;
  name?: string;
  provider?: string;
}

interface OtpVerifyResponse {
  ok: boolean;
  message: string;
  user?: BackendUser;
}

export const authConfig: NextAuthConfig = {
  session: { strategy: "jwt" },
  pages: { signIn: "/login", error: "/login" },
  trustHost: true,
  providers: [
    Google,
    Credentials({
      id: "otp",
      name: "E-mail code",
      credentials: { email: {}, code: {} },
      authorize: async (credentials) => {
        const email = String(credentials?.email ?? "").trim().toLowerCase();
        const code = String(credentials?.code ?? "").trim();
        if (!email || !code) return null;
        try {
          const res = await serviceFetch<OtpVerifyResponse>("/api/auth/otp/verify", { email, code });
          if (!res.ok || !res.user) return null;
          return { id: res.user.id, email: res.user.email, name: res.user.name || res.user.email.split("@")[0] };
        } catch {
          return null;
        }
      },
    }),
  ],
  callbacks: {
    async signIn({ account, profile }) {
      if (account?.provider === "google" && profile && profile.email_verified === false) {
        return false;
      }
      return true;
    },
    async jwt({ token, user, account, profile }) {
      if (account && user) {
        // runs only at sign-in
        if (account.provider === "google") {
          const email = String(profile?.email ?? user.email ?? "").trim().toLowerCase();
          const name = String(profile?.name ?? user.name ?? "");
          try {
            const bu = await serviceFetch<BackendUser>("/api/auth/upsert", { email, name, provider: "google" });
            token.uid = bu.id;
            token.email = bu.email;
            token.name = name || bu.name || email;
            delete token.backendError;
          } catch {
            // The pipeline server is asleep or unreachable: finish the sign-in
            // without a backend id. The home page sends the user back to /login
            // with a "server is waking up, try again" message instead of an
            // Auth.js error page.
            token.backendError = true;
          }
        } else {
          token.uid = String(user.id);
          token.email = user.email ?? token.email;
          token.name = user.name ?? token.name;
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (token.uid) session.user.id = String(token.uid);
      if (token.email) session.user.email = String(token.email);
      if (token.name) session.user.name = String(token.name);
      return session;
    },
  },
};
