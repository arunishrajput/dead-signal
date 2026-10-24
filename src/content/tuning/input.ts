import type { InputTuning } from '@engine/input';

/** Device constants for the input layer (ARCHITECTURE §13). Sensitivity scales the look rates. */
export const INPUT_TUNING = {
  // ≈0.11° per pixel: a 1000 px swipe turns about 115°, comfortable on a mouse or trackpad.
  mouseRadPerPx: 0.002,
  // ≈180°/s at full deflection.
  padLookRadPerS: 3.2,
  padLookExponent: 2,
  stickDeadzone: 0.15,
  triggerThreshold: 0.35,
  wheelNotchPx: 100,
} as const satisfies InputTuning;
