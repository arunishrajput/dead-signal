import { SCARES } from '@content/scares/library';
import type { ScareDef } from '@content/schemas/scare.schema';
import { ScareLibrarySchema } from '@content/schemas/scare.schema';
import { DIRECTOR_TUNING } from '@content/tuning/director';
import { ASSETS } from '@generated/assets';
import { describe, expect, it } from 'vitest';
import type { ScareEffects, Vec3 } from './scare-player';
import { createScarePlayer, placePoint } from './scare-player';

const viewer = { x: 10, y: 2, z: -5, yawRad: 0.6 };
/** The angle of (x, z) seen from the viewer, off their facing (−π…π). */
const offFacing = (p: Vec3): number => {
  const want = Math.atan2(-(p.x - viewer.x), -(p.z - viewer.z));
  return Math.atan2(Math.sin(want - viewer.yawRad), Math.cos(want - viewer.yawRad));
};

describe('scare placement', () => {
  it('puts behind behind, ahead ahead, side at the view’s edge, at the asked distance', () => {
    const out = { x: 0, y: 0, z: 0 };
    let r = 0;
    const rand = (): number => {
      r = (r * 9301 + 49297) % 233280;
      return r / 233280;
    };
    for (let i = 0; i < 200; i++) {
      placePoint({ at: 'behind', distanceM: [4, 6] }, viewer, rand, out);
      expect(Math.abs(offFacing(out))).toBeGreaterThan(Math.PI - 0.45);
      const d = Math.hypot(out.x - viewer.x, out.z - viewer.z);
      expect(d).toBeGreaterThanOrEqual(4 - 1e-9);
      expect(d).toBeLessThanOrEqual(6 + 1e-9);
      placePoint({ at: 'ahead', distanceM: [20, 30] }, viewer, rand, out);
      expect(Math.abs(offFacing(out))).toBeLessThanOrEqual(0.32);
      placePoint({ at: 'side', distanceM: [10, 10] }, viewer, rand, out);
      expect(Math.abs(offFacing(out))).toBeGreaterThanOrEqual(0.95);
      expect(Math.abs(offFacing(out))).toBeLessThanOrEqual(1.32);
      placePoint({ at: 'above', distanceM: [3, 3] }, viewer, rand, out, 4);
      expect(out.y).toBe(viewer.y + 4);
    }
    expect(placePoint({ at: 'door', distanceM: [0, 0] }, viewer, rand, out)).toBe(false);
  });
});

/** Fake effects that record calls; `can` decides what's possible here. */
function fakeEffects(can: Partial<Record<string, boolean>> = {}) {
  const calls: string[] = [];
  const ok = (k: string): boolean => can[k] ?? true;
  const fx: ScareEffects = {
    locate: (place, out) => {
      if (place.at === 'door' && !ok('door')) return false;
      if (place.at === 'radio' && !ok('radio')) return false;
      out.x = 1;
      out.y = 0;
      out.z = 2;
      return true;
    },
    sound: (asset) => {
      calls.push(`sound ${asset}`);
    },
    ambience: (shot) => {
      calls.push(`ambience ${shot}`);
      return true;
    },
    door: (action) => {
      if (!ok('door')) return false;
      calls.push(`door ${action}`);
      return true;
    },
    lights: () => {
      calls.push('lights');
      return true;
    },
    lightning: (d) => {
      calls.push(`lightning ${Math.round(d)}`);
      return true;
    },
    voice: (line) => {
      calls.push(`voice ${line}`);
      return true;
    },
    apparition: (a) => {
      calls.push(`apparition ${a.figure}`);
      return true;
    },
    echoSteps: (n) => {
      calls.push(`echo ${n}`);
      return true;
    },
    object: (model) => {
      calls.push(`object ${model}`);
      return true;
    },
    creature: (kind) => {
      calls.push(`creature ${kind}`);
      return true;
    },
    meta: (a) => {
      calls.push(`meta ${a.what}`);
      return true;
    },
    began: (def) => {
      calls.push(`began ${def.id}`);
    },
    rand: () => 0.5,
  };
  return { fx, calls };
}

const run = (p: ReturnType<typeof createScarePlayer>, seconds: number): void => {
  for (let i = 0; i < seconds * 20; i++) p.update(0.05);
};

describe('the scare player', () => {
  it('runs a scare’s actions in order, after their delays, with repeats', () => {
    const { fx, calls } = fakeEffects();
    const p = createScarePlayer(SCARES, fx);
    expect(p.play('scare:tin-roof-steps')).toBe(true);
    // The first step now, the scare announced.
    expect(calls).toEqual(['sound sfx/step-tin-01', 'began scare:tin-roof-steps']);
    run(p, 6);
    expect(calls.filter((c) => c === 'sound sfx/step-tin-01').length).toBe(2);
    expect(calls.filter((c) => c === 'sound sfx/step-tin-03').length).toBe(2);
    expect(p.pending).toBe(0);
  });

  it('refuses a scare its first action can’t do here, and does nothing', () => {
    const { fx, calls } = fakeEffects({ door: false, radio: false });
    const p = createScarePlayer(SCARES, fx);
    expect(p.play('scare:door-slam')).toBe(false);
    expect(p.play('scare:radio-on')).toBe(false);
    expect(p.play('scare:knocks')).toBe(false);
    expect(p.play('scare:nope')).toBe(false);
    expect(calls).toEqual([]);
    expect(p.pending).toBe(0);
  });

  it('plays every scare in the library through the fake world', () => {
    const { fx, calls } = fakeEffects();
    const p = createScarePlayer(SCARES, fx);
    for (const s of SCARES) expect(p.play(s.id)).toBe(true);
    run(p, 30);
    expect(calls.filter((c) => c.startsWith('began')).length).toBe(SCARES.length);
    expect(p.pending).toBe(0);
  });
});

describe('the scare library (GDD §9.1)', () => {
  const ids = new Set(Object.keys(ASSETS));
  const assetsOf = (s: ScareDef): string[] =>
    s.actions.flatMap((a) => {
      if (a.kind === 'sound') return [a.asset];
      if (a.kind === 'object') return [a.model];
      return [];
    });

  it('has at least 25 scares, every class, and only what the Director may choose', () => {
    expect(SCARES.length).toBeGreaterThanOrEqual(25);
    const classes = new Set(SCARES.map((s) => s.class));
    for (const c of [
      'ambient',
      'environmental',
      'apparition',
      'audio-psych',
      'object-memory',
      'jump',
      'meta',
    ]) {
      expect(classes.has(c as ScareDef['class'])).toBe(true);
    }
    // Every class is chosen in some pacing state.
    const choosable = new Set(Object.values(DIRECTOR_TUNING.scares.classes).flat());
    for (const s of SCARES) expect(choosable.has(s.class)).toBe(true);
    for (const s of SCARES) if (s.class === 'jump') expect(s.major).toBe(true);
  });

  it('uses only sounds and models that are in the asset pipeline', () => {
    for (const s of SCARES)
      for (const id of assetsOf(s)) expect(ids.has(id), `${s.id}: ${id}`).toBe(true);
  });

  it('rejects a duplicate id and a minor jump', () => {
    const base = SCARES[0] as ScareDef;
    expect(() => ScareLibrarySchema.parse([base, base])).toThrow(/duplicate/);
    expect(() => ScareLibrarySchema.parse([{ ...base, class: 'jump', major: false }])).toThrow(
      /major/,
    );
  });
});
