"use client";

import { verdictKind } from "@/lib/stages";

export function VerdictStamp({ verdict }: { verdict: string | null | undefined }) {
  if (!verdict) return null;
  return <span className={`stamp stamp-${verdictKind(verdict)}`}>{verdict}</span>;
}

export function Badges({ badges }: { badges?: string[] }) {
  if (!badges?.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {badges.map((b, i) => (
        <span key={i} className={`badge badge-${verdictKind(b)}`}>
          {b}
        </span>
      ))}
    </div>
  );
}
