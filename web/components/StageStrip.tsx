"use client";

import { BRANCH, STAGE_STEPS, Stage } from "@/lib/stages";

/** The signal path: one node per pipeline stage, lit by real events. */
export default function StageStrip({
  current,
  visited,
  sweep = false,
}: {
  current: string;
  visited: Iterable<string>;
  sweep?: boolean;
}) {
  const done = new Set(visited);
  const finished = current === Stage.DONE;
  return (
    <div className={`signal ${sweep ? "sweep" : ""}`} aria-label="pipeline stages">
      {STAGE_STEPS.map(([label, id]) => {
        const now = !finished && (id === current || (BRANCH.has(id) && BRANCH.has(current)));
        const isDone = finished || done.has(id);
        return (
          <div key={id} className={`signal-step ${now ? "is-now" : isDone ? "is-done" : ""}`}>
            {label}
          </div>
        );
      })}
    </div>
  );
}
