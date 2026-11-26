import { describe, expect, it } from "vitest";
import { parseSSE } from "../sse";

describe("parseSSE", () => {
  it("reassembles events split across chunks and keeps the partial tail", () => {
    const c1 = 'event: meta\ndata: {"thread_id":"t1"}\n\nevent: tok';
    const c2 = 'en\ndata: {"token":"Hel';
    const c3 = 'lo"}\n\nevent: node\ndata: {"no';
    let carry = "";
    let events: { event: string; data: string }[] = [];
    for (const chunk of [c1, c2, c3]) {
      const r = parseSSE(chunk, carry);
      events = events.concat(r.events);
      carry = r.carry;
    }
    expect(events).toEqual([
      { event: "meta", data: '{"thread_id":"t1"}' },
      { event: "token", data: '{"token":"Hello"}' },
    ]);
    expect(carry).toBe('event: node\ndata: {"no');
  });

  it("accepts CRLF line endings and ignores comment lines", () => {
    const r = parseSSE(": keep-alive\r\nevent: done\r\ndata: {}\r\n\r\n", "");
    expect(r.events).toEqual([{ event: "done", data: "{}" }]);
    expect(r.carry).toBe("");
  });
});
