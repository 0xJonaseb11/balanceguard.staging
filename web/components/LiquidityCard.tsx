"use client";

import { formatToken } from "@/lib/inventory";
import type { GuardView } from "@/state/guard";

export function LiquidityCard({ view }: { view: GuardView }) {
  const position = view.position;
  return (
    <article className="card">
      <div className="stat-label"><span className="icon">◆</span>{view.mode === "scenario" ? "Simulated position value" : "Position value"}</div>
      <div className="stat-value">{position ? `${formatToken(position.valueIn1)} ${position.symbol1}` : "Loading"}</div>
      <div className="muted small">
        {position
          ? `${formatToken(position.amount0)} ${position.symbol0} + ${formatToken(position.amount1)} ${position.symbol1}`
          : "Reading the position"}
      </div>
    </article>
  );
}
