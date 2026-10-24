import { describe, expect, it } from 'vitest';
import type { GamepadLike } from './gamepad';
import { pickGamepad, radialDeadzone, responseCurve } from './gamepad';

const pad = (mapping: string, connected = true): GamepadLike => ({
  connected,
  mapping,
  axes: [],
  buttons: [],
});

describe('radialDeadzone', () => {
  const out = { x: 0, y: 0 };

  it('zeroes deflections inside the deadzone', () => {
    expect(radialDeadzone(0.1, 0.1, 0.2, out)).toEqual({ x: 0, y: 0 });
  });

  it('rescales so the output starts at zero at the edge and reaches one at full tilt', () => {
    radialDeadzone(0.6, 0, 0.2, out);
    expect(out.x).toBeCloseTo(0.5);
    radialDeadzone(0, -1, 0.2, out);
    expect(out.y).toBeCloseTo(-1);
  });

  it('keeps diagonals diagonal and caps the magnitude at one', () => {
    radialDeadzone(1, 1, 0.2, out);
    expect(out.x).toBeCloseTo(out.y);
    expect(Math.hypot(out.x, out.y)).toBeCloseTo(1);
  });
});

describe('responseCurve', () => {
  it('preserves sign and the end points', () => {
    expect(responseCurve(0.5, 2)).toBeCloseTo(0.25);
    expect(responseCurve(-0.5, 2)).toBeCloseTo(-0.25);
    expect(responseCurve(1, 3)).toBe(1);
    expect(responseCurve(0.5, 1)).toBe(0.5);
  });
});

describe('pickGamepad', () => {
  it('prefers a connected standard-mapping pad', () => {
    const standard = pad('standard');
    expect(pickGamepad([null, pad(''), pad('standard', false), standard])).toBe(standard);
  });

  it('falls back to any connected pad, else null', () => {
    const other = pad('');
    expect(pickGamepad([null, other])).toBe(other);
    expect(pickGamepad([null, pad('standard', false)])).toBeNull();
  });
});
