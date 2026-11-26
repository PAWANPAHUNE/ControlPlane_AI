// "Mulling" ticker — a stream of short status phrases revealed word by word as
// the pipeline advances. Port of controlplane/app/mulling.py: zero added latency,
// pump() is called on the events the stream already emits and never waits.
import { Stage } from "./stages";

const SCRIPT: Record<string, string[]> = {
  [Stage.START]: ["Spinning up the governance pipeline", "Receiving your query and starting the clock"],
  [Stage.GUARDRAILS]: [
    "Screening the input for prompt-injection and jailbreak patterns",
    "Scanning for PII and masking anything sensitive",
    "Input looks clean, moving on",
  ],
  [Stage.CACHE]: [
    "Embedding the query and checking the semantic cache",
    "Comparing against previously answered questions",
    "No close enough match, running the full pipeline",
  ],
  [Stage.ROUTER]: [
    "Handing the query to the routing agent",
    "Deciding which knowledge base should answer this",
    "Weighing customer-support, HR, Azure, decision-support and content-safety",
    "Route locked in",
  ],
  [Stage.RETRIEVAL]: [
    "Running vector search over the index",
    "Running BM25 keyword search in parallel",
    "Fusing both rankings with reciprocal rank fusion",
    "Selecting the top five grounding chunks",
  ],
  [Stage.ANSWER]: ["Grounding the answer strictly in the retrieved context", "Streaming the response token by token"],
  [Stage.PERFORMANCE]: [
    "Fanning out the performance and responsibility branches together",
    "RAGAS scoring faithfulness, relevancy and coverage",
    "XGBoost estimating hallucination probability from twelve features",
    "Checking for entity drift against the source chunks",
  ],
  [Stage.RESPONSIBILITY]: [
    "Retrieving the EU AI Act, NIST and hate-speech clauses that apply",
    "Detoxify, toxic-bert and s-nlp RoBERTa scoring the query and the draft",
    "Cross-checking the answer against compliance evidence",
  ],
  [Stage.AGGREGATE]: [
    "Both branches are back, joining the results",
    "Applying the safety-biased decision rules",
    "Deciding: deliver, self-reflect and retry, ask a human, or block",
  ],
  [Stage.HALLUCINATION_RETRY]: [
    "Answer was not well grounded, self-reflecting",
    "The agent is rewriting the query for a better retrieval",
    "Running the pipeline once more with the improved query",
  ],
  [Stage.HITL]: ["The context is not enough to answer this safely", "Pausing to ask you for the missing detail"],
  [Stage.FINALIZE]: ["Formatting the final response and verdict", "Writing the trace to LangSmith"],
};

const FILLER = ["still working", "almost there", "tightening the grounding", "keeping every step under the ten-second budget"];

export class MullFeed {
  private queue: string[] = [];
  private shown: string[] = [];
  private seen = new Set<string>();
  private sinceNew = 0;

  constructor(private wordsPerPump = 3) {}

  addStage(stage: string): void {
    if (this.seen.has(stage)) return;
    this.seen.add(stage);
    for (const phrase of SCRIPT[stage] ?? []) {
      this.queue.push(...phrase.split(" "), "·");
    }
    this.sinceNew = 0;
  }

  /** Reveal a few more words and return the text to display. */
  pump(): string {
    this.sinceNew += 1;
    if (this.queue.length === 0 && this.sinceNew % 6 === 0) {
      const f = FILLER[Math.floor(Math.random() * FILLER.length)];
      this.queue.push(...`${f} ·`.split(" "));
    }
    for (let i = 0; i < this.wordsPerPump && this.queue.length; i++) {
      this.shown.push(this.queue.shift() as string);
    }
    if (this.shown.length > 80) this.shown = this.shown.slice(-80);
    return this.shown.join(" ");
  }
}
