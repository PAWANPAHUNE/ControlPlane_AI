import { describe, expect, it } from "vitest";
import { mintUserToken } from "../token";

// Pinned from the Python side (controlplane/api/tokens.py):
//   mint_user_token({"id": "u1", "email": "a@x.io", "name": "A"}, "s3cret", ttl_s=60, now=1000.0)
const PINNED =
  "cp1.eyJ1aWQiOiJ1MSIsImVtYWlsIjoiYUB4LmlvIiwibmFtZSI6IkEiLCJleHAiOjEwNjB9.Lt862zCcXfQcU5Yt3jPVvUgAkM2sxAGVeTBpf6dAaS8";

describe("mintUserToken", () => {
  it("produces exactly the token the Python backend mints for the same input", () => {
    const t = mintUserToken({ uid: "u1", email: "a@x.io", name: "A" }, "s3cret", 60, 1000);
    expect(t).toBe(PINNED);
  });

  it("changes the signature when the secret changes", () => {
    const a = mintUserToken({ uid: "u1", email: "a@x.io", name: "A" }, "s3cret", 60, 1000);
    const b = mintUserToken({ uid: "u1", email: "a@x.io", name: "A" }, "other", 60, 1000);
    expect(a.split(".")[1]).toBe(b.split(".")[1]);
    expect(a.split(".")[2]).not.toBe(b.split(".")[2]);
  });
});
