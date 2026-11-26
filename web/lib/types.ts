// Shapes shared between the backend's JSON and the UI.

export interface Chunk {
  chunk_id: string;
  text: string;
  source?: string;
  title?: string;
  score?: number;
  metadata?: Record<string, unknown>;
  retrieval_types?: string[];
  ranks?: Record<string, number>;
}

export interface LlmCall {
  node?: string;
  category?: string;
  model?: string;
  provider?: string;
  tier?: number;
  prompt_tokens?: number;
  completion_tokens?: number;
  latency_ms?: number;
  cost_usd?: number;
  mocked?: boolean;
}

export interface EntityDriftResults {
  context_entities?: string[];
  response_entities?: string[];
  hallucinated_entities?: string[];
  hallucinated_entities_raw?: string[];
  drift_score?: number;
  entity_overlap_ratio?: number;
  relation_drift_pairs?: unknown[];
  relation_drift_score?: number;
}

export interface EntityDrift {
  entity_drift_results?: EntityDriftResults;
  entity_drift_verdict?: string;
  entity_drift_reasoning?: string;
  entity_drift_latency_ms?: number;
}

export interface ToxicityScore {
  prob?: number;
  label?: string;
}

/** The pipeline state the backend returns in the `final` event / thread load. */
export interface PipelineState {
  final_answer?: string;
  final_verdict?: string | null;
  final_decision?: string | null;
  final_verdict_badges?: string[];
  selected_kb?: string | null;
  router_reason?: string | null;
  router_confidence?: number | null;
  router_semantic_scores?: Record<string, number>;
  model_used?: string | null;
  model_category?: string | null;
  model_tier?: number | null;
  cost_usd?: number;
  retry_count?: number;
  hitl_count?: number;
  node_timings?: Record<string, number>;
  llm_calls?: LlmCall[];
  ragas_scores?: Record<string, number>;
  ragas_verdict?: string | null;
  ragas_unsupported?: string[];
  xgboost_prob?: number | null;
  xgboost_risk?: string | null;
  xgboost_features?: Record<string, number>;
  entity_drift?: EntityDrift;
  perf_verdict?: string | null;
  perf_reasoning?: string | null;
  perf_suggestion?: string | null;
  perf_score?: number | null;
  detector_votes?: Record<string, string>;
  toxicity?: Record<string, ToxicityScore>;
  toxicity_max?: number | null;
  resp_status?: string | null;
  resp_reasoning?: string | null;
  violated_rules?: string[];
  resp_report?: string | null;
  vector_chunks?: Chunk[];
  bm25_chunks?: Chunk[];
  rrf_chunks?: Chunk[];
  resp_rrf_chunks?: Chunk[];
  resp_vector_chunks?: Chunk[];
  resp_bm25_chunks?: Chunk[];
  resp_graph_chunks?: Chunk[];
  stages_visited?: string[];
  total_latency_ms?: number | null;
  original_query?: string;
  guarded_query?: string;
  updated_query?: string;
  original_answer?: string | null;
  edit_reason?: string | null;
  guardrail_flags?: string[];
  block_category?: string | null;
  block_reason?: string | null;
  cache_hit?: boolean;
  cache_similarity?: number | null;
  langsmith_run_id?: string | null;
  [key: string]: unknown;
}

export interface HistoryMeta {
  decision?: string | null;
  route?: string | null;
  model?: string | null;
  latency_s?: number | null;
  graph_ms?: number | null;
}

export interface HistoryEntry {
  role: "user" | "assistant";
  content: string;
  verdict?: string | null;
  badges?: string[];
  meta?: HistoryMeta;
  error?: boolean;
}

export interface ThreadSummary {
  id: string;
  title: string;
  updated_at: number;
}

export interface InterruptPayload {
  question: string;
  original_query?: string;
  selected_kb?: string;
  draft_answer?: string;
  perf_reasoning?: string;
  perf_verdict?: string;
  resp_status?: string;
  ragas_scores?: Record<string, number>;
  graph_thread: string;
}

export interface KbInfo {
  id: string;
  label: string;
  description: string;
}

export interface DemoPrompt {
  id: string;
  kb: string;
  functionality: string;
  prompt: string;
  expect: string;
}

export interface Meta {
  kbs: KbInfo[];
  demo_prompts: DemoPrompt[];
  hourly_limit: number;
}

export interface WarmStatus {
  started: boolean;
  done: boolean;
  step: string;
  steps_done: number;
  steps_total: number;
  errors: string[];
  elapsed_s?: number | null;
}

export interface Health {
  ok: boolean;
  warm: WarmStatus;
  llm: boolean;
  db: string;
}

/** Server-sent events emitted by POST /api/query and POST /api/resume. */
export type SseEvent =
  | { event: "meta"; data: { thread_id: string } }
  | { event: "node"; data: { node: string } }
  | { event: "answer_start"; data: Record<string, never> }
  | { event: "token"; data: { token: string } }
  | { event: "reset"; data: Record<string, never> }
  | { event: "answer_done"; data: { answer: string } }
  | { event: "interrupt"; data: InterruptPayload }
  | { event: "final"; data: { state: PipelineState } }
  | { event: "error"; data: { code: string; message: string } }
  | { event: "done"; data: Record<string, never> };

export type SseEventName = SseEvent["event"];
