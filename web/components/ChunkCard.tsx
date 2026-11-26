"use client";

import type { Chunk } from "@/lib/types";
import { Badge, num, text } from "./ui";

/** One retrieved chunk as a collapsible ruled row (no card chrome). */
export function ChunkCard({ index, chunk }: { index: number; chunk: Chunk }) {
  const title = text(chunk.title || chunk.source, `chunk ${index}`);
  const md = (chunk.metadata ?? {}) as Record<string, unknown>;
  const law = typeof md.law_or_article === "string" && md.law_or_article ? md.law_or_article : null;
  const url = typeof md.source_url === "string" && md.source_url ? md.source_url : null;
  const ranks = chunk.ranks ?? {};
  const types = chunk.retrieval_types ?? [];
  return (
    <details className="rule py-2 group">
      <summary className="cursor-pointer list-none flex items-baseline gap-3 text-sm">
        <span className="text-faint display">[{index}]</span>
        <span className="flex-1 min-w-0 truncate">{title}</span>
        <span className="text-xs text-muted shrink-0">RRF {num(chunk.score, 5)}</span>
      </summary>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {types.length ? types.map((t) => <Badge key={t}>{t}</Badge>) : <Badge>n/a</Badge>}
        {Object.entries(ranks).map(([k, v]) => (
          <Badge key={k}>
            {k} #{v}
          </Badge>
        ))}
      </div>
      {law && (
        <p className="mt-2 text-sm">
          Law / article: <code>{law}</code>
        </p>
      )}
      {url && (
        <p className="mt-1 text-sm">
          <a href={url} target="_blank" rel="noreferrer">
            source
          </a>
        </p>
      )}
      <pre className="answer mt-2 text-[13px] text-muted bg-ink border border-rule rounded p-3 max-h-80 overflow-auto scroll-thin font-[family-name:var(--font-body)]">
        {(chunk.text ?? "").slice(0, 1800)}
      </pre>
    </details>
  );
}

export function ChunkList({ chunks }: { chunks: Chunk[] | undefined }) {
  if (!chunks || chunks.length === 0) return <p className="text-sm text-faint py-2">none</p>;
  return (
    <div>
      {chunks.map((c, i) => (
        <ChunkCard key={`${c.chunk_id}-${i}`} index={i + 1} chunk={c} />
      ))}
    </div>
  );
}
