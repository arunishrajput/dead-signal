import { SCATTER_STRIDE } from '@engine/procgen';
import { BoxGeometry, MeshBasicNodeMaterial, PerspectiveCamera } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import type { PropDistances, PropSet } from './prop-renderer';
import { createPropRenderer } from './prop-renderer';

const m = new MeshBasicNodeMaterial();
const part = { geometry: new BoxGeometry(1, 1, 1), material: m, shadows: false };
const SET: PropSet = {
  id: 'rock',
  lods: [[part], [part]],
  baseScale: 2,
  centerY: 0.5,
  radius: 0.9,
  thinning: 'props',
};
const DISTANCES: PropDistances = {
  bands: { rock: { lod0M: 20, fadeOutM: 60 } },
  fadeM: 2,
  density: { vegetation: 1, props: 1 },
};

/** Rocks on a line straight ahead (−z) every 4 m, ranks ascending. */
function line(count: number): Float32Array {
  const data = new Float32Array(count * SCATTER_STRIDE);
  for (let i = 0; i < count; i++) data.set([0, 0, -(i + 1) * 4, 0, 1, 0, 0, i / count], i * 8);
  return data;
}

function camera(yawDeg = 0): PerspectiveCamera {
  const c = new PerspectiveCamera(75, 1.5, 0.1, 1000);
  c.position.set(0, 1.6, 0);
  c.rotation.set(0, (yawDeg * Math.PI) / 180, 0);
  c.updateMatrixWorld();
  return c;
}

describe('createPropRenderer', () => {
  it('buckets by distance with margins, fading out past the last band', () => {
    const props = createPropRenderer([SET], DISTANCES);
    props.setChunk(1, -200, -200, 400, { rock: line(30) });
    props.update(camera());
    // LOD0 below 20 + 2 + margin 2 = 24 m (rocks at 4…20: 5), LOD1 past 16 m and below 64 m
    // (20…60: 11).
    expect(props.stats()).toEqual({ lod0: 5, lod1: 11, chunks: 1 });
    props.dispose();
  });

  it('culls behind the camera and thins by density', () => {
    const props = createPropRenderer([SET], {
      ...DISTANCES,
      density: { vegetation: 1, props: 0.2 },
    });
    props.setChunk(1, -200, -200, 400, { rock: line(30) });
    props.update(camera());
    // Ranks i / 30 < 0.2: the first 6 rocks (4…24 m), 5 of them below LOD0's 24 m.
    expect(props.stats().lod0).toBe(5);
    props.update(camera(180));
    expect(props.stats().lod0 + props.stats().lod1).toBe(0);
    props.dispose();
  });
});
