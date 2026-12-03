"use client";

import { useGuard } from "@/state/guard";

export function ActivityList({ limit }: { limit?: number }) {
  const guard = useGuard();
  const items = limit ? guard.activity.slice(0, limit) : guard.activity;
  if (items.length === 0) {
    if (guard.mode === "scenario") return <p className="muted small">Simulated trades appear here.</p>;
    if (guard.historyError) return <p className="wallet-error small">Could not load swaps. {guard.historyError}</p>;
    return <p className="muted small">{guard.history ? "No swaps in the available history." : "Loading swaps."}</p>;
  }
  return (
    <ul className="activity">
      {items.map((item) => (
        <li key={item.id}>
          <span>
            <span className="dot" />
            {item.href ? (
              <a className="link" href={item.href} target="_blank" rel="noreferrer">{item.text}</a>
            ) : (
              item.text
            )}
          </span>
          {item.ago ? <span className="muted">{item.ago}</span> : null}
        </li>
      ))}
    </ul>
  );
}
