import { quote, type FeeParams } from "./feeCurve";

export type ChartPoint = {
  position: number;
  weightWad: bigint;
  fee?: number;
  label: string;
};

export type HistoryPoint = {
  secondsAgo: number;
  weightWad: bigint;
  fee: number;
};

export const RANGES = [
  { label: "1h", seconds: 3_600, scenarioPoints: 4 },
  { label: "24h", seconds: 86_400, scenarioPoints: 12 },
  { label: "7d", seconds: 604_800, scenarioPoints: 18 },
  { label: "30d", seconds: 2_592_000, scenarioPoints: 24 },
] as const;

export type RangeOption = (typeof RANGES)[number];

const SCENARIO_SHAPE = [
  0.42, 0.45, 0.47, 0.46, 0.48, 0.47, 0.49, 0.5, 0.505, 0.51, 0.515, 0.518, 0.522, 0.519, 0.516, 0.52, 0.524, 0.521,
  0.518, 0.523, 0.527, 0.524, 0.52, 0.521,
];

export function formatAgo(seconds: number): string {
  if (seconds < 60) return "just now";
  if (seconds < 3_600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3_600)}h ago`;
  return `${Math.floor(seconds / 86_400)}d ago`;
}

export function rangeLabels(range: RangeOption): string[] {
  return [4, 3, 2, 1].map((quarter) => formatAgo((range.seconds * quarter) / 4)).concat("Now");
}

function point(position: number, weightWad: bigint, label: string, params: FeeParams): ChartPoint {
  return { position, weightWad, fee: quote(weightWad, weightWad > params.targetWad, params), label };
}

export function scenarioSeries(liveWeightWad: bigint, range: RangeOption, params: FeeParams, paused: boolean): ChartPoint[] {
  const shape = SCENARIO_SHAPE.slice(-range.scenarioPoints);
  const last = shape.length - 1;
  return shape.map((value, index) => {
    const secondsAgo = ((last - index) / last) * range.seconds;
    const weightWad = index === last ? liveWeightWad : BigInt(Math.round(value * 1e6)) * 10n ** 12n;
    const entry = point(index / last, weightWad, index === last ? "Now" : formatAgo(secondsAgo), params);
    return index === last && paused ? { ...entry, fee: params.baseFee } : entry;
  });
}

export function historySeries(
  history: HistoryPoint[],
  liveWeightWad: bigint,
  range: RangeOption,
): ChartPoint[] {
  const ordered = [...history].sort((left, right) => right.secondsAgo - left.secondsAgo);
  const before = ordered.filter((entry) => entry.secondsAgo > range.seconds).at(-1);
  const inside = ordered.filter((entry) => entry.secondsAgo <= range.seconds);
  const steps: ChartPoint[] = before ? [{ position: 0, weightWad: before.weightWad, label: formatAgo(range.seconds) }] : [];
  for (const entry of inside) {
    const position = 1 - entry.secondsAgo / range.seconds;
    const label = formatAgo(entry.secondsAgo);
    const previous = steps.at(-1);
    if (previous && previous.position < position) steps.push({ position, weightWad: previous.weightWad, label });
    steps.push({ position, weightWad: entry.weightWad, fee: entry.fee, label });
  }
  const previous = steps.at(-1);
  if (previous && previous.position < 1) steps.push({ position: 1, weightWad: previous.weightWad, label: "Now" });
  steps.push({ position: 1, weightWad: liveWeightWad, label: "Now" });
  return steps;
}
