"use client";

export default function MullTicker({ text }: { text: string }) {
  if (!text) return null;
  return (
    <p className="ticker">
      <span className="ticker-dot">●</span> {text}
    </p>
  );
}
