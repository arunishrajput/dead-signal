import { describe, expect, it } from 'vitest';
import type { FlickerProfile } from './flicker';
import { flickerAt, hash01 } from './flicker';
import type { Candidate, LightPoolSettings, LocalLightDef } from './light-manager';
import { createLightManager, importance, selectSlots } from './light-manager';

const SETTINGS: LightPoolSettings = {
  slots: 3,
  shadowSlots: 1,
  maxDistanceM: 60,
  fadeM: 10,
  slotFadeS: 0.25,
  shadowMapSize: 256,
};
const c = (distanceM: number, o: Partial<Candidate> = {}): Candidate => ({
  distanceM,
  rangeM: 15,
  priority: 1,
  shadow: false,
  level: 1,
  holding: false,
  ...o,
});
const lamp = (x: number, o: Partial<LocalLightDef> = {}): LocalLightDef => ({
  position: [x, 6, 0],
  color: [1, 0.5, 0.2],
  intensity: 40,
  rangeM: 15,
  angle: 1,
  penumbra: 0.5,
  shadow: false,
  flicker: { kind: 'steady' },
  seed: 1,
  ...o,
});

describe('light selection', () => {
  it('ranks by priority × reach over distance, never past the cut-off or for dark lamps', () => {
    expect(importance(c(10), 60)).toBeGreaterThan(importance(c(20), 60));
    expect(importance(c(20, { priority: 3 }), 60)).toBeGreaterThan(importance(c(10), 60));
    expect(importance(c(20, { rangeM: 40 }), 60)).toBeGreaterThan(importance(c(20), 60));
    expect(importance(c(61), 60)).toBe(0);
    expect(importance(c(5, { level: 0 }), 60)).toBe(0);
    // A lamp holding its slot keeps it against a slightly nearer one.
    expect(importance(c(11, { holding: true }), 60)).toBeGreaterThan(importance(c(10), 60));
  });

  it('fills the slots with the most important, shadowed slots to those that want shadows', () => {
    const picks = selectSlots(
      [c(30), c(5, { shadow: true }), c(8), c(12, { shadow: true }), c(80), c(9)],
      SETTINGS,
    );
    // Nearest shadow-wanter gets the shadowed slot; the next two most important the plain ones.
    expect(picks).toEqual([-1, 1, 0, -1, -1, 0]);
  });

  it('lights a plain lamp in a spare shadowed slot when the plain ones are taken', () => {
    expect(selectSlots([c(5), c(6), c(7), c(8)], SETTINGS)).toEqual([0, 0, 1, -1]);
    expect(selectSlots([], SETTINGS)).toEqual([]);
  });
});

describe('light manager', () => {
  it('fades a lamp into its slot instead of popping', () => {
    const m = createLightManager(SETTINGS);
    m.add(lamp(0));
    const brightest = (): number =>
      Math.max(
        ...m.group.children.map((o) => (o as unknown as { intensity?: number }).intensity ?? 0),
      );
    let prev = 0;
    for (let i = 0; i < 30; i++) {
      m.update(0, 0, 0, i / 60, 1 / 60);
      const now = brightest();
      // Never more than one frame's share of the slot fade at once.
      expect(now - prev).toBeLessThanOrEqual(40 * (1 / 60 / SETTINGS.slotFadeS) + 1e-9);
      prev = now;
    }
    expect(prev).toBeCloseTo(40, 6);
    expect(m.stats()).toEqual({ lamps: 1, lit: 1, shadowed: 0 });
  });

  it('dims a lamp smoothly with distance before the cut-off', () => {
    const m = createLightManager(SETTINGS);
    m.add(lamp(0));
    const level = (x: number): number => {
      for (let i = 0; i < 30; i++) m.update(x, 0, 0, i / 60, 1 / 60);
      return Math.max(
        ...m.group.children.map((o) => (o as unknown as { intensity?: number }).intensity ?? 0),
      );
    };
    expect(level(10)).toBeCloseTo(40, 6);
    const near = level(50.5);
    expect(near).toBeGreaterThan(30);
    const nearer = level(55);
    expect(nearer).toBeLessThan(near);
    expect(nearer).toBeGreaterThan(5);
    expect(level(59.8)).toBeLessThan(1);
  });

  it('keeps every lamp’s own level (for its bulb), lit by a slot or not, and lets one die', () => {
    const m = createLightManager({ ...SETTINGS, slots: 1, shadowSlots: 0 });
    const a = m.add(lamp(0));
    const b = m.add(lamp(30));
    for (let i = 0; i < 60; i++) m.update(0, 0, 0, i / 60, 1 / 60);
    expect(m.stats()).toEqual({ lamps: 2, lit: 1, shadowed: 0 });
    expect(a.level).toBe(1);
    expect(b.level).toBe(1);
    b.die(1);
    for (let i = 0; i < 90; i++) m.update(0, 0, 0, 1 + i / 60, 1 / 60);
    expect(b.on).toBe(false);
    expect(b.level).toBe(0);
    a.setOn(false, 0.5);
    for (let i = 0; i < 15; i++) m.update(0, 0, 0, 3 + i / 60, 1 / 60);
    expect(a.level).toBeGreaterThan(0);
    expect(a.level).toBeLessThan(1);
    for (let i = 0; i < 30; i++) m.update(0, 0, 0, 4 + i / 60, 1 / 60);
    expect(a.level).toBe(0);
    a.remove();
    b.remove();
    expect(m.stats().lamps).toBe(0);
  });

  it('rebuilds its pool for a new tier and relights the same lamps', () => {
    const m = createLightManager(SETTINGS);
    m.add(lamp(0));
    m.add(lamp(5));
    for (let i = 0; i < 30; i++) m.update(0, 0, 0, i / 60, 1 / 60);
    expect(m.stats().lit).toBe(2);
    m.setPool({ ...SETTINGS, slots: 1, shadowSlots: 0 });
    const lights = m.group.children.filter((o) => o.name.startsWith('local-light'));
    expect(lights).toHaveLength(1);
    for (let i = 0; i < 30; i++) m.update(0, 0, 0, 1 + i / 60, 1 / 60);
    expect(m.stats()).toEqual({ lamps: 2, lit: 1, shadowed: 0 });
  });

  it('only renders shadow maps of shadowed slots that hold a lamp', () => {
    const m = createLightManager(SETTINGS);
    const shadowed = () =>
      m.group.children
        .map((o) => o as unknown as { castShadow?: boolean; shadow?: { autoUpdate: boolean } })
        .filter((o) => o.castShadow);
    expect(shadowed().length).toBe(1);
    expect(shadowed()[0]?.shadow?.autoUpdate).toBe(false);
    m.add(lamp(0, { shadow: true }));
    m.update(0, 0, 0, 0, 1 / 60);
    expect(shadowed()[0]?.shadow?.autoUpdate).toBe(true);
    m.dispose();
  });

  it('carries a lamp’s haze flag to its slot every frame, and clears it on release', () => {
    const m = createLightManager({ ...SETTINGS, slots: 1, shadowSlots: 0 });
    let inRoom = false;
    // A getter (spreading one into `lamp()` would read it once).
    const def = lamp(0);
    Object.defineProperty(def, 'haze', { get: () => inRoom });
    const handle = m.add(def);
    const slot = m.group.children.find((o) => o.name === 'local-light-0');
    m.update(0, 0, 0, 0, 1 / 60);
    expect(slot?.userData.haze).toBe(false);
    inRoom = true;
    m.update(0, 0, 0, 1 / 60, 1 / 60);
    expect(slot?.userData.haze).toBe(true);
    inRoom = false;
    m.update(0, 0, 0, 2 / 60, 1 / 60);
    expect(slot?.userData.haze).toBe(false);
    // Released, the slot hazes again for whichever lamp takes it next.
    handle.remove();
    expect(slot?.userData.haze).toBe(true);
    // A lamp that says nothing lights the haze.
    m.add(lamp(0));
    m.update(0, 0, 0, 3 / 60, 1 / 60);
    expect(slot?.userData.haze).toBe(true);
  });
});

describe('flicker', () => {
  const PROFILES: FlickerProfile[] = [
    { kind: 'steady' },
    { kind: 'buzz', depth: 0.08, hz: 18 },
    { kind: 'failing', cycleS: 20, offS: 3, strikeS: 1.5, warmS: 6 },
    { kind: 'surge', everyS: 8, durationS: 0.4, gain: 1.6 },
  ];

  it('is deterministic per seed and differs between lamps', () => {
    for (const p of PROFILES) {
      const a = [0.1, 3.7, 12.3].map((t) => flickerAt(p, t, 4));
      expect([0.1, 3.7, 12.3].map((t) => flickerAt(p, t, 4))).toEqual(a);
    }
    const failing = PROFILES[2] as FlickerProfile;
    let differs = 0;
    for (let t = 0; t < 60; t += 0.5) {
      if (Math.abs(flickerAt(failing, t, 1) - flickerAt(failing, t, 2)) > 0.1) differs++;
    }
    expect(differs).toBeGreaterThan(5);
    expect(hash01(3, 9)).toBe(hash01(3, 9));
    expect(hash01(3, 9)).not.toBe(hash01(4, 9));
  });

  it('stays in range: buzz near full, a failing lamp goes dark and back, surges rise above 1', () => {
    let buzzMin = 2;
    let failMin = 2;
    let failMax = 0;
    let surgeMax = 0;
    for (let t = 0; t < 120; t += 1 / 60) {
      buzzMin = Math.min(buzzMin, flickerAt(PROFILES[1] as FlickerProfile, t, 3));
      const f = flickerAt(PROFILES[2] as FlickerProfile, t, 3);
      failMin = Math.min(failMin, f);
      failMax = Math.max(failMax, f);
      surgeMax = Math.max(surgeMax, flickerAt(PROFILES[3] as FlickerProfile, t, 3));
    }
    expect(buzzMin).toBeGreaterThan(0.85);
    expect(failMin).toBe(0);
    expect(failMax).toBeGreaterThan(0.85);
    expect(failMax).toBeLessThanOrEqual(1);
    expect(surgeMax).toBeGreaterThan(1.4);
  });
});
