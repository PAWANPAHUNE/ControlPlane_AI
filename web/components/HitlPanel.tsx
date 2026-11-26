"use client";

import { useState } from "react";
import type { InterruptPayload } from "@/lib/types";

export default function HitlPanel({
  pending,
  onResume,
  disabled,
}: {
  pending: InterruptPayload;
  onResume: (reply: string) => void;
  disabled: boolean;
}) {
  const [reply, setReply] = useState("");
  return (
    <div className="region border-hitl/40 p-4 mt-3 max-w-[72ch]">
      <p className="text-hitl text-sm font-medium">The pipeline paused. It needs one detail from you to answer this.</p>
      <div className="grid grid-cols-2 gap-3 mt-3">
        <div>
          <p className="stat-label">Routed to</p>
          <p className="stat-value">{pending.selected_kb || "—"}</p>
        </div>
        <div>
          <p className="stat-label">Performance</p>
          <p className="stat-value">{pending.perf_verdict || "—"}</p>
        </div>
      </div>
      {(pending.draft_answer || pending.perf_reasoning || pending.resp_status) && (
        <details className="mt-3 text-sm text-muted">
          <summary className="cursor-pointer">What the pipeline had so far</summary>
          {pending.draft_answer && <p className="mt-2">Draft: {pending.draft_answer}</p>}
          <p className="mt-1">{pending.perf_reasoning || pending.resp_status}</p>
        </details>
      )}
      <form
        className="mt-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (reply.trim()) onResume(reply.trim());
        }}
      >
        <label className="block text-sm text-muted mb-1" htmlFor="hitl">
          Your clarification
        </label>
        <textarea
          id="hitl"
          className="field min-h-20"
          placeholder="e.g. casual leave, how many days per year"
          value={reply}
          maxLength={2000}
          onChange={(e) => setReply(e.target.value)}
          disabled={disabled}
        />
        <div className="flex items-center gap-3 mt-2">
          <button className="btn btn-primary" type="submit" disabled={disabled || !reply.trim()}>
            Submit and re-run
          </button>
          <p className="text-faint text-xs">
            Your text is merged into the question and the whole pipeline runs again from the start.
          </p>
        </div>
      </form>
    </div>
  );
}
