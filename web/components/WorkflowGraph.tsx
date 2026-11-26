"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BRANCH, EDGES, STAGE_STEPS, Stage } from "@/lib/stages";
import type { PipelineState } from "@/lib/types";
import { Caption, Empty, Stat, num, text } from "./ui";

/** Fixed layout of the 10 stages: top-to-bottom, branches side by side. */
const W = 520;
const NODE_W = 150;
const NODE_H = 34;
const POS: Record<string, [number, number]> = {
  [Stage.GUARDRAILS]: [W / 2, 30],
  [Stage.CACHE]: [W / 2, 90],
  [Stage.ROUTER]: [W / 2, 150],
  [Stage.RETRIEVAL]: [W / 2, 210],
  [Stage.ANSWER]: [W / 2, 270],
  [Stage.PERFORMANCE]: [W / 2 - 110, 340],
  [Stage.RESPONSIBILITY]: [W / 2 + 110, 340],
  [Stage.AGGREGATE]: [W / 2, 410],
  [Stage.HITL]: [W / 2 + 150, 480],
  [Stage.FINALIZE]: [W / 2, 550],
};
const H = 590;
const LABELS: Record<string, string> = {
  [Stage.CACHE]: "Semantic cache",
  [Stage.ROUTER]: "RAG router",
  [Stage.RETRIEVAL]: "Retrieval + RRF",
  [Stage.ANSWER]: "Answer (streamed)",
  [Stage.AGGREGATE]: "Decision",
  [Stage.HITL]: "Human-in-the-loop",
  [Stage.FINALIZE]: "Final answer",
};

function edgePath(a: string, b: string): { d: string; lx: number; ly: number } {
  const [ax, ay] = POS[a];
  const [bx, by] = POS[b];
  // retry / resume loops go back UP; route them around the right/left side
  if (by < ay) {
    const side = a === Stage.HITL ? W - 30 : 30;
    const d = `M ${ax} ${ay + NODE_H / 2} C ${side} ${ay + 40}, ${side} ${by - 40}, ${bx} ${by - NODE_H / 2}`;
    return { d, lx: side + (side > W / 2 ? -8 : 8), ly: (ay + by) / 2 };
  }
  const d = `M ${ax} ${ay + NODE_H / 2} C ${ax} ${ay + 34}, ${bx} ${by - 34}, ${bx} ${by - NODE_H / 2}`;
  return { d, lx: (ax + bx) / 2 + 10, ly: (ay + by) / 2 };
}

export default function WorkflowGraph({
  state,
  progress,
}: {
  state: PipelineState;
  progress: { stage: string; visited: string[] };
}) {
  const hasState = state && Object.keys(state).length > 0;
  const done = progress.stage === Stage.DONE || Boolean(state?.final_decision);
  const current = done ? "" : progress.stage;
  const visited = new Set<string>([...(progress.visited ?? []), ...((state?.stages_visited as string[]) ?? [])]);
  const idle = progress.stage === Stage.START && !hasState;

  const fillOf = (stage: string) => {
    const isNow = stage === current || (BRANCH.has(stage) && BRANCH.has(current));
    if (isNow) return { fill: "var(--color-accent)", stroke: "var(--color-accent)", color: "#0b0f1d", now: true };
    if (visited.has(stage) || (done && stage === Stage.FINALIZE && visited.has(Stage.DONE)))
      return {
        fill: "color-mix(in oklab, var(--color-accent) 25%, var(--color-surface))",
        stroke: "var(--color-accent)",
        color: "var(--color-text)",
        now: false,
      };
    return { fill: "var(--color-surface)", stroke: "var(--color-rule)", color: "var(--color-faint)", now: false };
  };

  const title = idle
    ? "Idle. Run a query in Chat."
    : done
      ? `Completed: ${String(state.final_decision ?? "").toUpperCase() || "—"}`
      : `Running: ${progress.stage}`;

  const sem = (state?.router_semantic_scores ?? {}) as Record<string, number>;
  const timings = Object.entries((state?.node_timings ?? {}) as Record<string, number>)
    .sort((a, b) => b[1] - a[1])
    .map(([node, ms]) => ({ node, ms }));

  return (
    <div className="space-y-3">
      <h2 className="display text-base font-semibold">{title}</h2>

      <svg viewBox={`0 0 ${W} ${H}`} width="100%" className="max-w-[560px] block" role="img" aria-label="Pipeline graph">
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--color-rule)" />
          </marker>
        </defs>
        {EDGES.map(([a, b, label]) => {
          const dashed = label === "retry ×1" || label === "resume ×1";
          const { d, lx, ly } = edgePath(a, b);
          return (
            <g key={`${a}-${b}`}>
              <path d={d} fill="none" stroke="var(--color-rule)" strokeWidth={1.3} strokeDasharray={dashed ? "4 4" : undefined} markerEnd="url(#arrow)" />
              {label && (
                <text x={lx} y={ly} fontSize={9} fill="var(--color-faint)" fontFamily="var(--font-body)">
                  {label}
                </text>
              )}
            </g>
          );
        })}
        {STAGE_STEPS.map(([label, stage]) => {
          const [x, y] = POS[stage];
          const f = fillOf(stage);
          return (
            <g key={stage}>
              {f.now && <rect x={x - NODE_W / 2 - 4} y={y - NODE_H / 2 - 4} width={NODE_W + 8} height={NODE_H + 8} rx={8} fill="none" stroke="var(--color-accent)" strokeOpacity={0.35} strokeWidth={3} />}
              <rect x={x - NODE_W / 2} y={y - NODE_H / 2} width={NODE_W} height={NODE_H} rx={6} fill={f.fill} stroke={f.stroke} strokeWidth={f.now ? 2 : 1.2} />
              <text x={x} y={y + 4} textAnchor="middle" fontSize={12} fontWeight={f.now ? 700 : 500} fill={f.color} fontFamily="var(--font-display)">
                {LABELS[stage] ?? label}
              </text>
            </g>
          );
        })}
      </svg>
      <Caption>The live view advances while a query runs in Chat; afterwards this shows the exact path the last query took.</Caption>

      {hasState ? (
        <>
          <div className="flex flex-wrap gap-2">
            <Stat label="Route" value={text(state.selected_kb)} />
            <Stat label="Performance" value={text(state.perf_verdict)} />
            <Stat label="Responsibility" value={text(state.resp_status)} />
            <Stat label="Verdict" value={String(state.final_verdict || state.final_decision || "—").toUpperCase()} />
          </div>
          <Caption>
            router: {text(state.router_reason)} (confidence {num(state.router_confidence, 3)})
          </Caption>
          {Object.keys(sem).length > 0 && (
            <Caption>
              query to knowledge-base similarity:{" "}
              {Object.entries(sem)
                .sort((a, b) => b[1] - a[1])
                .map(([k, v]) => `${k} ${num(v, 4)}`)
                .join("   ")}
            </Caption>
          )}
          {Boolean(state.retry_count) && (
            <div className="region border-edit/40 p-3 text-sm">
              Self-reflection ran: the agent rewrote the query to <code>{text(state.perf_suggestion)}</code> and re-ran the pipeline once.
            </div>
          )}
          {timings.length > 0 && (
            <div className="region p-3">
              <div className="stat-label mb-2">Node latency (ms)</div>
              <ResponsiveContainer width="100%" height={Math.max(200, 26 * timings.length + 40)}>
                <BarChart data={timings} layout="vertical" margin={{ left: 24, right: 40, top: 4, bottom: 4 }}>
                  <CartesianGrid horizontal={false} stroke="var(--color-rule)" />
                  <XAxis type="number" tick={{ fill: "var(--color-muted)", fontSize: 11 }} stroke="var(--color-rule)" />
                  <YAxis type="category" dataKey="node" width={120} tick={{ fill: "var(--color-muted)", fontSize: 11 }} stroke="var(--color-rule)" />
                  <Tooltip contentStyle={{ background: "var(--color-raised)", border: "1px solid var(--color-rule)", fontSize: 12 }} />
                  <Bar dataKey="ms" fill="var(--color-accent)" radius={[0, 3, 3, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <Caption>path: {((state.stages_visited as string[]) ?? []).join("  →  ") || "—"}</Caption>
        </>
      ) : (
        idle && <Empty>Ask something in Chat to watch the pipeline run through this graph.</Empty>
      )}
    </div>
  );
}
