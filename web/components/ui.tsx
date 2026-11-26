"use client";

import { verdictKind, type VerdictKind } from "@/lib/stages";

/** Small shared primitives for the analysis views. */

export function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="region px-3 py-2 min-w-[120px] flex-1">
      <div className="stat-label">{label}</div>
      <div className="stat-value break-words">{value}</div>
    </div>
  );
}

export function StatRow({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map(([l, v]) => (
        <Stat key={l} label={l} value={v} />
      ))}
    </div>
  );
}

export function Stamp({ verdict }: { verdict: string | null | undefined }) {
  if (!verdict) return null;
  const k: VerdictKind = verdictKind(verdict);
  return <span className={`stamp stamp-${k}`}>Verdict: {verdict}</span>;
}

export function Badge({ children, kind = "info" }: { children: React.ReactNode; kind?: VerdictKind }) {
  return <span className={`badge badge-${kind}`}>{children}</span>;
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h3 className="display text-sm font-semibold mt-6 mb-2">{children}</h3>;
}

export function Caption({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-muted leading-relaxed">{children}</p>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="region p-6 text-muted text-sm">{children}</div>;
}

export const num = (v: unknown, d = 2): string =>
  typeof v === "number" && Number.isFinite(v) ? v.toFixed(d) : "—";

export const text = (v: unknown, fallback = "—"): string =>
  v === null || v === undefined || v === "" ? fallback : String(v);
