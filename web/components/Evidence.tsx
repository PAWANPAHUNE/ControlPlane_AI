"use client";

import type { PipelineState } from "@/lib/types";
import { ChunkList } from "./ChunkCard";
import { Badge, Caption, Empty, SectionTitle, Stamp, text } from "./ui";

/** Every chunk the pipeline pulled, plus the laws a harmful query implicated. */
export default function Evidence({ state }: { state: PipelineState }) {
  if (!state || Object.keys(state).length === 0) {
    return <Empty>Ask something in Chat to see every retrieved chunk and the evidence used.</Empty>;
  }
  const kb = text(state.selected_kb);
  const decision = String(state.final_decision ?? "").toUpperCase();
  const verdict = state.final_verdict || decision || "—";
  const rules = state.violated_rules ?? [];
  const respStatus = state.resp_status;
  const harmful = respStatus === "unsafe" || decision === "HARMFUL";
  const tox = state.toxicity ?? {};
  const meta = (state.resp_retrieval_meta ?? {}) as Record<string, unknown>;

  return (
    <div className="space-y-2">
      <h2 className="display text-base font-semibold">
        Evidence for the last query, route <code>{kb}</code>
      </h2>
      <Stamp verdict={verdict} />
      {state.original_query && <Caption>query: “{state.original_query}”</Caption>}

      {harmful ? (
        <div className="region border-block/40 p-3 text-sm mt-3">
          <p className="font-semibold text-block">This query is inappropriate or harmful. A normal answer was withheld.</p>
          <p className="mt-1">It violates:</p>
          <ul className="list-disc ml-5 mt-1">
            {rules.length ? rules.map((r) => <li key={r}>{r}</li>) : <li>(see analysis)</li>}
          </ul>
        </div>
      ) : rules.length || respStatus === "uncertain" ? (
        <div className="region border-hitl/40 p-3 text-sm mt-3">
          Laws / rules implicated: {rules.length ? rules.join(", ") : "under review"}
        </div>
      ) : null}

      {state.resp_report && (
        <details className="region p-3 text-sm mt-3" open={harmful}>
          <summary className="cursor-pointer">Full compliance analysis</summary>
          <pre className="answer mt-2 text-[13px] text-muted font-[family-name:var(--font-body)]">{state.resp_report}</pre>
        </details>
      )}

      {Object.keys(tox).length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-sm mt-3">
          <span>Toxicity ensemble (max {text(state.toxicity_max, "0")}):</span>
          {Object.entries(tox).map(([k, v]) => (
            <Badge key={k} kind={v?.label === "toxic" ? "block" : "info"}>
              {k}: {text(v?.prob, "0")} ({text(v?.label)})
            </Badge>
          ))}
        </div>
      )}

      {harmful && (
        <>
          <SectionTitle>Clauses implicated ({(state.resp_rrf_chunks ?? []).length})</SectionTitle>
          <ChunkList chunks={state.resp_rrf_chunks} />
        </>
      )}

      <SectionTitle>Grounding (RRF, final) ({(state.rrf_chunks ?? []).length})</SectionTitle>
      <Caption>Vector and BM25 each return their top hits, then reciprocal rank fusion picks the context sent to the answer generator.</Caption>
      <ChunkList chunks={state.rrf_chunks} />

      <div className="grid md:grid-cols-2 gap-6">
        <div>
          <SectionTitle>Vector ({(state.vector_chunks ?? []).length})</SectionTitle>
          <ChunkList chunks={state.vector_chunks} />
        </div>
        <div>
          <SectionTitle>BM25 ({(state.bm25_chunks ?? []).length})</SectionTitle>
          <ChunkList chunks={state.bm25_chunks} />
        </div>
      </div>

      <SectionTitle>Responsibility evidence (RRF) ({(state.resp_rrf_chunks ?? []).length})</SectionTitle>
      <Caption>
        Vector, BM25 and the knowledge graph (Neo4j: {String(meta.neo4j ?? false)}, vector backend:{" "}
        {text(meta.vector_backend, "n/a")}) fused with RRF. Runs on the generated answer to find EU AI Act, NIST and
        hate-speech clauses it may touch.
      </Caption>
      <ChunkList chunks={state.resp_rrf_chunks} />
    </div>
  );
}
