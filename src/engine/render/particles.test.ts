import { describe, expect, it } from 'vitest';
import { planDripSpots } from './drips';
import { mistInRange, planMistCards } from './mist';
import { moteCount } from './motes';
import { createShelters, SHELTER_SIDE } from './shelters';
import { beamShare } from './tsl/packed-lights';

const DRIPS = { spacingM: 0.5, overhangM: 0.1, rangeM: 30 };

describe('planDripSpots', () => {
  it('lines every roof edge of a nearby shelter, just outside its walls, falling to its floor', () => {
    const shelters = createShelters();
    shelters.add({ min: [0, 1, 0], max: [4, 4, 2] });
    const out = new Float32Array(400);
    const n = planDripSpots(shelters, 2, 1, DRIPS, out, 100);
    // Edges 4.2 m and 2.2 m long (with the overhang): 8 + 4 + 8 + 4 spots.
    expect(n).toBe(24);
    for (let i = 0; i < n; i++) {
      const [x, y, z, fall] = out.slice(i * 4, i * 4 + 4);
      expect(y).toBe(4);
      expect(fall).toBe(3);
      // On the eave line: outside the walls by the overhang, inside its corners.
      const onX = Math.abs((x as number) + 0.1) < 1e-5 || Math.abs((x as number) - 4.1) < 1e-5;
      const onZ = Math.abs((z as number) + 0.1) < 1e-5 || Math.abs((z as number) - 2.1) < 1e-5;
      expect(onX || onZ).toBe(true);
      expect(x).toBeGreaterThanOrEqual(-0.1 - 1e-5);
      expect(x).toBeLessThanOrEqual(4.1 + 1e-5);
    }
  });

  it('skips shelters out of range and stops at the most spots', () => {
    const shelters = createShelters();
    shelters.add({ min: [100, 0, 0], max: [104, 3, 4] });
    const out = new Float32Array(400);
    expect(planDripSpots(shelters, 0, 0, DRIPS, out, 100)).toBe(0);
    shelters.add({ min: [0, 0, 0], max: [40, 3, 40] });
    expect(planDripSpots(shelters, 0, 0, DRIPS, out, 50)).toBe(50);
  });

  it('drips from the eaves: their height and only the sides the roof sheds from', () => {
    const shelters = createShelters();
    // A gable over a 4 × 2 house, ridge along x at 6 m, eaves at 4 m on the z sides.
    shelters.add({
      min: [0, 1, 0],
      max: [4, 6, 2],
      eaveY: 4,
      eaves: SHELTER_SIDE.minZ | SHELTER_SIDE.maxZ,
    });
    const out = new Float32Array(400);
    const n = planDripSpots(shelters, 2, 1, DRIPS, out, 100);
    // Only the two 4.2 m eaves: 8 + 8 spots, at the eave line, falling 3 m to the floor.
    expect(n).toBe(16);
    for (let i = 0; i < n; i++) {
      expect(out[i * 4 + 1]).toBe(4);
      expect(out[i * 4 + 3]).toBe(3);
      const z = out[i * 4 + 2] as number;
      expect(Math.abs(z + 0.1) < 1e-5 || Math.abs(z - 2.1) < 1e-5).toBe(true);
    }
  });

  it('starts with the nearest shelter and leaves out spots under another roof', () => {
    const shelters = createShelters();
    // Registered first but 20 m off; the near one fills the spots.
    shelters.add({ min: [20, 0, 0], max: [24, 3, 4] });
    shelters.add({ min: [0, 0, 0], max: [4, 3, 4] });
    const out = new Float32Array(400);
    expect(planDripSpots(shelters, 2, 2, DRIPS, out, 8)).toBe(8);
    for (let i = 0; i < 8; i++) expect(out[i * 4] as number).toBeLessThan(5);
    // A verandah's eaves under the house's higher roof: dry, so only its open front drips.
    const house = createShelters();
    house.add({ min: [0, 0, 0], max: [6, 5, 4] });
    house.add({ min: [1, 0, 3], max: [5, 2.5, 6], eaves: SHELTER_SIDE.all });
    const m = planDripSpots(house, 3, 5, DRIPS, out, 100);
    let verandah = 0;
    for (let i = 0; i < m; i++) {
      if (out[i * 4 + 1] !== 2.5) continue;
      verandah++;
      // None inside the house's footprint (z ≤ 4 within x 0–6).
      const x = out[i * 4] as number;
      const z = out[i * 4 + 2] as number;
      expect(x >= 0 && x <= 6 && z <= 4).toBe(false);
    }
    expect(verandah).toBeGreaterThan(0);
  });
});

describe('dust motes (P10.5b)', () => {
  const cos = (deg: number): number => Math.cos((deg * Math.PI) / 180);
  // The dust's (content/tuning/particles.ts).
  const beam = { innerDeg: 16, outerDeg: 40, wideShare: 0.05 };

  it('catch the torch’s beam whole and a bulb’s wide cone only below it, faintly', () => {
    // The torch: a 14° cone, the mote on its axis or at its edge.
    expect(beamShare(beam, cos(0), cos(14))).toBeCloseTo(1, 6);
    expect(beamShare(beam, cos(12), cos(14))).toBeCloseTo(1, 6);
    // A bulb: an 85° cone. Straight below it the wide share, off to the side nothing.
    expect(beamShare(beam, cos(0), cos(85))).toBeCloseTo(beam.wideShare, 6);
    expect(beamShare(beam, cos(60), cos(85))).toBe(0);
    // In between it falls smoothly.
    const mid = beamShare(beam, cos(28), cos(85));
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(beam.wideShare);
  });

  it('are thinned to the tuning’s share of the tier’s count, within the capacity', () => {
    expect(moteCount(2000, 0.5, 3000)).toBe(1000);
    expect(moteCount(2000, undefined, 3000)).toBe(2000);
    expect(moteCount(5000, 1, 3000)).toBe(3000);
    expect(moteCount(-3, 0.5, 3000)).toBe(0);
  });
});

describe('planMistCards', () => {
  const line = { x: [0, 0, 0], z: [0, 50, 100], y: [10, 8, 6], count: 3 };
  const settings = { sizeM: [16, 20] as const, spacingM: 10, jitterM: 2, heightsM: [0.5, 1.5] };
  let seed = 1;
  const random = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  it('lays a sheet every spacing along the river per layer, layer by layer, over the bed', () => {
    const plan = planMistCards(line, settings, random);
    expect(plan.perLayer).toBe(10);
    expect(plan.count).toBe(20);
    for (let i = 0; i < plan.count; i++) {
      const layer = i < plan.perLayer ? 0 : 1;
      expect(plan.shapes[i * 4 + 3]).toBe(layer);
      const x = plan.cards[i * 4] as number;
      const y = plan.cards[i * 4 + 1] as number;
      const z = plan.cards[i * 4 + 2] as number;
      // Near the centreline (jitter), along it, and its layer's height over the sloping bed.
      expect(Math.abs(x)).toBeLessThanOrEqual(2 + 1e-4);
      expect(z).toBeGreaterThanOrEqual(0);
      expect(z).toBeLessThanOrEqual(100);
      const bed = 10 - (z / 100) * 4;
      expect(Math.abs(y - (bed + (settings.heightsM[layer] as number)))).toBeLessThan(0.2);
      // Along the river: yaw ≈ 0 (heading +Z), within its random turn.
      expect(Math.abs(plan.cards[i * 4 + 3] as number)).toBeLessThan(0.2);
      expect(plan.shapes[i * 4]).toBeGreaterThanOrEqual(16 * 0.8 - 1e-4);
      expect(plan.shapes[i * 4 + 1]).toBeLessThanOrEqual(20 * 1.2 + 1e-4);
    }
  });

  it('plans nothing for a line of one point', () => {
    const plan = planMistCards({ x: [0], z: [0], y: [0], count: 1 }, settings, random);
    expect(plan.count).toBe(0);
  });
});

describe('mistInRange', () => {
  const plan = {
    cards: new Float32Array([0, 1, 0, 0, 100, 1, 0, 0]),
    shapes: new Float32Array(8),
    perLayer: 2,
    count: 2,
  };

  it('finds any card within range, and none past it', () => {
    expect(mistInRange(plan, 0, 0, 10)).toBe(true);
    expect(mistInRange(plan, 95, 0, 10)).toBe(true);
    expect(mistInRange(plan, 50, 0, 10)).toBe(false);
    expect(mistInRange(plan, 0, 50, 10)).toBe(false);
  });

  it('has nothing to find on a river with no cards', () => {
    const none = { cards: new Float32Array(0), shapes: new Float32Array(0), perLayer: 0, count: 0 };
    expect(mistInRange(none, 0, 0, 1000)).toBe(false);
  });
});
