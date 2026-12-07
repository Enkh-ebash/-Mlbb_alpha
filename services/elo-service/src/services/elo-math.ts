export const BASE_K = 20;

export function expectedScore(ratingA: number, ratingB: number): number {
  return 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
}

export function eloDelta(k: number, actualScore: number, expected: number): number {
  return k * (actualScore - expected);
}

function clampStat(n: unknown): number {
  const v = Number(n);
  if (!Number.isFinite(v) || v < 0) return 0;
  return Math.min(v, 99);
}

/**
 * Simple KDA-based "weighted score" for one player in one match.
 * NOTE: no per-position weights yet (needs hero -> position data from hero-service).
 * Inputs are sanitised so a bad value can never produce NaN / Infinity.
 */
export function weightedScore(kills: number, deaths: number, assists: number): number {
  return (clampStat(kills) + clampStat(assists)) / Math.max(1, clampStat(deaths));
}

const MULTIPLIER_MIN = 0.6;
const MULTIPLIER_MAX = 1.4;
const MVP_BONUS = 0.1;

/** Performance multiplier in [0.6, 1.4]; > 1 means "played better than the average player". */
export function performanceMultiplier(
  playerWeightedScore: number,
  baselineAvg: number,
  isMvp: boolean
): number {
  const normalized = baselineAvg > 0 ? playerWeightedScore / baselineAvg : 1;
  let multiplier = 1 + 0.4 * (normalized - 1);
  if (isMvp) multiplier += MVP_BONUS;
  return Math.min(MULTIPLIER_MAX, Math.max(MULTIPLIER_MIN, multiplier));
}

/**
 * Applies the performance multiplier to a base Elo delta.
 * Winners: good performance => bigger gain.
 * Losers:  good performance => SMALLER loss (the multiplier is inverted), bad performance => bigger loss.
 * (Previously the same multiplier was applied to losses, which punished good play.)
 */
export function applyMultiplier(baseDelta: number, multiplier: number, won: boolean): number {
  const m = won ? multiplier : 2 - multiplier;
  return Math.round(baseDelta * m);
}

/** Running (cumulative) mean of the weighted score across all samples. */
export function updateBaseline(
  currentAvg: number,
  currentSampleSize: number,
  newValue: number
): { avg: number; sampleSize: number } {
  const sampleSize = currentSampleSize + 1;
  const avg = currentAvg + (newValue - currentAvg) / sampleSize;
  return { avg, sampleSize };
}
