import type { RoadLook, RoadTuning } from '@content/tuning/roads';
import { WETNESS_TUNING } from '@content/tuning/wetness';
import type { LoadedTextureSet } from '@engine/assets';
import { cellHash, noiseTex } from '@engine/render/tsl/noise-texture';
import { coverageMask, rgb } from '@engine/render/tsl/weathering';
import { rainRippleNormal, wetSurface } from '@engine/render/tsl/wetness';
import {
  abs,
  attribute,
  cameraPosition,
  Fn,
  float,
  floor,
  fract,
  If,
  max,
  min,
  mix,
  mx_worley_noise_vec2,
  normalMap,
  normalView,
  positionLocal,
  positionWorld,
  select,
  smoothstep,
  step,
  texture,
  transformNormalToView,
  uv,
  vec2,
  vec3,
  vec4,
  vertexStage,
} from 'three/tsl';
import type { Node } from 'three/webgpu';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import type { WetInputs } from './world-uniforms';

/**
 * A road kind's material (TSL, ARCHITECTURE §9.1, P5.1). The ribbon carries `uv` = (metres across,
 * metres along) and `edge` = metres inside the paved edge (`engine/procgen/ribbon.ts`), so every
 * feature is laid out in road space:
 * - the paved edge crumbles (a mask through `maskNode`) and mud washes over it;
 * - alligator cracking in patches (Voronoi cell edges);
 * - potholes, mostly in the wheel paths, that hold puddles when wet;
 * - rectangular repairs in fresher, smoother bitumen with a dark seam;
 * - a dashed centre line, worn through;
 * - moss in the cracks and along the edge; wetness (the terrain's uniform, P7's weather).
 * The vertex shader lifts the ribbon with distance from the camera (`liftPerM`), so coarser
 * terrain LODs don't poke through its edges; a depth bias settles overlaps at junctions.
 */
export type RoadMaterial = {
  readonly material: MeshStandardNodeMaterial;
  /** Switches from the flat colour to the textured surface (the shader recompiles once). */
  setTextures(set: LoadedTextureSet): void;
  readonly textured: boolean;
};

/** A texture set without a size tiles at this (metres). */
const DEFAULT_TILE_M = 2.2;
/** The wheel paths sit at this fraction of the half-width from the centre. */
const WHEEL_PATH = 0.45;
/** Cracks fade out between these camera distances (thin lines alias further away), m. */
const CRACK_FADE_M = [12, 30] as const;

type Surface = {
  color: Node<'vec3'>;
  roughness: Node<'float'>;
  normal: Node<'vec3'> | null;
};

export function createRoadMaterial(
  look: RoadLook,
  ribbon: RoadTuning['ribbon'],
  wet: WetInputs,
): RoadMaterial {
  const { wetness } = wet;
  // Rain rings in the puddles (P7.5), world-placed.
  const ripples = transformNormalToView(
    rainRippleNormal(positionWorld.xz, {
      ...WETNESS_TUNING.ripples,
      rain: wet.rain,
      time: wet.time,
    }),
  );
  const material = new MeshStandardNodeMaterial();
  material.name = 'road';
  material.metalness = 0;
  material.polygonOffset = true;
  material.polygonOffsetFactor = -1;
  material.polygonOffsetUnits = look.depthBias;

  // Lift with distance (the mesh sits at the origin, so local is world).
  material.positionNode = positionLocal.add(
    vec3(0, cameraPosition.distance(positionLocal).mul(ribbon.liftPerM), 0),
  );

  const road = uv();
  const across = road.x;
  const along = road.y;
  const edge = attribute('edge', 'float');
  /** On the paved part, the half-width is |across| + edge exactly (both are linear across). */
  const halfWidth = abs(across).add(max(edge, 0));
  const side = select(across.greaterThan(0), float(1), float(-1));

  // The broken edge: a slow wobble inward plus small bites; past it, the mesh is cut away.
  const edgeSpace = vec2(along, side.mul(53));
  const wobble = noiseTex(edgeSpace, 2.7).x;
  const bites = noiseTex(edgeSpace.add(vec2(0, edge)), 0.37, 1).y.sub(0.5);
  const edgeLine = wobble.mul(look.edge.breakupM).add(bites.mul(0.3)).sub(0.2);
  material.maskNode = edge.greaterThan(edgeLine);
  const nearEdge = float(1).sub(smoothstep(edgeLine, edgeLine.add(0.9), edge));

  const flat = { color: rgb(look.tint).mul(0.35), roughness: float(0.9), normal: null };
  let textured = false;

  const build = (base: Surface): Surface => {
    let color = base.color;
    let roughness = base.roughness;
    const p = vec2(across, along);
    const seen = cameraPosition.distance(positionWorld);

    // Cracks: Voronoi edges (F2 − F1 small) in patches, fading out before they would alias.
    let cracks: Node<'float'> = float(0);
    if (look.cracks.amount > 0) {
      const zone = vertexStage(coverageMask(noiseTex(p, 6, 3).w, look.cracks.amount, 0.1));
      const weight = zone.mul(float(1).sub(smoothstep(CRACK_FADE_M[0], CRACK_FADE_M[1], seen)));
      const { cellM, width } = look.cracks;
      // A real branch: the Voronoi search (the costliest part) runs only where cracks show.
      cracks = Fn(() => {
        const c = float(0).toVar();
        If(weight.greaterThan(0.01), () => {
          // Warped, so cell edges wander like cracks instead of running straight between corners.
          const q = p.div(cellM);
          const warp = noiseTex(q, 1.67, 4, 0).xy.sub(0.5).mul(0.9);
          const cells = mx_worley_noise_vec2(q.add(warp));
          c.assign(
            float(1)
              .sub(smoothstep(0, width, cells.y.sub(cells.x)))
              .mul(weight),
          );
        });
        return c;
      })();
      color = mix(color, rgb(look.cracks.color), cracks.mul(0.6));
      roughness = mix(roughness, float(1), cracks);
    }

    // Potholes, in the wheel paths mostly.
    const wheel = float(1).sub(
      smoothstep(0.25, 0.9, abs(abs(across).sub(halfWidth.mul(WHEEL_PATH)))),
    );
    let holes: Node<'float'> = float(0);
    if (look.potholes.amount > 0) {
      const s0 = look.potholes.scaleM;
      const n = noiseTex(p, s0, 4)
        .z.mul(0.65)
        .add(noiseTex(p, s0 / 2.1, 5).z.mul(0.35));
      const t = float(0.78 - look.potholes.amount * 0.3).sub(wheel.mul(0.08));
      holes = smoothstep(t, t.add(0.03), n).mul(step(0, edge));
      const rim = smoothstep(t.sub(0.04), t, n).sub(holes);
      color = mix(color, color.mul(1.2), rim.mul(0.4));
      // Broken down to the dark sub-base and grit; a little of the asphalt's grain stays.
      color = mix(color, rgb(look.potholes.color).add(color.mul(0.3)), holes);
      roughness = mix(roughness, float(1), holes);
    }

    // Patches: a random rectangle in some cells of a grid laid across and along.
    let patched: Node<'float'> = float(0);
    if (look.patches.amount > 0) {
      const g = vec2(across.div(look.patches.widthM), along.div(look.patches.lengthM));
      const cell = floor(g);
      const local = fract(g);
      const hash = cellHash(cell);
      const pick = step(hash.x, look.patches.amount);
      const inset = hash.yzw.mul(0.3).add(0.04);
      const insetY = cellHash(cell.add(vec2(17, 29)))
        .x.mul(0.3)
        .add(0.04);
      const inside = min(
        min(local.x.sub(inset.x), float(1).sub(inset.y).sub(local.x)),
        min(local.y.sub(insetY), float(1).sub(inset.z.mul(0.5)).sub(local.y)),
      );
      const rect = smoothstep(0, 0.01, inside).mul(pick).mul(step(0, edge));
      const seam = smoothstep(-0.006, 0, inside)
        .sub(smoothstep(0, 0.012, inside))
        .mul(pick);
      patched = rect.mul(float(1).sub(holes));
      // Fresh bitumen keeps a little of the texture's grain.
      color = mix(color, mix(rgb(look.patches.color), color.mul(0.6), 0.3), patched);
      color = mix(color, color.mul(0.5), seam.mul(step(0, edge)));
      roughness = mix(roughness, float(0.84), patched);
    }

    // The worn centre line: worn through in flecks, and faded over longer stretches.
    const cl = look.centreLine;
    if (cl) {
      const period = cl.dashM + cl.gapM;
      const dash = step(fract(along.div(period)), cl.dashM / period);
      const stripe = float(1).sub(smoothstep(cl.widthM / 2, cl.widthM / 2 + 0.015, abs(across)));
      const kept = coverageMask(noiseTex(p, 0.25, 5).y, 1 - cl.wear, 0.15).mul(
        vertexStage(noiseTex(p, 4, 9).x.mul(0.6).add(0.4)),
      );
      const paint = stripe.mul(dash).mul(kept).mul(float(1).sub(holes)).mul(float(1).sub(patched));
      color = mix(color, rgb(cl.color), paint.mul(0.75));
      roughness = mix(roughness, float(0.75), paint);
    }

    // Mud washed over the edge, and moss in the cracks and along the edge.
    const dirt = nearEdge
      .mul(noiseTex(p, 1.6, 6).w.add(0.3))
      .clamp(0, 1)
      .mul(look.edge.dirt);
    color = mix(color, rgb(look.edge.dirtColor), dirt);
    roughness = mix(roughness, float(0.95), dirt);
    if (look.moss.amount > 0) {
      const mossy = max(cracks.mul(0.25), nearEdge.mul(0.6))
        .mul(vertexStage(coverageMask(noiseTex(p, 4, 7).z, look.moss.amount, 0.2)))
        .clamp(0, 1);
      color = mix(color, rgb(look.moss.color), mossy);
    }

    // Wet: soaked surface, then puddles in the potholes and along the wheel paths.
    const wet = wetSurface(
      { color, roughness, metalness: float(0) },
      { wetness, porosity: look.porosity },
    );
    const ruts = wheel.mul(vertexStage(coverageMask(noiseTex(p, 3, 8).y, 0.35, 0.12))).mul(0.8);
    const puddle = max(holes, ruts)
      .mul(smoothstep(0.25, 0.7, wetness))
      .mul(step(0, edge));
    return {
      color: mix(wet.color, wet.color.mul(0.6), puddle),
      roughness: mix(wet.roughness, float(0.04), puddle),
      normal: mix(base.normal ?? normalView, ripples, puddle).normalize(),
    };
  };

  const show = (s: Surface): void => {
    material.colorNode = vec4(s.color, 1);
    material.roughnessNode = s.roughness;
    material.normalNode = s.normal;
    material.needsUpdate = true;
  };
  show(build(flat));

  return {
    material,
    setTextures(set) {
      const { albedo, normal, orm } = set.maps;
      if (!albedo) throw new Error('[roads] a road texture set has no albedo');
      const tile = vec2(across, along).div(set.sizeM ?? DEFAULT_TILE_M);
      const ormSample = orm ? texture(orm, tile) : null;
      show(
        build({
          color: texture(albedo, tile).rgb.mul(rgb(look.tint)),
          roughness: (ormSample ? ormSample.g : float(0.9)).mul(look.roughness).clamp(0, 1),
          // three's types don't model NormalMapNode as a vec3 node; it is one (view space).
          normal: normal ? (normalMap(texture(normal, tile)) as unknown as Node<'vec3'>) : null,
        }),
      );
      textured = true;
    },
    get textured() {
      return textured;
    },
  };
}
