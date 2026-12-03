"use client";

import { useState } from "react";
import { balancedGrowth, formatFee, quote } from "@/lib/feeCurve";
import { START_AMOUNT0, START_AMOUNT1, applyTrade, weight0 } from "@/lib/inventory";

const TRADE_POINTS = 20n * 10n ** 15n;

export type ActivityItem = {
  id: string;
  text: string;
  ago: string;
  href?: string;
};

export function useScenario() {
  const [amount0, setAmount0] = useState(START_AMOUNT0);
  const [amount1, setAmount1] = useState(START_AMOUNT1);
  const [paused, setPaused] = useState(false);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const weightWad = weight0(amount0, amount1);

  function runSimulation(zeroForOne: boolean) {
    const next = applyTrade(amount0, amount1, zeroForOne, TRADE_POINTS);
    const nextWeight = weight0(next.amount0, next.amount1);
    const nextFee = paused ? balancedGrowth.baseFee : quote(nextWeight, nextWeight > balancedGrowth.targetWad, balancedGrowth);
    setAmount0(next.amount0);
    setAmount1(next.amount1);
    setActivity((items) => [
      {
        id: crypto.randomUUID(),
        text: `Simulated sale of ${zeroForOne ? "token0" : "token1"} · Higher directional fee ${formatFee(nextFee)}`,
        ago: "",
      },
      ...items,
    ]);
  }

  return { amount0, amount1, weightWad, paused, setPaused, activity, runSimulation };
}
