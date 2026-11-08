import type { ItemDetail } from '@content/schemas/item.schema';
import { describe, expect, it } from 'vitest';
import { detailInView, frameDistance, START_VIEW, turnView, zoomView } from './examine-view';

const DETAIL: ItemDetail = {
  id: 'mark',
  at: [0, 0, -0.03],
  normal: [0, 0, 1],
  withinDeg: 25,
  minZoom: 2,
  flag: 'flag:test.mark',
};
const FRAME = { distanceM: 0.3, fovRad: (30 * Math.PI) / 180 };
const CENTRE = { x: 0, y: 0, z: 0 };

describe('examine view', () => {
  it('turns, clamping the pitch, and zooms within its range', () => {
    const v = turnView(START_VIEW, 1, 10, 1.4);
    expect(v.pitchRad).toBe(1.4);
    expect(v.yawRad).toBeCloseTo(START_VIEW.yawRad + 1, 9);
    expect(zoomView(v, 10, 1, 4).zoom).toBe(4);
    expect(zoomView(v, 0.1, 1, 4).zoom).toBe(1);
  });

  it('frames a sphere to the fill share of the view', () => {
    const d = frameDistance(0.05, Math.PI / 2, 0.5);
    // tan(45°) = 1: the sphere's radius is half the half-height at that distance.
    expect(d).toBeCloseTo(0.1, 9);
  });
});

describe('hidden details', () => {
  it('is found facing the eye, zoomed in, in the middle of the view', () => {
    expect(detailInView(DETAIL, { yawRad: 0, pitchRad: 0, zoom: 2 }, FRAME, CENTRE)).toBe(true);
  });

  it('is not found before the zoom reaches its minimum', () => {
    expect(detailInView(DETAIL, { yawRad: 0, pitchRad: 0, zoom: 1.5 }, FRAME, CENTRE)).toBe(false);
  });

  it('is not found turned away beyond its angle', () => {
    expect(detailInView(DETAIL, { yawRad: 0.6, pitchRad: 0, zoom: 2 }, FRAME, CENTRE)).toBe(false);
    expect(detailInView(DETAIL, { yawRad: Math.PI, pitchRad: 0, zoom: 2 }, FRAME, CENTRE)).toBe(
      false,
    );
    // Within the angle either way.
    expect(detailInView(DETAIL, { yawRad: 0.3, pitchRad: 0.2, zoom: 2 }, FRAME, CENTRE)).toBe(true);
  });

  it('is not found off to the side of the view', () => {
    const aside: ItemDetail = { ...DETAIL, at: [0.04, 0, -0.03] };
    expect(detailInView(aside, { yawRad: 0, pitchRad: 0, zoom: 3 }, FRAME, CENTRE)).toBe(false);
  });

  it('turns about the item centre, not its base', () => {
    // The payal case: a point inside the far band, looked at from slightly above.
    const payal: ItemDetail = { ...DETAIL, at: [0, 0.002, -0.032], withinDeg: 30 };
    const centre = { x: 0, y: 0.002, z: 0 };
    expect(detailInView(payal, { yawRad: 0, pitchRad: 0.4, zoom: 2 }, FRAME, centre)).toBe(true);
    expect(detailInView(payal, { yawRad: 0, pitchRad: 0.7, zoom: 2 }, FRAME, centre)).toBe(false);
  });
});
