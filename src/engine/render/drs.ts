/**
 * Dynamic resolution (P8.4, ARCHITECTURE §9.5): a render-scale multiplier in [minScale, maxScale]
 * that holds the frame budget. Pure and allocation-free per frame; the renderer applies the scale
 * through the Canvas pixel ratio, which reallocates every render target, so changes are rare
 * steps with a cooldown, never a continuous slide.
 *
 * Under vsync a frame time can't show headroom (an easy frame and a hard one both take the
 * refresh interval), so the controller only ever sees misses. It steps down when too many frames
 * in a window miss the budget, and steps up by probing: after `probeAfterS` without misses it
 * tries one step up; if that window misses, it steps back and waits twice as long before the next
 * probe (up to `maxProbeAfterS`), so a GPU at its limit isn't flipped back and forth.
 */
export type DrsSettings = {
  readonly minScale: number;
  readonly maxScale: number;
  readonly step: number;
  /** A frame longer than this misses the budget, ms. */
  readonly budgetMs: number;
  /** Frames are judged in windows this long, s. */
  readonly windowS: number;
  /** Step down when more than this share of a window's frames missed. */
  readonly missShare: number;
  /** After any change, wait this long before judging again (the reallocation hitch passes), s. */
  readonly cooldownS: number;
  /** Windows without misses before the first probe up, s; doubled after each failed probe. */
  readonly probeAfterS: number;
  readonly maxProbeAfterS: number;
};

export type DrsState = {
  readonly scale: number;
  /** True while a probe up is being judged. */
  readonly probing: boolean;
  /** Current wait before probing up, s. */
  readonly probeAfterS: number;
};

export type DrsController = {
  /** Feeds one frame; returns the scale to use (changed only at window ends). */
  update(frameMs: number): number;
  readonly state: DrsState;
  /** Back to full scale with the first probe delay (a tier change, a resize). */
  reset(scale?: number): void;
};

export function createDrsController(s: DrsSettings): DrsController {
  let scale = s.maxScale;
  let probing = false;
  let probeAfterS = s.probeAfterS;
  let windowElapsedS = 0;
  let windowFrames = 0;
  let windowMisses = 0;
  let cooldownS = 0;
  let cleanS = 0;
  const state = {
    get scale() {
      return scale;
    },
    get probing() {
      return probing;
    },
    get probeAfterS() {
      return probeAfterS;
    },
  };
  const clampScale = (x: number): number =>
    Math.min(s.maxScale, Math.max(s.minScale, Math.round(x * 1000) / 1000));
  const change = (next: number): void => {
    scale = clampScale(next);
    cooldownS = s.cooldownS;
    cleanS = 0;
  };

  return {
    state,
    update(frameMs) {
      const dt = frameMs / 1000;
      if (cooldownS > 0) {
        cooldownS -= dt;
        return scale;
      }
      windowElapsedS += dt;
      windowFrames += 1;
      if (frameMs > s.budgetMs) windowMisses += 1;
      if (windowElapsedS < s.windowS) return scale;
      const missed = windowMisses / windowFrames > s.missShare;
      windowElapsedS = 0;
      windowFrames = 0;
      windowMisses = 0;
      if (probing) {
        probing = false;
        if (missed) {
          // The step up didn't hold: back, and wait longer before trying again.
          change(scale - s.step);
          probeAfterS = Math.min(s.maxProbeAfterS, probeAfterS * 2);
        }
        return scale;
      }
      if (missed) {
        if (scale > s.minScale) change(scale - s.step);
        return scale;
      }
      cleanS += s.windowS;
      if (cleanS >= probeAfterS && scale < s.maxScale) {
        change(scale + s.step);
        probing = true;
      }
      return scale;
    },
    reset(next = s.maxScale) {
      scale = clampScale(next);
      probing = false;
      probeAfterS = s.probeAfterS;
      windowElapsedS = 0;
      windowFrames = 0;
      windowMisses = 0;
      cooldownS = 0;
      cleanS = 0;
    },
  };
}
