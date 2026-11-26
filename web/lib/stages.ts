// Pipeline stages — mirrors controlplane/state.py (Stage) and app/tab_workflow.py.
export const Stage = {
  START: "start",
  GUARDRAILS: "guardrails",
  CACHE: "semantic_cache",
  ROUTER: "rag_router",
  RETRIEVAL: "retrieval",
  ANSWER: "answer_generation",
  PERFORMANCE: "performance",
  RESPONSIBILITY: "responsibility",
  AGGREGATE: "aggregate",
  HALLUCINATION_RETRY: "hallucination_retry",
  HITL: "human_in_the_loop",
  FINALIZE: "finalize",
  DONE: "done",
} as const;
export type StageId = (typeof Stage)[keyof typeof Stage];

/** Ordered steps shown in the signal path (label, stage id). */
export const STAGE_STEPS: ReadonlyArray<readonly [string, StageId]> = [
  ["Guardrails", Stage.GUARDRAILS],
  ["Cache", Stage.CACHE],
  ["Router", Stage.ROUTER],
  ["Retrieval", Stage.RETRIEVAL],
  ["Answer", Stage.ANSWER],
  ["Performance", Stage.PERFORMANCE],
  ["Responsibility", Stage.RESPONSIBILITY],
  ["Decision", Stage.AGGREGATE],
  ["Human", Stage.HITL],
  ["Final", Stage.FINALIZE],
];

/** The two parallel branches light together. */
export const BRANCH: ReadonlySet<string> = new Set([Stage.PERFORMANCE, Stage.RESPONSIBILITY]);

/** Graph node name (LangGraph) → stage id. Mirrors app/runner.py _NODE_TO_STAGE. */
export const NODE_TO_STAGE: Record<string, StageId> = {
  guardrails: Stage.GUARDRAILS,
  semantic_cache: Stage.CACHE,
  rag_router: Stage.ROUTER,
  retrieval: Stage.RETRIEVAL,
  answer_generator: Stage.ANSWER,
  performance: Stage.PERFORMANCE,
  responsibility: Stage.RESPONSIBILITY,
  aggregate: Stage.AGGREGATE,
  hitl_interrupt: Stage.HITL,
  finalize_block: Stage.FINALIZE,
  finalize_cache: Stage.FINALIZE,
  finalize_harmful: Stage.FINALIZE,
  finalize_safe: Stage.FINALIZE,
};

/** Edges of the workflow graph (from, to, label). Mirrors tab_workflow._EDGES. */
export const EDGES: ReadonlyArray<readonly [StageId, StageId, string]> = [
  [Stage.GUARDRAILS, Stage.CACHE, ""],
  [Stage.CACHE, Stage.ROUTER, "miss"],
  [Stage.ROUTER, Stage.RETRIEVAL, ""],
  [Stage.RETRIEVAL, Stage.ANSWER, ""],
  [Stage.ANSWER, Stage.PERFORMANCE, "∥"],
  [Stage.ANSWER, Stage.RESPONSIBILITY, "∥"],
  [Stage.PERFORMANCE, Stage.AGGREGATE, ""],
  [Stage.RESPONSIBILITY, Stage.AGGREGATE, ""],
  [Stage.AGGREGATE, Stage.HITL, "need info"],
  [Stage.AGGREGATE, Stage.RETRIEVAL, "retry ×1"],
  [Stage.AGGREGATE, Stage.FINALIZE, "safe / harmful"],
  [Stage.HITL, Stage.RETRIEVAL, "resume ×1"],
];

export type VerdictKind = "safe" | "block" | "edit" | "hitl" | "cache" | "info";

/** Classify a verdict / badge string the same way the Streamlit UI did. */
export function verdictKind(v: string | null | undefined): VerdictKind {
  const low = (v ?? "").toLowerCase();
  if (!low) return "info";
  if (low.includes("block") || low.includes("harm")) return "block";
  if (low.includes("edit")) return "edit";
  if (low.includes("human") || low.includes("hitl")) return "hitl";
  if (low.includes("cache")) return "cache";
  if (low.includes("safe")) return "safe";
  return "info";
}
