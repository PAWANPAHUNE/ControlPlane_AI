import { beforeEach, describe, expect, it, vi } from "vitest";

const serviceFetch = vi.fn();
vi.mock("@/lib/backend", () => ({ serviceFetch: (...a: unknown[]) => serviceFetch(...a) }));

import { authConfig } from "../authConfig";

const cb = authConfig.callbacks!;

describe("Auth.js callbacks", () => {
  beforeEach(() => serviceFetch.mockReset());

  it("links a Google sign-in to the backend user id", async () => {
    serviceFetch.mockResolvedValueOnce({ id: "be-123", email: "a@x.io", name: "Ada" });
    const token = await cb.jwt!({
      token: {},
      user: { id: "google-sub", email: "A@x.io", name: "Ada" },
      account: { provider: "google", type: "oidc", providerAccountId: "g" },
      profile: { email: "A@x.io", name: "Ada", email_verified: true },
    } as never);
    expect(serviceFetch).toHaveBeenCalledWith("/api/auth/upsert", { email: "a@x.io", name: "Ada", provider: "google" });
    expect(token.uid).toBe("be-123");
    const session = await cb.session!({ session: { user: {} }, token } as never);
    expect((session as { user: { id: string } }).user.id).toBe("be-123");
  });

  it("keeps the credentials (e-mail code) user id as uid", async () => {
    const token = await cb.jwt!({
      token: {},
      user: { id: "be-9", email: "c@x.io", name: "c" },
      account: { provider: "otp", type: "credentials", providerAccountId: "c@x.io" },
    } as never);
    expect(token.uid).toBe("be-9");
    expect(serviceFetch).not.toHaveBeenCalled();
  });

  it("rejects an unverified Google e-mail and marks a backend outage on the token", async () => {
    expect(
      await cb.signIn!({ account: { provider: "google" }, profile: { email_verified: false } } as never),
    ).toBe(false);
    serviceFetch.mockRejectedValueOnce(new Error("fetch failed"));
    const token = await cb.jwt!({
      token: {},
      user: { id: "google-sub", email: "b@x.io" },
      account: { provider: "google", type: "oidc", providerAccountId: "g" },
      profile: { email: "b@x.io", email_verified: true },
    } as never);
    expect(token.uid).toBeUndefined();
    expect(token.backendError).toBe(true);
  });
});
