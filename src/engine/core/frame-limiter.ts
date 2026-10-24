/**
 * Debug frame limiter: runs the game loop at a lower rate than the display (`__DS__.frameLimit`),
 * to prove the fixed step and interpolation hold up at 30 FPS or below. Skipped display frames
 * draw nothing, so the canvas keeps the last frame, as a slow machine would.
 */
export type FrameLimiter = {
  /** Target rate, or null for unlimited (every display frame). */
  fps: number | null;
  /** Feed every display frame's delta. Returns the delta to simulate, or null to skip this frame. */
  tick(dtS: number): number | null;
};

/** Half a 240 Hz frame: absorbs display-timer jitter so a 30 FPS limit on 60 Hz stays steady. */
const JITTER_S = 1 / 480;

export function createFrameLimiter(): FrameLimiter {
  let phaseS = 0;
  let sinceS = 0;
  return {
    fps: null,
    tick(dtS) {
      if (this.fps === null || !(this.fps > 0)) {
        phaseS = 0;
        sinceS = 0;
        return dtS;
      }
      const periodS = 1 / this.fps;
      phaseS += dtS;
      sinceS += dtS;
      if (phaseS + JITTER_S < periodS) return null;
      // Keep the remainder so the long-run rate matches the target exactly, but drop a whole
      // period's backlog: after a stall the limiter shouldn't run back-to-back frames to catch up.
      phaseS -= periodS;
      if (phaseS >= periodS) phaseS = 0;
      const out = sinceS;
      sinceS = 0;
      return out;
    },
  };
}
