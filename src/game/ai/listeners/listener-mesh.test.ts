import { LISTENERS_TUNING } from '@content/tuning/listeners';
import { describe, expect, it } from 'vitest';
import type { ListenerMeshData } from './listener-mesh';
import { buildListenerMesh, listenerGeometry, PART } from './listener-mesh';

const body = LISTENERS_TUNING.body;

/** The mesh's signed volume: positive when its triangles face outward. */
function signedVolume(m: ListenerMeshData): number {
  let v = 0;
  const p = m.positions;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
    const ax = p[a * 3] ?? 0;
    const ay = p[a * 3 + 1] ?? 0;
    const az = p[a * 3 + 2] ?? 0;
    const bx = p[b * 3] ?? 0;
    const by = p[b * 3 + 1] ?? 0;
    const bz = p[b * 3 + 2] ?? 0;
    const cx = p[c * 3] ?? 0;
    const cy = p[c * 3 + 1] ?? 0;
    const cz = p[c * 3 + 2] ?? 0;
    v += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  return v;
}

describe('the Listener body', () => {
  const near = buildListenerMesh('near', body);
  const far = buildListenerMesh('far', body);

  it('is low-poly near and a few dozen triangles far', () => {
    expect(near.indices.length / 3).toBeLessThanOrEqual(600);
    expect(far.indices.length / 3).toBeLessThanOrEqual(150);
    expect(far.indices.length).toBeLessThan(near.indices.length);
  });

  it('stands a person tall on the origin, every part tagged for posing', () => {
    for (const m of [near, far]) {
      let minY = Number.POSITIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;
      for (let i = 1; i < m.positions.length; i += 3) {
        minY = Math.min(minY, m.positions[i] ?? 0);
        maxY = Math.max(maxY, m.positions[i] ?? 0);
      }
      expect(minY).toBeGreaterThanOrEqual(-0.13);
      expect(minY).toBeLessThan(0.06);
      expect(maxY).toBeGreaterThan(1.5);
      expect(maxY).toBeLessThan(1.75);
      expect(new Set(Array.from(m.parts))).toEqual(new Set(Object.values(PART)));
      expect(m.parts.length).toBe(m.positions.length / 3);
    }
  });

  it('faces its triangles outward (a positive volume about a person`s)', () => {
    // A slight person's body and cloth: about a tenth of a cubic metre.
    for (const m of [near, far]) {
      expect(signedVolume(m)).toBeGreaterThan(0.02);
      expect(signedVolume(m)).toBeLessThan(0.16);
    }
  });

  it('bows its head forward, past the neck', () => {
    let headZ = 0;
    let n = 0;
    for (let v = 0; v < near.parts.length; v++) {
      if (near.parts[v] !== PART.head) continue;
      headZ += near.positions[v * 3 + 2] ?? 0;
      n++;
    }
    expect(headZ / n).toBeGreaterThan(body.neckForwardM);
  });

  it('becomes a geometry with smooth normals and its parts', () => {
    const g = listenerGeometry(far);
    expect(g.getAttribute('normal').count).toBe(far.positions.length / 3);
    expect(g.getAttribute('part').itemSize).toBe(1);
    g.dispose();
  });
});
