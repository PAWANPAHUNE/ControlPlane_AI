import { describe, expect, it } from "vitest";
import { MullFeed } from "../mull";

describe("MullFeed", () => {
  it("reveals three more words per pump for a stage's script", () => {
    const feed = new MullFeed();
    feed.addStage("guardrails");
    const a = feed.pump();
    const b = feed.pump();
    const c = feed.pump();
    expect(a.split(/\s+/).length).toBe(3);
    expect(b.split(/\s+/).length).toBe(6);
    expect(c.split(/\s+/).length).toBe(9);
    expect(b.startsWith(a)).toBe(true);
  });

  it("ignores a stage it has already queued and keeps the tail bounded", () => {
    const feed = new MullFeed();
    feed.addStage("retrieval");
    feed.addStage("retrieval");
    let out = "";
    for (let i = 0; i < 200; i++) out = feed.pump();
    expect(out.split(/\s+/).length).toBeLessThanOrEqual(80);
  });
});
