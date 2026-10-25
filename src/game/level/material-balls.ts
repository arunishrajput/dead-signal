import { MATERIAL_BALL_TUNING as T } from '@content/tuning/viewer';
import { LOOKS } from '@content/world/looks';
import type { LoadedTextureSet } from '@engine/assets';
import { ditherMask } from '@engine/render/tsl/dither';
import { triplanarColor, triplanarNormal } from '@engine/render/tsl/triplanar';
import type { SurfaceNodes } from '@engine/render/tsl/weathering';
import { grime, moss, peelingPaint, rust, surface } from '@engine/render/tsl/weathering';
import { wetSurface } from '@engine/render/tsl/wetness';
import { sin, time } from 'three/tsl';
import { MeshStandardNodeMaterial } from 'three/webgpu';

/** The demo balls, left to right (BUILD_PLAN P3.5b lists the nodes in this order). */
export const BALL_IDS = [
  'triplanar',
  'grime',
  'rust',
  'peeling',
  'moss',
  'wetness',
  'dither',
] as const;
export type BallId = (typeof BALL_IDS)[number];

function fromSurface(s: SurfaceNodes): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial();
  m.colorNode = s.color;
  m.roughnessNode = s.roughness;
  m.metalnessNode = s.metalness;
  return m;
}

/** 0 → 1 → 0 over `cycleS` seconds, for the animated balls. */
const pulse = (cycleS: number) =>
  sin(time.mul((2 * Math.PI) / cycleS))
    .mul(0.5)
    .add(0.5);

/**
 * The material for one ball. `forestFloor` (a KTX2 texture set) is needed only by the triplanar
 * ball; it returns null until that set has loaded.
 */
export function createBallMaterial(
  id: BallId,
  forestFloor: LoadedTextureSet | null,
): MeshStandardNodeMaterial | null {
  switch (id) {
    case 'triplanar': {
      const { albedo, normal, orm } = forestFloor?.maps ?? {};
      if (!albedo || !normal || !orm) return null;
      const o = { scaleM: forestFloor?.sizeM ?? 1, sharpness: T.triplanar.sharpness };
      const m = new MeshStandardNodeMaterial();
      m.colorNode = triplanarColor(albedo, o);
      m.normalNode = triplanarNormal(normal, o);
      const arm = triplanarColor(orm, o);
      m.aoNode = arm.r;
      m.roughnessNode = arm.g;
      m.metalnessNode = arm.b;
      return m;
    }
    case 'grime':
      return fromSurface(
        grime(surface(LOOKS.limewash.white, 0.9), { ...T.grime, color: LOOKS.grime }),
      );
    case 'rust':
      return fromSurface(rust(surface(LOOKS.tin, 0.4, 0.85), { ...T.rust, ...LOOKS.rust }));
    case 'peeling':
      return fromSurface(
        peelingPaint(
          surface(LOOKS.limewash.skyBlue, 0.85),
          surface(LOOKS.plaster, 0.95),
          T.peeling,
        ),
      );
    case 'moss':
      return fromSurface(moss(surface(LOOKS.stone, 0.85), { ...T.moss, ...LOOKS.moss }));
    case 'wetness':
      return fromSurface(
        wetSurface(surface(LOOKS.soil, 0.9), {
          wetness: pulse(T.wetness.cycleS),
          porosity: T.wetness.porosity,
        }),
      );
    case 'dither': {
      const m = fromSurface(surface(LOOKS.limewash.mint, 0.8));
      m.maskNode = ditherMask(pulse(T.dither.cycleS));
      return m;
    }
  }
}
