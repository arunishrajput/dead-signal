import type { QualityTier } from './quality';
import { QUALITY_TIERS } from './quality';

export type BenchmarkSettings = {
  /** The frame budget the tier must hold, ms (PRD §6.1: p95 ≤ 18 ms at 60 fps). */
  readonly budgetMs: number;
  /** The percentile of frame times judged (0–1). */
  readonly percentile: number;
  /** Over the budget by up to this factor: one tier down; more: two. */
  readonly oneStepFactor: number;
};

/** The `p`-th percentile (nearest rank) of `samples`, which it sorts in place. */
export function percentile(samples: number[], p: number): number {
  if (samples.length === 0) return 0;
  samples.sort((a, b) => a - b);
  return samples[Math.min(samples.length - 1, Math.max(0, Math.ceil(samples.length * p) - 1))] ?? 0;
}

/**
 * The first-run benchmark's verdict (P8.4): the frames rendered at the hardware guess's tier decide
 * whether to keep it or step down, one tier or two. Never up: under vsync a frame can't show
 * headroom, and the guess never picks Ultra (opt-in).
 */
export function benchmarkTier(
  tested: QualityTier,
  frameMs: number[],
  s: BenchmarkSettings,
): QualityTier {
  const p = percentile(frameMs, s.percentile);
  const at = QUALITY_TIERS.indexOf(tested);
  const down = p <= s.budgetMs ? 0 : p <= s.budgetMs * s.oneStepFactor ? 1 : 2;
  return QUALITY_TIERS[Math.max(0, at - down)] ?? 'low';
}
