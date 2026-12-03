"use client";

import { useState } from "react";
import { formatFee } from "@/lib/feeCurve";
import { useGuard, type ScenarioControls } from "@/state/guard";

export function SimulationPanel({ scenario }: { scenario: ScenarioControls }) {
  const { quotes } = useGuard();
  const [zeroForOne, setZeroForOne] = useState(true);

  return (
    <article className="card">
      <div className="card-head">
        <div>
          <h2>Simulate a trade</h2>
        </div>
        <button className="primary" style={{ width: "auto" }} type="button" onClick={() => scenario.runSimulation(zeroForOne)}>
          Run simulation
        </button>
      </div>
      <label className="field" style={{ maxWidth: 220 }}>
        Trade direction
        <select className="plain" value={zeroForOne ? "0" : "1"} onChange={(event) => setZeroForOne(event.target.value === "0")}>
          <option value="0">Sell token0</option>
          <option value="1">Sell token1</option>
        </select>
      </label>
      <div className="bounds">
        <div><div className="muted small">Sell token0 fee</div><strong>{formatFee(quotes.zeroForOne)}</strong></div>
        <div><div className="muted small">Sell token1 fee</div><strong>{formatFee(quotes.oneForZero)}</strong></div>
      </div>
    </article>
  );
}
