import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { sendMail, createTransport } = vi.hoisted(() => {
  const sendMail = vi.fn();
  return { sendMail, createTransport: vi.fn(() => ({ sendMail })) };
});
vi.mock("nodemailer", () => ({ default: { createTransport } }));

import { POST } from "../../app/api/otp/send/route";

const ask = async (email = "Ada@x.io") =>
  (await POST(new Request("http://t/api/otp/send", { method: "POST", body: JSON.stringify({ email }) }))).json();
const backend = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body)));

describe("sending a sign-in code", () => {
  beforeEach(() => {
    sendMail.mockReset();
    createTransport.mockClear();
    vi.stubEnv("BACKEND_URL", "https://be");
    vi.stubEnv("BACKEND_SECRET", "s");
    vi.stubEnv("SMTP_USER", "me@gmail.com");
    vi.stubEnv("SMTP_PASSWORD", "abcd efgh");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("mails the code from the site and never returns it to the browser", async () => {
    const f = backend({ ok: true, message: "We sent a code.", code: "123456" });
    vi.stubGlobal("fetch", f);
    const r = await ask();
    expect(String((f.mock.calls as unknown[][])[0][0])).toBe("https://be/api/auth/otp/issue");
    expect(sendMail.mock.calls[0][0]).toMatchObject({ to: "ada@x.io" });
    expect(sendMail.mock.calls[0][0].text).toContain("123456");
    expect(r).toEqual({ ok: true, message: "We sent a code." });
  });

  it("sends nothing when the backend refuses", async () => {
    vi.stubGlobal("fetch", backend({ ok: false, message: "Too many codes requested.", code: null }));
    expect(await ask()).toEqual({ ok: false, message: "Too many codes requested." });
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("explains a mail failure without leaking details", async () => {
    vi.stubGlobal("fetch", backend({ ok: true, message: "We sent a code.", code: "123456" }));
    sendMail.mockRejectedValueOnce(new Error("535 bad login me@gmail.com"));
    const r = await ask();
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/Google/);
    expect(r.message).not.toMatch(/535|123456/);
  });

  it("lets the backend send when the site has no mail account", async () => {
    vi.stubEnv("SMTP_PASSWORD", "");
    const f = backend({ ok: true, message: "We sent a code." });
    vi.stubGlobal("fetch", f);
    expect((await ask()).ok).toBe(true);
    expect(String((f.mock.calls as unknown[][])[0][0])).toBe("https://be/api/auth/otp/send");
    expect(createTransport).not.toHaveBeenCalled();
  });

  it("turns a timeout into plain words", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new DOMException("The operation was aborted due to timeout", "TimeoutError"); }));
    const r = await ask();
    expect(r.ok).toBe(false);
    expect(r.message).not.toMatch(/aborted/);
  });
});
