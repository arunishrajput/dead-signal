import { FOOTPRINTS_TUNING } from '@content/tuning/footprints';
import { ROAD_TUNING } from '@content/tuning/roads';
import { KALAGHAT } from '@content/world/layout';
import { SURFACES } from '@content/world/surfaces';
import { createOpenWorld } from '@game/world/world-level';
import { describe, expect, it } from 'vitest';
import { createFootprintSurface, printStrength, surfaceTakesPrints } from './surface-rule';

const T = FOOTPRINTS_TUNING;

describe('which ground takes a print (GDD §8.1)', () => {
  it('prints in mud even when dry, on forest floor and grass only when wet', () => {
    expect(printStrength('mud', 0, T)).toBeGreaterThan(0);
    expect(printStrength('dirt', 0, T)).toBe(0);
    expect(printStrength('grass', 0.15, T)).toBe(0);
    expect(printStrength('dirt', 0.9, T)).toBeGreaterThan(0.5);
    expect(printStrength('grass', 0.9, T)).toBeGreaterThan(0.3);
    expect(printStrength('mud', 1, T)).toBe(1);
  });

  it('never prints on stone (asphalt, rock, floors), wood, tin, glass, carpet, puddles or nothing', () => {
    for (const s of ['stone', 'wood', 'tin', 'glass', 'carpet', 'puddle'] as const) {
      expect(surfaceTakesPrints(s, T)).toBe(false);
      expect(printStrength(s, 1, T)).toBe(0);
    }
    expect(surfaceTakesPrints(null, T)).toBe(false);
    expect(printStrength(null, 1, T)).toBe(0);
  });

  it('rises with the wetness and never passes 1', () => {
    for (const s of SURFACES) {
      let last = 0;
      for (let w = 0; w <= 1.0001; w += 0.05) {
        const v = printStrength(s, w, T);
        expect(v).toBeGreaterThanOrEqual(last);
        expect(v).toBeLessThanOrEqual(1);
        if (v > 0) expect(v).toBeGreaterThanOrEqual(T.minStrength);
        last = v;
      }
    }
  });

  it('takes the weather states as the GDD has them: none on dry forest floor, all of it in rain', () => {
    // content/tuning/weather.ts: clear 0.15, overcast 0.3, rain 0.9.
    expect(printStrength('dirt', 0.15, T)).toBe(0);
    expect(printStrength('dirt', 0.3, T)).toBe(0);
    expect(printStrength('gravel', 0.3, T)).toBe(0);
    for (const s of ['mud', 'dirt', 'grass', 'gravel'] as const) {
      expect(printStrength(s, 0.9, T)).toBeGreaterThan(0);
    }
  });
});

describe('the open world under her feet (createFootprintSurface)', () => {
  const world = createOpenWorld(KALAGHAT);
  const surfaceAt = createFootprintSurface(world, { wetness: () => 0 });
  const highway = world.terrain.roads[KALAGHAT.roads.findIndex((r) => r.id === 'road:highway')];
  const highwayDef = KALAGHAT.roads.find((r) => r.id === 'road:highway');

  it('reads the ground off the road: forest floor in the forest, mud on the river bank', () => {
    expect(surfaceAt(-520, -100)).toBe('dirt');
    const [river] = world.terrain.channels;
    const k = Math.floor((river?.line.count ?? 0) / 2);
    expect(surfaceAt(river?.line.x[k] ?? 0, river?.line.z[k] ?? 0)).toBe('mud');
  });

  it('answers null on a paved road and under its broken edge, the verge beyond it', () => {
    if (!highway || !highwayDef) throw new Error('no highway');
    const k = Math.floor(highway.line.count / 3);
    const x = highway.line.x[k] ?? 0;
    const z = highway.line.z[k] ?? 0;
    const dx = (highway.line.x[k + 1] ?? 0) - x;
    const dz = (highway.line.z[k + 1] ?? 0) - z;
    const len = Math.hypot(dx, dz);
    const side = (m: number): [number, number] => [x - (dz / len) * m, z + (dx / len) * m];
    expect(surfaceAt(x, z)).toBeNull();
    const edge = highwayDef.widthM / 2 + ROAD_TUNING.ribbon.marginM;
    expect(surfaceAt(...side(edge - 0.1))).toBeNull();
    expect(surfaceAt(...side(edge + 1.5))).not.toBeNull();
  });
});
