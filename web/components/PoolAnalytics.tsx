"use client";

import { useState } from "react";
import { Chart } from "@/components/Chart";
import { formatFee } from "@/lib/feeCurve";
import { formatPrice } from "@/lib/inventory";
import { RANGES, rangeLabels, type RangeOption } from "@/lib/series";
import { useGuard } from "@/state/guard";

export function PoolAnalytics() {
  const guard = useGuard();
  const [range, setRange] = useState<RangeOption>(RANGES[1]);
  const pool = guard.pool;
  const points = guard.series(range);
  const feeScale = Math.max(1, guard.params.maxFee, ...points.map((point) => point.fee ?? 0));
  const coverageStart = guard.history && guard.history.nowSeconds - guard.history.coverageStartSeconds < range.seconds
    ? new Date(guard.history.coverageStartSeconds * 1_000).toLocaleString() : undefined;

  return (
    <article className="card">
      <div className="card-head">
        <h2>Pool analytics</h2>
        <div className="ranges">
          {RANGES.map((option) => (
            <button
              key={option.label}
              className={range.label === option.label ? "on" : undefined}
              type="button"
              onClick={() => setRange(option)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
      {pool && pool.sqrtPriceX96 > 0n ? (
        <p className="muted small">
          Pool price {formatPrice(pool.sqrtPriceX96)} {pool.token1?.symbol ?? "token1"} per {pool.token0?.symbol ?? "token0"}
        </p>
      ) : null}
      <div className="legend">
        <span><i className="swatch inv" />{guard.mode === "chain" ? "Estimated past inventory and live balance" : "Inventory balance"}</span>
        <span><i className="swatch fee" />{guard.mode === "chain" ? "Recorded swap fee" : "Simulated fee"}, scaled to {formatFee(feeScale)}</span>
      </div>
      {guard.historyPending ? <p className="muted small">Loading swap history.</p> : null}
      {guard.historyError ? <p className="wallet-error small">Could not refresh swap history. {guard.historyError}</p> : null}
      {coverageStart ? <p className="muted small">History available since {coverageStart}.</p> : null}
      {guard.history && !points.some((point) => point.fee !== undefined) ? <p className="muted small">No swaps in the available part of this range.</p> : null}
      <Chart points={points} labels={rangeLabels(range)} maxFee={feeScale} />
    </article>
  );
}
