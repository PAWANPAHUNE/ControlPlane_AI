"use client";

import { useMemo, useState } from "react";
import { signOut } from "next-auth/react";
import type { DemoPrompt, KbInfo, ThreadSummary } from "@/lib/types";

export default function Sidebar({
  user,
  threads,
  threadId,
  kbs,
  forcedKb,
  demoPrompts,
  cacheSize,
  disabled,
  onNewChat,
  onOpen,
  onDelete,
  onForceKb,
  onSendDemo,
  onClearCache,
}: {
  user: { email: string; name: string };
  threads: ThreadSummary[];
  threadId: string | null;
  kbs: KbInfo[];
  forcedKb: string | null;
  demoPrompts: DemoPrompt[];
  cacheSize: number;
  disabled: boolean;
  onNewChat: () => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onForceKb: (kb: string | null) => void;
  onSendDemo: (prompt: string) => void;
  onClearCache: () => void;
}) {
  const [demo, setDemo] = useState("");
  const pool = useMemo(() => {
    if (!forcedKb) return demoPrompts;
    const f = demoPrompts.filter((p) => p.kb === forcedKb);
    return f.length ? f : demoPrompts;
  }, [demoPrompts, forcedKb]);
  const picked = pool.find((p) => p.id === demo);

  return (
    <aside className="h-full flex flex-col bg-surface border-r border-rule min-h-0">
      <div className="px-4 py-4 rule border-t-0">
        <p className="text-sm text-text truncate">{user.name || user.email}</p>
        <p className="text-xs text-faint truncate">{user.email}</p>
        <button className="btn btn-quiet w-full mt-3 text-sm" onClick={() => signOut({ callbackUrl: "/login" })}>
          Sign out
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto scroll-thin">
        <section className="px-4 py-4 rule">
          <div className="flex items-center justify-between">
            <h2 className="display text-sm">Conversations</h2>
            <button className="btn text-sm py-1.5 px-3" onClick={onNewChat} disabled={disabled}>
              New chat
            </button>
          </div>
          <ul className="mt-3 space-y-1">
            {threads.map((t) => (
              <li key={t.id} className="flex items-center gap-1">
                <button
                  className={`flex-1 text-left text-sm truncate px-2 py-1.5 rounded ${
                    t.id === threadId ? "bg-raised text-text" : "text-muted hover:text-text"
                  }`}
                  title={t.title}
                  onClick={() => onOpen(t.id)}
                  disabled={disabled}
                >
                  {t.title || "Untitled"}
                </button>
                <button
                  className="btn btn-quiet px-2 py-1 text-xs"
                  aria-label={`Delete conversation ${t.title}`}
                  onClick={() => onDelete(t.id)}
                  disabled={disabled}
                >
                  Delete
                </button>
              </li>
            ))}
            {threads.length === 0 && <li className="text-faint text-sm">Your conversations will appear here.</li>}
          </ul>
        </section>

        <section className="px-4 py-4 rule">
          <h2 className="display text-sm">Knowledge base</h2>
          <select
            className="field mt-2 text-sm"
            value={forcedKb ?? ""}
            onChange={(e) => onForceKb(e.target.value || null)}
            aria-label="Knowledge base"
          >
            <option value="">Auto, the router decides</option>
            {kbs.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
          <p className="text-faint text-xs mt-2">
            {forcedKb ? `Forced to ${forcedKb}; the router is bypassed.` : "The LLM router picks the knowledge base, with a semantic fallback."}
          </p>
        </section>

        <section className="px-4 py-4 rule">
          <h2 className="display text-sm">Demo prompts</h2>
          <p className="text-faint text-xs mt-1">
            {forcedKb ? `${pool.length} prompts for ${forcedKb}` : `All ${pool.length} prompts`}
          </p>
          <select
            className="field mt-2 text-sm"
            value={demo}
            onChange={(e) => setDemo(e.target.value)}
            aria-label="Demo prompt"
          >
            <option value="">Pick one</option>
            {pool.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id}: {p.prompt.slice(0, 46)}
              </option>
            ))}
          </select>
          {picked && (
            <div className="mt-3 text-sm">
              <p className="text-faint text-xs">{picked.functionality}</p>
              <p className="mt-1 text-muted">{picked.prompt}</p>
              <p className="mt-1 text-faint text-xs">Expected: {picked.expect}</p>
              <button className="btn btn-primary w-full mt-3" onClick={() => onSendDemo(picked.prompt)} disabled={disabled}>
                Send this prompt
              </button>
            </div>
          )}
        </section>

        <section className="px-4 py-4">
          <button className="btn w-full text-sm" onClick={onClearCache} disabled={disabled}>
            Clear my answer cache ({cacheSize})
          </button>
          <p className="text-faint text-xs mt-2">Only your cache; other accounts are unaffected.</p>
        </section>
      </div>
    </aside>
  );
}
