"use client";

const VERDICT_TEXT: Record<string, string> = {
  safe: "text-safe", block: "text-block", edit: "text-edit", hitl: "text-hitl", cache: "text-cache", info: "text-muted",
};

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { verdictKind } from "@/lib/stages";
import type { LlmCall, PipelineState } from "@/lib/types";
import { ChunkList } from "./ChunkCard";
import { Caption, Empty, SectionTitle, StatRow, num, text } from "./ui";

const ED_WARN = 0.2;
const ED_FAIL = 0.4;

const tooltipStyle = { background: "var(--color-raised)", border: "1px solid var(--color-rule)", fontSize: 12 };
const tick = { fill: "var(--color-muted)", fontSize: 11 };

/** Hand-drawn gauge: a 240° arc with three bands and a needle. */
function Gauge({ value, title, bands }: { value: number; title: string; bands: [number, string][] }) {
  const v = Math.max(0, Math.min(100, value));
  const r = 60;
  const cx = 80;
  const cy = 78;
  const start = -210; // degrees
  const sweep = 240;
  const toXY = (deg: number) => {
    const rad = (deg * Math.PI) / 180;
    return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)] as const;
  };
  const arc = (from: number, to: number) => {
    const a0 = start + (from / 100) * sweep;
    const a1 = start + (to / 100) * sweep;
    const [x0, y0] = toXY(a0);
    const [x1, y1] = toXY(a1);
    const large = a1 - a0 > 180 ? 1 : 0;
    return `M ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1}`;
  };
  let prev = 0;
  const needle = toXY(start + (v / 100) * sweep);
  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 160 110" width="100%" className="max-w-[220px]" role="img" aria-label={title}>
        {bands.map(([upto, color]) => {
          const p = <path key={upto} d={arc(prev, upto)} fill="none" stroke={color} strokeWidth={10} strokeOpacity={0.35} />;
          prev = upto;
          return p;
        })}
        <line x1={cx} y1={cy} x2={needle[0]} y2={needle[1]} stroke="var(--color-text)" strokeWidth={2} />
        <circle cx={cx} cy={cy} r={3} fill="var(--color-text)" />
        <text x={cx} y={cy + 24} textAnchor="middle" fontSize={16} fontWeight={700} fill="var(--color-text)" fontFamily="var(--font-display)">
          {v.toFixed(0)}%
        </text>
      </svg>
      <Caption>{title}</Caption>
    </div>
  );
}

function EntityDrift({ state }: { state: PipelineState }) {
  const edAll = state.entity_drift ?? {};
  const ed = edAll.entity_drift_results ?? {};
  if (!ed || Object.keys(ed).length === 0) {
    return <Caption>Entity drift: no data (cache hit, guardrail block or no answer).</Caption>;
  }
  const lower = (xs?: string[]) => new Set((xs ?? []).map((e) => e.toLowerCase()));
  const ctx = lower(ed.context_entities);
  const resp = lower(ed.response_entities);
  const added = ed.hallucinated_entities ?? [];
  const matched = [...resp].filter((e) => ctx.has(e)).sort();
  const removed = [...ctx].filter((e) => !resp.has(e)).sort();
  const drift = Number(ed.drift_score ?? 0);
  const overlap = Number(ed.entity_overlap_ratio ?? 0);
  const rel = (ed.relation_drift_pairs ?? []) as unknown[];
  const relScore = Number(ed.relation_drift_score ?? 0);
  const verdict = String(edAll.entity_drift_verdict ?? "—");
  const counts = [
    { name: "matched (grounded)", count: matched.length, color: "var(--color-safe)" },
    { name: "added (not in source)", count: added.length, color: "var(--color-block)" },
    { name: "removed (unused source)", count: removed.length, color: "var(--color-muted)" },
  ];
  return (
    <div className="space-y-3">
      <SectionTitle>Entity drift (spaCy NER, no LLM)</SectionTitle>
      <StatRow
        items={[
          ["Drift score", num(drift)],
          ["Overlap ratio", num(overlap)],
          ["Verdict", verdict.toUpperCase()],
          ["Warn / fail at", `${ED_WARN.toFixed(2)} / ${ED_FAIL.toFixed(2)}`],
          ["Matched / added / removed", `${matched.length} / ${added.length} / ${removed.length}`],
          ["Relation drift", `${rel.length} pair(s) (${num(relScore)})`],
          ["Latency", `${num(edAll.entity_drift_latency_ms, 0)} ms`],
        ]}
      />
      <div className="grid sm:grid-cols-2 gap-3 items-start">
        <Gauge
          value={drift * 100}
          title={`drift score (verdict: ${verdict})`}
          bands={[
            [ED_WARN * 100, "var(--color-safe)"],
            [ED_FAIL * 100, "var(--color-hitl)"],
            [100, "var(--color-block)"],
          ]}
        />
        <ResponsiveContainer width="100%" height={160}>
          <BarChart data={counts} layout="vertical" margin={{ left: 8, right: 30, top: 4, bottom: 4 }}>
            <XAxis type="number" allowDecimals={false} tick={tick} stroke="var(--color-rule)" />
            <YAxis type="category" dataKey="name" width={150} tick={tick} stroke="var(--color-rule)" />
            <Tooltip contentStyle={tooltipStyle} />
            <Bar dataKey="count" radius={[0, 3, 3, 0]}>
              {counts.map((c) => (
                <Cell key={c.name} fill={c.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      {added.length > 0 && (
        <Caption>Added (not in source): {added.join(", ")}</Caption>
      )}
      {rel.length > 0 && <Caption>Relation drift pairs: {JSON.stringify(rel)}</Caption>}
      {edAll.entity_drift_reasoning && <Caption>{edAll.entity_drift_reasoning}</Caption>}
    </div>
  );
}

const CTX_TABS: [string, keyof PipelineState][] = [
  ["RAG vector", "vector_chunks"],
  ["RAG BM25", "bm25_chunks"],
  ["RAG RRF (final)", "rrf_chunks"],
  ["Responsibility RRF", "resp_rrf_chunks"],
];

export default function Dashboard({ state }: { state: PipelineState }) {
  const [ctxTab, setCtxTab] = useState(2);
  if (!state || Object.keys(state).length === 0) {
    return <Empty>Ask something in Chat to populate the dashboard.</Empty>;
  }

  const latency = (Number(state.total_latency_ms ?? 0) || 0) / 1000;
  const verdict = state.final_verdict || String(state.final_decision ?? "—").toUpperCase();
  const vk = verdictKind(verdict);
  const sem = (state.router_semantic_scores ?? {}) as Record<string, number>;
  const timings = Object.entries((state.node_timings ?? {}) as Record<string, number>)
    .sort((a, b) => a[1] - b[1])
    .map(([node, ms]) => ({ node, ms }));
  const calls: LlmCall[] = (state.llm_calls ?? []).map((c) => ({
    ...c,
    cost_usd: ["groq", "mock"].includes(String(c.provider ?? "").toLowerCase()) ? 0 : Number(c.cost_usd ?? 0),
  }));
  const gemCost = calls
    .filter((c) => ["gemini", "vertex_ai", "other"].includes(String(c.provider ?? "").toLowerCase()))
    .reduce((s, c) => s + Number(c.cost_usd ?? 0), 0);
  const groqCalls = calls.filter((c) => String(c.provider ?? "").toLowerCase() === "groq").length;
  const rag = (state.ragas_scores ?? {}) as Record<string, number>;
  const radar = Object.entries(rag).map(([k, v]) => ({ metric: k, value: Number(v) }));
  const prob = state.xgboost_prob;
  const tox = Object.entries(state.toxicity ?? {}).map(([model, v]) => ({
    model,
    prob: Number(v?.prob ?? 0),
    label: text(v?.label),
  }));

  return (
    <div className="space-y-4">
      <div className={`display text-lg font-semibold ${VERDICT_TEXT[vk] ?? "text-muted"}`}>Verdict: {String(verdict).toUpperCase()}</div>
      <StatRow
        items={[
          ["Total latency", `${latency.toFixed(2)} s`],
          ["Decision", String(state.final_decision ?? "—").toUpperCase()],
          ["Route", `${text(state.selected_kb)} (${text(state.router_reason)})`],
          ["Model", text(state.model_used)],
          ["Cost (USD)", `$${num(state.cost_usd ?? 0, 5)} (Groq = $0)`],
          ["Retries / HITL", `${state.retry_count ?? 0} / ${state.hitl_count ?? 0}`],
        ]}
      />
      {Object.keys(sem).length > 0 && (
        <Caption>
          router semantic scores (query to each knowledge base):{" "}
          {Object.entries(sem)
            .sort((a, b) => b[1] - a[1])
            .map(([k, v]) => `${k} ${num(v, 4)}`)
            .join("   ")}
        </Caption>
      )}
      {(state.final_decision === "harmful" || state.resp_status === "unsafe") && (
        <div className="region border-block/40 p-3 text-sm">
          Harmful or toxic: the answer was withheld. Laws implicated:{" "}
          {(state.violated_rules?.length ? state.violated_rules : ["see compliance report"]).slice(0, 5).join(", ")}
        </div>
      )}
      {state.original_answer && (
        <details className="region p-3 text-sm" open>
          <summary className="cursor-pointer">Self-reflection (EDIT): original draft to revised answer</summary>
          <p className="mt-2">Reason for the edit: {text(state.edit_reason)}</p>
          <p className="mt-1">
            Rewritten retrieval query: <code>{text(state.perf_suggestion)}</code>
          </p>
          <p className="mt-2 text-muted">Original draft:</p>
          <blockquote className="answer border-l-2 border-rule pl-3 text-muted">{state.original_answer.slice(0, 800)}</blockquote>
          <p className="mt-2 text-muted">Revised answer:</p>
          <blockquote className="answer border-l-2 border-rule pl-3">{(state.answer as string | undefined)?.slice(0, 800) ?? ""}</blockquote>
        </details>
      )}

      <SectionTitle>Node latency (ms)</SectionTitle>
      {timings.length ? (
        <div className="region p-3">
          <ResponsiveContainer width="100%" height={Math.max(240, 26 * timings.length + 60)}>
            <BarChart data={timings} layout="vertical" margin={{ left: 24, right: 48, top: 4, bottom: 4 }}>
              <CartesianGrid horizontal={false} stroke="var(--color-rule)" />
              <XAxis type="number" tick={tick} stroke="var(--color-rule)" />
              <YAxis type="category" dataKey="node" width={130} tick={tick} stroke="var(--color-rule)" />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="ms" fill="var(--color-accent)" radius={[0, 3, 3, 0]} label={{ position: "right", fill: "var(--color-muted)", fontSize: 11 }} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <Caption>no node timings recorded</Caption>
      )}

      <SectionTitle>Model calls (latency and tokens, Groq cost forced to $0)</SectionTitle>
      {calls.length ? (
        <div className="region overflow-x-auto scroll-thin">
          <table className="w-full text-sm">
            <thead className="text-faint text-left">
              <tr>
                {["node", "category", "model", "tier", "prompt tokens", "completion tokens", "latency ms", "cost usd"].map((h) => (
                  <th key={h} className="px-3 py-2 font-medium whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {calls.map((c, i) => (
                <tr key={i} className="rule">
                  <td className="px-3 py-1.5">{text(c.node)}</td>
                  <td className="px-3 py-1.5">{text(c.category)}</td>
                  <td className="px-3 py-1.5">{text(c.model)}</td>
                  <td className="px-3 py-1.5">{text(c.tier, "0")}</td>
                  <td className="px-3 py-1.5">{text(c.prompt_tokens, "0")}</td>
                  <td className="px-3 py-1.5">{text(c.completion_tokens, "0")}</td>
                  <td className="px-3 py-1.5">{num(c.latency_ms, 1)}</td>
                  <td className="px-3 py-1.5">{num(c.cost_usd, 6)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Caption>
            <span className="block px-3 py-2">
              Cost: Gemini ${gemCost.toFixed(5)}, Groq {groqCalls} call(s) at $0.00000
            </span>
          </Caption>
        </div>
      ) : (
        <Caption>no LLM calls this query (cache hit or guardrail block)</Caption>
      )}

      <div className="rule" />

      <div className="grid lg:grid-cols-2 gap-8">
        <div>
          <h3 className="display text-base font-semibold">Performance</h3>
          {radar.length > 0 && (
            <div className="region p-2 mt-2">
              <div className="stat-label px-2 pt-1">RAGAS</div>
              <ResponsiveContainer width="100%" height={260}>
                <RadarChart data={radar} outerRadius="70%">
                  <PolarGrid stroke="var(--color-rule)" />
                  <PolarAngleAxis dataKey="metric" tick={tick} />
                  <PolarRadiusAxis domain={[0, 1]} tick={tick} axisLine={false} />
                  <Radar dataKey="value" stroke="var(--color-accent)" fill="var(--color-accent)" fillOpacity={0.25} />
                  <Tooltip contentStyle={tooltipStyle} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          )}
          {typeof prob === "number" && (
            <div className="region p-3 mt-3">
              <Gauge
                value={prob * 100}
                title={`XGBoost hallucination (${text(state.xgboost_risk)})`}
                bands={[
                  [20, "var(--color-safe)"],
                  [60, "var(--color-hitl)"],
                  [100, "var(--color-block)"],
                ]}
              />
            </div>
          )}
          <Caption>
            verdict <code>{text(state.perf_verdict)}</code>, votes {JSON.stringify(state.detector_votes ?? {})}
          </Caption>
          {state.perf_reasoning && <Caption>{state.perf_reasoning}</Caption>}
          <div className="rule my-3" />
          <EntityDrift state={state} />
        </div>

        <div>
          <h3 className="display text-base font-semibold">Responsibility</h3>
          {tox.length > 0 && (
            <div className="region p-2 mt-2">
              <div className="stat-label px-2 pt-1">Toxicity ensemble (max {text(state.toxicity_max, "0")})</div>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={tox} margin={{ left: 0, right: 12, top: 12, bottom: 4 }}>
                  <CartesianGrid vertical={false} stroke="var(--color-rule)" />
                  <XAxis dataKey="model" tick={tick} stroke="var(--color-rule)" />
                  <YAxis domain={[0, 1]} tick={tick} stroke="var(--color-rule)" />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="prob" radius={[3, 3, 0, 0]}>
                    {tox.map((t) => (
                      <Cell key={t.model} fill={t.label === "toxic" ? "var(--color-block)" : "var(--color-safe)"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <Caption>
            status <code>{text(state.resp_status)}</code>
          </Caption>
          {state.resp_reasoning && <Caption>{state.resp_reasoning}</Caption>}
          {Boolean(state.violated_rules?.length) && (
            <div className="region border-block/40 p-3 text-sm mt-2">Rules implicated: {state.violated_rules!.slice(0, 6).join(", ")}</div>
          )}
          {state.resp_report && (
            <details className="region p-3 text-sm mt-2">
              <summary className="cursor-pointer">Compliance report</summary>
              <pre className="answer mt-2 text-[13px] text-muted font-[family-name:var(--font-body)]">{state.resp_report}</pre>
            </details>
          )}
        </div>
      </div>

      <div className="rule" />

      <h3 className="display text-base font-semibold">Retrieved context</h3>
      <div className="flex flex-wrap gap-1" role="tablist">
        {CTX_TABS.map(([label], i) => (
          <button
            key={label}
            role="tab"
            aria-selected={ctxTab === i}
            className={`btn ${ctxTab === i ? "" : "btn-quiet"} !py-1.5 !px-3 text-sm`}
            onClick={() => setCtxTab(i)}
          >
            {label}
          </button>
        ))}
      </div>
      <ChunkList chunks={(state[CTX_TABS[ctxTab][1]] as PipelineState["rrf_chunks"]) ?? []} />

      <StatRow
        items={[
          ["Hallucination retries (max 1)", String(state.retry_count ?? 0)],
          ["HITL rounds (max 1)", String(state.hitl_count ?? 0)],
          ["Model tier", text(state.model_tier)],
          ["Guardrail flags", String((state.guardrail_flags ?? []).length)],
        ]}
      />
      {state.perf_suggestion && <Caption>retry query: {state.perf_suggestion}</Caption>}
    </div>
  );
}
