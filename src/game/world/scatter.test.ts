import { KALAGHAT } from '@content/world/layout';
import { KALAGHAT_SCATTER } from '@content/world/scatter';
import type { ScatterInstances } from '@engine/procgen';
import { createScatter, SCATTER_STRIDE } from '@engine/procgen';
import { describe, expect, it } from 'vitest';
import { scatterSpecOf } from './scatter-spec';
import { createOpenWorld } from './world-level';

const world = createOpenWorld(KALAGHAT);
const spec = world.scatter;
if (!spec) throw new Error('Kalaghat has scatter rules');
const scatter = createScatter(world.terrain, spec, world.grid);
const chunkOf = (x: number): number => Math.floor((x + KALAGHAT.halfExtentM) / KALAGHAT.chunkSizeM);

type Instance = { id: string; x: number; y: number; z: number };

function instances(out: readonly ScatterInstances[]): Instance[] {
  const all: Instance[] = [];
  for (const { id, data } of out) {
    for (let i = 0; i < data.length; i += SCATTER_STRIDE) {
      all.push({ id, x: data[i] ?? 0, y: data[i + 1] ?? 0, z: data[i + 2] ?? 0 });
    }
  }
  return all;
}

/** Every instance in the chunks covering a square around (x, z). */
function around(x: number, z: number, halfM: number): Instance[] {
  const all: Instance[] = [];
  for (let cz = chunkOf(z - halfM); cz <= chunkOf(z + halfM); cz++) {
    for (let cx = chunkOf(x - halfM); cx <= chunkOf(x + halfM); cx++) {
      all.push(...instances(scatter.chunk(cx, cz)));
    }
  }
  return all;
}

const TREES = new Set(['oak', 'pine', 'deodar']);

describe('Kalaghat scatter', () => {
  it('maps the rules onto the layout: a density per biome zone, variants per layer', () => {
    expect(spec.zones.length).toBe(KALAGHAT.biomes.zones.length);
    const trees = spec.layers.find((l) => l.id === 'trees');
    expect(trees?.density.default).toBe(0.8);
    const grove = KALAGHAT.biomes.zones.findIndex((z) => z.biome === 'grove');
    expect(trees?.density.zones[grove]).toBe(0.95);
    const deodar = trees?.variants.find((v) => v.id === 'deodar');
    expect(deodar?.weight.zones[grove]).toBe(20);
    expect(scatterSpecOf(KALAGHAT, KALAGHAT_SCATTER, 7).seed).toBe(7);
  });

  it('grows a forest outside town and leaves the bazaar nearly bare', () => {
    const inTown = around(0, 0, 60).filter((i) => TREES.has(i.id) && Math.hypot(i.x, i.z) < 120);
    // A forest slope west of town (the default biome).
    const inForest = around(-520, -100, 60).filter(
      (i) => TREES.has(i.id) && Math.hypot(i.x + 520, i.z + 100) < 120,
    );
    expect(inForest.length).toBeGreaterThan(400);
    expect(inTown.length).toBeLessThan(inForest.length / 10);
  });

  it('makes the mandir grove deodar, and sorts the species by height elsewhere', () => {
    const grove = around(-160, -260, 50).filter(
      (i) => TREES.has(i.id) && Math.hypot(i.x + 160, i.z + 260) < 60,
    );
    expect(grove.length).toBeGreaterThan(40);
    expect(grove.filter((i) => i.id === 'deodar').length / grove.length).toBeGreaterThan(0.75);

    const sample: Instance[] = [];
    for (const [x, z] of [
      [-520, -100],
      [300, 520],
      [-700, 300],
      [700, -600],
      [-300, 650],
    ] as const) {
      sample.push(...around(x, z, 40).filter((i) => TREES.has(i.id)));
    }
    const meanY = (id: string): number => {
      const ys = sample.filter((i) => i.id === id).map((i) => i.y);
      return ys.reduce((a, b) => a + b, 0) / Math.max(1, ys.length);
    };
    expect(meanY('oak')).toBeLessThan(meanY('pine'));
    expect(meanY('pine')).toBeLessThan(meanY('deodar'));
  });

  it('keeps everything off the POI pads and the authored exclusions', () => {
    for (const poi of KALAGHAT.pois) {
      if (!poi.pad) continue;
      const [px, pz] = poi.position;
      for (const i of around(px, pz, poi.pad.radiusM)) {
        expect(Math.hypot(i.x - px, i.z - pz), `${i.id} on ${poi.id}`).toBeGreaterThan(
          poi.pad.radiusM,
        );
      }
    }
    for (const e of KALAGHAT.exclusions) {
      for (const i of around(e.center[0], e.center[1], e.radiusM)) {
        expect(Math.hypot(i.x - e.center[0], i.z - e.center[1])).toBeGreaterThan(e.radiusM);
      }
    }
  });

  it('scatters a busy forest chunk in a few milliseconds', () => {
    const cx = chunkOf(-520);
    const cz = chunkOf(-100);
    const fresh = createScatter(world.terrain, spec, world.grid);
    fresh.chunk(cx, cz); // builds the Poisson tiles
    const started = performance.now();
    const runs = 5;
    let count = 0;
    for (let k = 0; k < runs; k++) count = instances(fresh.chunk(cx + k, cz)).length;
    const ms = (performance.now() - started) / runs;
    expect(count).toBeGreaterThan(200);
    expect(ms).toBeLessThan(40);
  });
});
