import { describe, expect, it } from 'vitest';
import { planDripSpots } from './drips';
import { planMistCards } from './mist';
import { createShelters } from './shelters';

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
