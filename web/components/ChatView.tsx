"use client";

import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { HistoryEntry, InterruptPayload } from "@/lib/types";
import StageStrip from "./StageStrip";
import MullTicker from "./MullTicker";
import HitlPanel from "./HitlPanel";
import { Badges, VerdictStamp } from "./Verdict";

export type LiveRun = {
  busy: boolean;
  stage: string;
  visited: string[];
  mull: string;
  started: boolean;
  tokens: string;
};

function Markdown({ text }: { text: string }) {
  return (
    <div className="answer">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
    </div>
  );
}

function Meta({ m }: { m?: HistoryEntry["meta"] }) {
  if (!m) return null;
  const bits = [
    m.decision && `decision ${m.decision}`,
    m.route && `route ${m.route}`,
    m.model && `model ${m.model}`,
    m.latency_s != null && `${m.latency_s} s`,
  ].filter(Boolean) as string[];
  if (!bits.length) return null;
  return <p className="text-faint text-xs mt-2">{bits.join("  ·  ")}</p>;
}

export default function ChatView({
  history,
  live,
  pending,
  onSend,
  onResume,
  disabled,
  hourlyLimit,
}: {
  history: HistoryEntry[];
  live: LiveRun;
  pending: InterruptPayload | null;
  onSend: (q: string) => void;
  onResume: (reply: string) => void;
  disabled: boolean;
  hourlyLimit: number;
}) {
  const [draft, setDraft] = useState("");
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [history.length, live.tokens, live.stage]);

  function submit() {
    const q = draft.trim();
    if (!q || disabled) return;
    setDraft("");
    onSend(q);
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex-1 min-h-0 overflow-y-auto scroll-thin px-4 lg:px-8 py-6 space-y-8">
        {history.length === 0 && !live.busy && (
          <div className="max-w-[60ch] text-muted">
            <p className="display text-lg text-text">Ask anything the knowledge bases cover.</p>
            <p className="mt-2">
              Refund and order questions, KESPL HR policy, Azure App Service, the remote-control design meetings, or
              content-safety analysis. Pick a demo prompt from the left to see each part of the pipeline work.
            </p>
          </div>
        )}
        {history.map((m, i) => (
          <article key={i} className={m.role === "user" ? "max-w-[72ch]" : ""}>
            {m.role === "user" ? (
              <div>
                <p className="stat-label">You</p>
                <p className="mt-1 whitespace-pre-wrap text-text">{m.content}</p>
              </div>
            ) : (
              <div>
                <div className="flex items-center gap-3">
                  <p className="stat-label">ControlPlane</p>
                  <VerdictStamp verdict={m.verdict} />
                </div>
                <div className={`mt-2 ${m.error ? "text-block" : ""}`}>
                  <Markdown text={m.content} />
                </div>
                <div className="mt-2">
                  <Badges badges={m.badges} />
                </div>
                <Meta m={m.meta} />
                {pending && i === history.length - 1 && (
                  <HitlPanel pending={pending} onResume={onResume} disabled={disabled} />
                )}
              </div>
            )}
          </article>
        ))}
        {live.busy && (
          <article aria-live="polite">
            <p className="stat-label">ControlPlane</p>
            <div className="mt-3 max-w-3xl">
              <StageStrip current={live.stage} visited={live.visited} />
            </div>
            <div className="mt-3">
              <MullTicker text={live.mull} />
            </div>
            {live.started && (
              <div className={`mt-3 ${live.tokens ? "" : "cursor"}`}>
                {live.tokens ? (
                  <div className="cursor">
                    <Markdown text={live.tokens} />
                  </div>
                ) : null}
              </div>
            )}
          </article>
        )}
        <div ref={bottom} />
      </div>

      <div className="rule px-4 lg:px-8 py-4">
        <form
          className="flex gap-2 items-end max-w-3xl"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <textarea
            className="field min-h-12 max-h-40 resize-y"
            rows={1}
            maxLength={2000}
            placeholder={pending ? "Answer the clarification above, or ask something new" : "Ask about refunds, HR policy, Azure, meetings, content safety…"}
            value={draft}
            disabled={disabled}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            aria-label="Your question"
          />
          <button className="btn btn-primary" type="submit" disabled={disabled || !draft.trim()}>
            Ask
          </button>
        </form>
        <p className="text-faint text-xs mt-2">
          Enter sends, Shift+Enter adds a line. Up to {hourlyLimit} questions per hour per account.
        </p>
      </div>
    </div>
  );
}
