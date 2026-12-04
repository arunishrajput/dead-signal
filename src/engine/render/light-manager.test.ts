import type { SpotLight } from 'three/webgpu';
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
    expect(m.stats()).toEqual({ lamps: 1, lit: 1, shadowed: 0, shadowRedraws: 0 });
  });

  it('moves a moving lamp’s slot with it every frame; a fixed one stays (P17)', () => {
    const m = createLightManager(SETTINGS);
    const at: [number, number, number] = [0, 2, 0];
    m.add(lamp(0, { position: at, moving: true }));
    m.add(lamp(5));
    m.update(0, 0, 0, 0, 1 / 60);
    const lit = () =>
      (m.group.children as unknown as SpotLight[]).filter((o) => o.intensity > 0 || o.visible);
    at[0] = 3;
    at[2] = -4;
    m.update(0, 0, 0, 1 / 60, 1 / 60);
    const xs = lit().map((o) => [o.position.x, o.position.z]);
    expect(xs).toContainEqual([3, -4]);
    expect(xs).toContainEqual([5, 0]);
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
    expect(m.stats()).toEqual({ lamps: 2, lit: 1, shadowed: 0, shadowRedraws: 0 });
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
    expect(m.stats()).toEqual({ lamps: 2, lit: 1, shadowed: 0, shadowRedraws: 0 });
  });

  type ShadowSlot = {
    castShadow?: boolean;
    shadow?: { autoUpdate: boolean; needsUpdate: boolean };
  };
  const shadowSlot = (m: ReturnType<typeof createLightManager>) =>
    m.group.children.map((o) => o as unknown as ShadowSlot).find((o) => o.castShadow)?.shadow;
  /** One frame, after three drew whatever was asked for (it clears `needsUpdate`). */
  const frame = (m: ReturnType<typeof createLightManager>, t: number): boolean => {
    const shadow = shadowSlot(m);
    if (shadow) shadow.needsUpdate = false;
    m.update(0, 0, 0, t, 1 / 60);
    return shadowSlot(m)?.needsUpdate ?? false;
  };

  it('draws a shadowed slot’s map when a lamp takes it, then not again while nothing moves', () => {
    const m = createLightManager(SETTINGS);
    expect(shadowSlot(m)?.autoUpdate).toBe(false);
    m.add(lamp(0, { shadow: true }));
    m.update(0, 0, 0, 0, 1 / 60);
    const shadow = shadowSlot(m);
    expect(shadow?.autoUpdate).toBe(false);
    expect(shadow?.needsUpdate).toBe(true);
    expect(m.stats().shadowRedraws).toBe(1);
    for (let i = 1; i < 10; i++) expect(frame(m, i / 60)).toBe(false);
    m.dispose();
  });

  it('redraws while a mover within range moves, and once when invalidated', () => {
    const m = createLightManager(SETTINGS);
    m.add(lamp(0, { shadow: true }));
    m.update(0, 0, 0, 0, 1 / 60);
    let moving = false;
    const near = { position: { x: 3, y: 0, z: 0 }, radiusM: 1, moving: () => moving };
    const far = { position: { x: 40, y: 0, z: 0 }, radiusM: 1, moving: () => true };
    const remove = m.addMover(near);
    m.addMover(far);
    expect(frame(m, 1)).toBe(false);
    moving = true;
    expect(frame(m, 2)).toBe(true);
    expect(frame(m, 3)).toBe(true);
    moving = false;
    expect(frame(m, 4)).toBe(false);
    m.invalidate();
    expect(frame(m, 5)).toBe(true);
    expect(frame(m, 6)).toBe(false);
    // A mover gone leaves its shadow in the map: one redraw.
    remove();
    expect(frame(m, 7)).toBe(true);
    expect(frame(m, 8)).toBe(false);
    m.dispose();
  });

  it('redraws a moving lamp every frame', () => {
    const m = createLightManager(SETTINGS);
    m.add(lamp(0, { shadow: true, moving: true }));
    m.update(0, 0, 0, 0, 1 / 60);
    expect(frame(m, 1)).toBe(true);
    expect(frame(m, 2)).toBe(true);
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

describe('light manager: interiors (P10.5b)', () => {
  const slotOf = (m: ReturnType<typeof createLightManager>, shadowed: boolean) =>
    m.group.children.find(
      (o) => o.name.startsWith('local-light') && (o as SpotLight).castShadow === shadowed,
    ) as SpotLight;

  it('eases an unshadowed lamp’s range to its bare range and back', () => {
    const m = createLightManager({ ...SETTINGS, slots: 1, shadowSlots: 0 });
    let outside = true;
    const def = lamp(0);
    Object.defineProperty(def, 'bareRangeM', { get: () => (outside ? 6 : 15) });
    m.add(def);
    const slot = slotOf(m, false);
    m.update(0, 0, 0, 0, 1 / 60);
    // Placed at its bare range at once.
    expect(slot.distance).toBe(6);
    outside = false;
    let prev = slot.distance;
    for (let i = 1; i <= 60; i++) {
      m.update(0, 0, 0, i / 60, 1 / 60);
      // Eased: a whole range over the slot fade at most.
      expect(slot.distance - prev).toBeLessThanOrEqual(15 * (1 / 60 / SETTINGS.slotFadeS) + 1e-9);
      prev = slot.distance;
    }
    expect(slot.distance).toBe(15);
  });

  it('keeps a shadowed slot’s range whole', () => {
    const m = createLightManager({ ...SETTINGS, slots: 1, shadowSlots: 1 });
    const def = lamp(0, { shadow: true });
    Object.defineProperty(def, 'bareRangeM', { get: () => 6 });
    m.add(def);
    m.update(0, 0, 0, 0, 1 / 60);
    expect(slotOf(m, true).distance).toBe(15);
  });

  it('hands the shadowed slot to a lamp whose priority rises, both staying lit', () => {
    const m = createLightManager({ ...SETTINGS, slots: 2, shadowSlots: 1 });
    let roomPriority = 1;
    const room = lamp(4, { shadow: true });
    Object.defineProperty(room, 'priority', { get: () => roomPriority });
    const near = m.add(lamp(2, { shadow: true }));
    const inRoom = m.add(room);
    for (let i = 0; i < 30; i++) m.update(0, 0, 0, i / 60, 1 / 60);
    const shadowed = slotOf(m, true);
    const plain = slotOf(m, false);
    // The nearer lamp ranks first: the shadowed slot is its.
    expect(shadowed.position.x).toBe(2);
    expect(plain.position.x).toBe(4);
    // The camera walks into the far lamp's room: its priority rises above the other's.
    roomPriority = 6;
    let minLit = Infinity;
    for (let i = 30; i < 60; i++) {
      m.update(0, 0, 0, i / 60, 1 / 60);
      minLit = Math.min(minLit, shadowed.intensity + plain.intensity);
    }
    expect(shadowed.position.x).toBe(4);
    expect(plain.position.x).toBe(2);
    // Swapped at once: the two lamps' light never dipped.
    expect(minLit).toBeCloseTo(80, 6);
    expect(m.stats()).toMatchObject({ lamps: 2, lit: 2, shadowed: 1 });
    near.remove();
    inRoom.remove();
  });

  it('moves a lamp out of the shadowed slot into a free plain one for a new shadow-wanter', () => {
    const m = createLightManager({ ...SETTINGS, slots: 2, shadowSlots: 1 });
    // Wants no shadow but got the spare shadowed slot (plain one taken)...
    const plainLamp = m.add(lamp(2));
    const first = m.add(lamp(3));
    for (let i = 0; i < 30; i++) m.update(0, 0, 0, i / 60, 1 / 60);
    expect(m.stats().shadowed).toBe(1);
    // ...the plain one is let go, and a lamp wanting a shadow arrives nearer.
    first.remove();
    const wants = m.add(lamp(1, { shadow: true }));
    for (let i = 30; i < 60; i++) m.update(0, 0, 0, i / 60, 1 / 60);
    expect(slotOf(m, true).position.x).toBe(1);
    expect(slotOf(m, false).position.x).toBe(2);
    expect(m.stats()).toMatchObject({ lamps: 2, lit: 2, shadowed: 1 });
    plainLamp.remove();
    wants.remove();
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

describe('lightAt', () => {
  it('is 1 under a lamp, falls to 0 at its range, combines lamps, and ignores dark ones', () => {
    const m = createLightManager(SETTINGS);
    const a = m.add(lamp(0));
    m.update(0, 0, 0, 0, 1 / 60);
    expect(m.lightAt(0, 6, 0)).toBeCloseTo(1, 6);
    // (1 − (d/r)²)² at half the range.
    expect(m.lightAt(7.5, 6, 0)).toBeCloseTo(0.5625, 6);
    expect(m.lightAt(15, 6, 0)).toBe(0);
    expect(m.lightAt(40, 6, 0)).toBe(0);
    m.add(lamp(15));
    m.update(0, 0, 0, 0, 1 / 60);
    // Two lamps half a range away: 1 − (1 − 0.5625)².
    expect(m.lightAt(7.5, 6, 0)).toBeCloseTo(1 - 0.4375 ** 2, 6);
    a.remove();
    m.update(0, 0, 0, 0, 1 / 60);
    expect(m.lightAt(0, 6, 0)).toBe(0);
  });
});

describe('photosensitivity mode (P18.5)', () => {
  const FAILING: FlickerProfile = { kind: 'failing', cycleS: 10, offS: 2, strikeS: 1.5, warmS: 3 };
  /** How many times the level turns from rising to falling (or back) over `seconds` at 240 Hz. */
  const reversals = (level: (t: number) => number, seconds: number): number => {
    let n = 0;
    let lastDelta = 0;
    let last = level(0);
    for (let i = 1; i < seconds * 240; i++) {
      const v = level(i / 240);
      const delta = Math.sign(v - last);
      if (delta !== 0 && lastDelta !== 0 && delta !== lastDelta) n++;
      if (delta !== 0) lastDelta = delta;
      last = v;
    }
    return n;
  };

  it('a failing lamp’s strike rises smoothly instead of stuttering', () => {
    // Over whole cycles the plain strike stutters dozens of times; gently, only the slow swells.
    const plain = reversals((t) => flickerAt(FAILING, t, 3), 30);
    const gentle = reversals((t) => flickerAt(FAILING, t, 3, true), 30);
    expect(plain).toBeGreaterThan(30);
    expect(gentle).toBeLessThan(plain / 3);
  });

  it('a dying lamp fades instead of sputtering', () => {
    for (const gentle of [false, true]) {
      const m = createLightManager(SETTINGS, { gentle: () => gentle });
      const lamp1 = m.add(lamp(0));
      m.update(0, 0, 0, 0, 1 / 60);
      lamp1.die(1.2);
      const levels: number[] = [];
      for (let i = 1; i <= 70; i++) {
        m.update(0, 0, 0, i / 60, 1 / 60);
        levels.push(lamp1.level);
      }
      const rises = levels.filter((v, i) => i > 0 && v > (levels[i - 1] ?? 0) + 1e-9).length;
      if (gentle) expect(rises).toBe(0);
      else expect(rises).toBeGreaterThan(3);
      m.dispose();
    }
  });
});
