/** The parts of the Gamepad API the input layer reads (so tests can fake a pad). */
export type GamepadLike = {
  readonly connected: boolean;
  readonly mapping: string;
  readonly axes: readonly number[];
  readonly buttons: readonly { readonly pressed: boolean; readonly value: number }[];
};

export type Vec2Out = { x: number; y: number };

/** The pad to read: the first connected one with the standard mapping, else any connected one. */
export function pickGamepad(pads: readonly (GamepadLike | null)[]): GamepadLike | null {
  let fallback: GamepadLike | null = null;
  for (const pad of pads) {
    if (!pad?.connected) continue;
    if (pad.mapping === 'standard') return pad;
    fallback ??= pad;
  }
  return fallback;
}

/**
 * A radial stick deadzone, rescaled so the output rises from 0 at the deadzone edge to 1 at full
 * deflection (a per-axis deadzone would snap diagonals to the axes). Writes into `out`.
 */
export function radialDeadzone(x: number, y: number, deadzone: number, out: Vec2Out): Vec2Out {
  const magnitude = Math.hypot(x, y);
  if (magnitude <= deadzone) {
    out.x = 0;
    out.y = 0;
    return out;
  }
  const scale = (Math.min(magnitude, 1) - deadzone) / (1 - deadzone) / magnitude;
  out.x = x * scale;
  out.y = y * scale;
  return out;
}

/** Look response curve: sign-preserving power, so small deflections aim finely. */
export function responseCurve(value: number, exponent: number): number {
  return Math.sign(value) * Math.abs(value) ** exponent;
}
