// Minimal Server-Sent-Events frame parser for fetch() streams (POST bodies can't
// use EventSource). Frames are `event: <name>\ndata: <json>\n\n`; a chunk may end
// mid-frame, so the unparsed tail is returned as `carry` for the next call.
export type SseFrame = { event: string; data: string };

export function parseSSE(chunk: string, carry: string): { events: SseFrame[]; carry: string } {
  const text = (carry + chunk).replace(/\r\n/g, "\n");
  const events: SseFrame[] = [];
  let start = 0;
  for (;;) {
    const end = text.indexOf("\n\n", start);
    if (end < 0) break;
    const block = text.slice(start, end);
    start = end + 2;
    let event = "message";
    const data: string[] = [];
    for (const line of block.split("\n")) {
      if (!line || line.startsWith(":")) continue;
      const i = line.indexOf(":");
      const field = i < 0 ? line : line.slice(0, i);
      let value = i < 0 ? "" : line.slice(i + 1);
      if (value.startsWith(" ")) value = value.slice(1);
      if (field === "event") event = value;
      else if (field === "data") data.push(value);
    }
    if (data.length) events.push({ event, data: data.join("\n") });
  }
  return { events, carry: text.slice(start) };
}
