import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { frameDistance, ICON, iconPitchRad, toImageRows, viewDirection } from './item-icons';

const DEG = Math.PI / 180;

/** The largest |NDC| of the box's corners seen by a square camera at `distance` along `dir`. */
function reach(min: Vector3, max: Vector3, dir: Vector3, fovDeg: number, distance: number): number {
  const centre = min.clone().add(max).multiplyScalar(0.5);
  const camera = new PerspectiveCamera(fovDeg, 1, 0.0001, 100);
  camera.position.copy(centre).addScaledVector(dir, distance);
  camera.lookAt(centre);
  camera.updateMatrixWorld();
  let most = 0;
  for (let i = 0; i < 8; i++) {
    const p = new Vector3(
      i & 1 ? max.x : min.x,
      i & 2 ? max.y : min.y,
      i & 4 ? max.z : min.z,
    ).project(camera);
    most = Math.max(most, Math.abs(p.x), Math.abs(p.y));
  }
  return most;
}

describe('item icons: framing', () => {
  it('points the view from the front-right and above', () => {
    const d = viewDirection(32 * DEG, 40 * DEG, { x: 0, y: 0, z: 0 });
    expect(Math.hypot(d.x, d.y, d.z)).toBeCloseTo(1, 9);
    expect(d.x).toBeGreaterThan(0);
    expect(d.y).toBeCloseTo(Math.sin(40 * DEG), 9);
    expect(d.z).toBeGreaterThan(d.x);
  });

  it('looks at tall things from low and flat things from high', () => {
    const tall = iconPitchRad({ x: 0.034, y: 0.063, z: 0.034 });
    const flat = iconPitchRad({ x: 0.08, y: 0.004, z: 0.07 });
    const torch = iconPitchRad({ x: 0.23, y: 0.064, z: 0.064 });
    expect(tall).toBeCloseTo(ICON.pitchDeg.tall * DEG, 9);
    expect(flat).toBeGreaterThan(torch);
    expect(torch).toBeGreaterThan(tall);
    expect(flat).toBeLessThanOrEqual(ICON.pitchDeg.flat * DEG);
  });

  it.each([
    ['a long torch', new Vector3(-0.115, 0, -0.032), new Vector3(0.117, 0.064, 0.032)],
    ['a standing cell', new Vector3(-0.017, 0, -0.017), new Vector3(0.017, 0.063, 0.017)],
    ['a flat payal', new Vector3(-0.038, 0, -0.038), new Vector3(0.038, 0.007, 0.038)],
    ['an off-centre box', new Vector3(0.2, 0.1, -0.3), new Vector3(0.5, 0.15, -0.1)],
  ])('frames %s so its farthest corner just reaches the fill', (_, min, max) => {
    const size = max.clone().sub(min);
    const dir = viewDirection(ICON.yawDeg * DEG, iconPitchRad(size), new Vector3()) as Vector3;
    const distance = frameDistance(min, max, dir, ICON.fovDeg * DEG, ICON.fill);
    expect(reach(min, max, dir, ICON.fovDeg, distance)).toBeCloseTo(ICON.fill, 6);
  });

  it('stands farther back for a bigger thing, in proportion', () => {
    const dir = viewDirection(0.5, 0.6, new Vector3()) as Vector3;
    const small = frameDistance(
      new Vector3(-1, 0, -1),
      new Vector3(1, 1, 1),
      dir,
      ICON.fovDeg * DEG,
      ICON.fill,
    );
    const big = frameDistance(
      new Vector3(-2, 0, -2),
      new Vector3(2, 2, 2),
      dir,
      ICON.fovDeg * DEG,
      ICON.fill,
    );
    expect(big).toBeCloseTo(small * 2, 9);
  });

  it('refuses a view straight down (no right axis)', () => {
    expect(() =>
      frameDistance(new Vector3(), new Vector3(1, 1, 1), new Vector3(0, 1, 0), 0.4, 0.8),
    ).toThrow();
  });
});

describe('item icons: reading pixels back', () => {
  // A 2 × 3 image, each pixel's bytes its (row, column, channel) so moves are visible.
  const W = 2;
  const H = 3;
  const pixel = (y: number, x: number, c: number): number => y * 100 + x * 10 + c;
  const rows = (stride: number): Uint8Array => {
    const data = new Uint8Array(stride * (H - 1) + W * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        for (let c = 0; c < 4; c++) data[y * stride + x * 4 + c] = pixel(y, x, c);
      }
    }
    return data;
  };

  it('copies tightly packed rows as they are', () => {
    const out = toImageRows(rows(W * 4), W, H, false);
    expect(out.length).toBe(W * H * 4);
    expect(out[0]).toBe(pixel(0, 0, 0));
    expect(out[(2 * W + 1) * 4 + 3]).toBe(pixel(2, 1, 3));
  });

  it("drops each row's padding (WebGPU's 256-byte rows)", () => {
    const out = toImageRows(rows(256), W, H, false);
    expect(out[W * 4]).toBe(pixel(1, 0, 0));
    expect(out[2 * W * 4 + 2]).toBe(pixel(2, 0, 2));
  });

  it('flips rows that start at the bottom (WebGL)', () => {
    const out = toImageRows(rows(W * 4), W, H, true);
    expect(out[0]).toBe(pixel(H - 1, 0, 0));
    expect(out[2 * W * 4 + 1]).toBe(pixel(0, 0, 1));
  });

  it('refuses data that is not whole rows', () => {
    expect(() => toImageRows(new Uint8Array(W * 4 * H - 1), W, H, false)).toThrow();
  });
});
