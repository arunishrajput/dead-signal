/**
 * Rolling frame-time statistics for `__DS__.perf()` and the debug overlay. Recording is
 * allocation-free (a fixed Float64Array ring); `snapshot()` allocates and is meant for polling.
 */

export type PerfSnapshot = {
  /** Frames per second over the window (1000 / mean frame time). */
  readonly fps: number;
  /** Mean frame-to-frame time in ms. */
  readonly frameMs: number;
  /** 95th percentile frame time in ms (PRD §6.1 budget: ≤ 18 ms). */
  readonly p95Ms: number;
  readonly maxMs: number;
  /**
   * Draw calls and triangles of the most recent frame's scene pass (shadow maps included; PRD §6.1
   * budgets these), and the full-screen post passes drawn after it (P8.1).
   */
  readonly drawCalls: number;
  readonly triangles: number;
  readonly postDrawCalls: number;
  /** Frames in the window. */
  readonly samples: number;
};

export type FrameStats = {
  record(frameMs: number): void;
  setRenderInfo(drawCalls: number, triangles: number, postDrawCalls?: number): void;
  snapshot(): PerfSnapshot;
  reset(): void;
};

/** Default window: 4 s at 60 fps, enough for a stable p95 without hiding a recent hitch. */
export const FRAME_STATS_WINDOW = 240;

export function createFrameStats(capacity: number = FRAME_STATS_WINDOW): FrameStats {
  const ring = new Float64Array(capacity);
  let next = 0;
  let count = 0;
  let drawCalls = 0;
  let triangles = 0;
  let postDrawCalls = 0;

  return {
    record(frameMs) {
      ring[next] = frameMs;
      next = (next + 1) % capacity;
      if (count < capacity) count++;
    },
    setRenderInfo(calls, tris, post = 0) {
      drawCalls = calls;
      triangles = tris;
      postDrawCalls = post;
    },
    snapshot() {
      if (count === 0) {
        return {
          fps: 0,
          frameMs: 0,
          p95Ms: 0,
          maxMs: 0,
          drawCalls,
          triangles,
          postDrawCalls,
          samples: 0,
        };
      }
      const sorted = Array.from(ring.subarray(0, count)).sort((a, b) => a - b);
      const total = sorted.reduce((sum, ms) => sum + ms, 0);
      const mean = total / count;
      // Nearest-rank percentile.
      const p95 = sorted[Math.min(count - 1, Math.ceil(count * 0.95) - 1)] ?? 0;
      return {
        fps: mean > 0 ? 1000 / mean : 0,
        frameMs: mean,
        p95Ms: p95,
        maxMs: sorted[count - 1] ?? 0,
        drawCalls,
        triangles,
        postDrawCalls,
        samples: count,
      };
    },
    reset() {
      next = 0;
      count = 0;
    },
  };
}
