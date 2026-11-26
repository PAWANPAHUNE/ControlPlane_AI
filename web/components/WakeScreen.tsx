"use client";

import { useEffect, useState } from "react";
import { health } from "@/lib/api";
import type { Health } from "@/lib/types";
import StageStrip from "./StageStrip";
import { Stage } from "@/lib/stages";

/**
 * Shown until the pipeline server answers /api/health with warm-up finished.
 * The free Space sleeps after idle hours and takes 1–3 minutes to wake; models
 * then load for ~1 minute. Polls every 3 s and never shows a blank error.
 */
export default function WakeScreen({ onReady }: { onReady: () => void }) {
  const [h, setH] = useState<Health | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      const r = await health();
      if (!alive) return;
      setH(r);
      setTries((t) => t + 1);
      if (r?.ok && r.warm.done) {
        onReady();
        return;
      }
      timer = setTimeout(tick, 3000);
    };
    tick();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [onReady]);

  const warm = h?.warm;
  const pct = warm?.steps_total ? Math.round((warm.steps_done / warm.steps_total) * 100) : 0;
  const unreachable = tries > 0 && !h;

  return (
    <main className="min-h-screen flex items-center justify-center px-4">
      <div className="w-full max-w-xl">
        <p className="display text-sm text-muted">ControlPlane.ai</p>
        <h1 className="display text-2xl mt-2">
          {unreachable ? "Waking the engine" : "Loading the models"}
        </h1>
        <p className="text-muted mt-2 max-w-prose">
          {unreachable
            ? "The pipeline server went to sleep while nobody was using it. It is starting now, which can take a minute or two. This page refreshes itself."
            : "The embedders, indexes and classifiers are loading into memory. This happens once per server start and takes about a minute."}
        </p>
        <div className="mt-8">
          <StageStrip current={Stage.START} visited={[]} sweep />
        </div>
        <div className="mt-8 h-1 bg-rule rounded overflow-hidden" role="progressbar" aria-valuenow={pct}>
          <div className="h-full bg-accent transition-[width] duration-500" style={{ width: `${Math.max(4, pct)}%` }} />
        </div>
        <p className="text-sm text-muted mt-3">
          {warm ? `${warm.step} (${warm.steps_done}/${warm.steps_total || 8})` : `Checking the server… attempt ${tries || 1}`}
        </p>
        {warm?.errors?.length ? (
          <p className="text-sm text-hitl mt-2">Some models failed to load: {warm.errors.join("; ")}</p>
        ) : null}
      </div>
    </main>
  );
}
