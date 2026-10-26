import type { GrassTuning } from '@content/tuning/grass';
import { TERRAIN_TUNING } from '@content/tuning/terrain';
import { WETNESS_TUNING } from '@content/tuning/wetness';
import { noiseTex } from '@engine/render/tsl/noise-texture';
import { windSway } from '@engine/render/tsl/sway';
import { rgb } from '@engine/render/tsl/weathering';
import { wetMaterial } from '@engine/render/tsl/wetness';
import type { WindUniforms } from '@engine/render/wind';
import {
  attribute,
  cameraPosition,
  cameraViewMatrix,
  float,
  floor,
  fract,
  int,
  ivec2,
  mix,
  modelPosition,
  positionGeometry,
  select,
  sin,
  smoothstep,
  step,
  textureLoad,
  uniform,
  vec2,
  vec3,
  vec4,
  vertexStage,
} from 'three/tsl';
import type { DataTexture, Node, TextureNode, UniformNode } from 'three/webgpu';
import { DoubleSide, MeshLambertNodeMaterial, Vector3 } from 'three/webgpu';

/**
 * The grass blades' material (P5.5, TSL). Each patch is a mesh at its −x/−z corner (its height
 * the patch's middle, for culling) over its level's blade pattern (`grass-plan.ts`): per instance
 * `blade` = (x, z in the cell, rank, cell index + random). The vertex stage turns and mirrors the
 * pattern per cell, reads the ground from the ring field (a toroidal RG32F texture of height and grass
 * weight on the terrain's 1 m grid, `engine/render/ring-field.ts`), interpolates the height the
 * way the LOD-0 terrain triangulates (so roots sit on it), thins blades by rank (distance, the
 * tier's density and the grass weight; never on rock), widens the kept ones, and bends them with
 * the wind and away from the player. Opaque, double-sided, lit with the ground's normal turned a
 * little towards the camera.
 */
export type GrassMaterial = {
  readonly material: MeshLambertNodeMaterial;
  /** The ring's radius, m: blades fade out over the tuning's `edgeFadeM` inside it. */
  readonly radiusM: UniformNode<'float', number>;
  /** The tier's density (× WebGL's factor): scales the share of blades kept everywhere. */
  readonly density: UniformNode<'float', number>;
  /** The player's feet: blades nearby bend away. */
  readonly pusher: UniformNode<'vec3', Vector3>;
  /** Blade width at the root at full density, m (the tuning's; debug can change it). */
  readonly widthM: UniformNode<'float', number>;
  /** Swaps the ring field (its size changes with the tier's radius). */
  setField(texture: DataTexture, size: number): void;
  dispose(): void;
};

const TAU = Math.PI * 2;

export function createGrassMaterial(
  field: DataTexture,
  fieldSize: number,
  wind: WindUniforms,
  tuning: GrassTuning,
  /** The weather's wetness (P7.5): wet grass darkens (Lambert: no shine). */
  wetness: Node<'float'>,
): GrassMaterial {
  const radiusM = uniform(60);
  const density = uniform(1);
  const pusher = uniform(new Vector3(0, -1000, 0));
  const widthM = uniform(tuning.blade.widthM);
  const size = uniform(fieldSize);
  const loads: TextureNode[] = [];

  // The blade's cell: the patch's corner cell plus the cell the pattern packs with the random
  // value (q + random, q = qx + 4 qz); a mirror/swap of the shared pattern from the cell's hash.
  const cellM = tuning.patch.cellM;
  const origin = modelPosition.xz;
  const blade = attribute('blade', 'vec4');
  const q = floor(blade.w);
  const qz = floor(q.add(0.5).div(4));
  const cell = floor(origin.div(cellM).add(0.5)).add(vec2(q.sub(qz.mul(4)), qz));
  const h1 = fract(sin(cell.dot(vec2(127.1, 311.7))).mul(43758.5453));
  const h2 = fract(h1.mul(17.13));
  const h3 = fract(h1.mul(31.71));
  const lx1 = mix(blade.x, float(cellM).sub(blade.x), step(0.5, h1));
  const lz1 = mix(blade.y, float(cellM).sub(blade.y), step(0.5, h2));
  const swap = step(0.5, h3);
  const root = cell.mul(cellM).add(vec2(mix(lx1, lz1, swap), mix(lz1, lx1, swap)));
  const rank = blade.z;
  const rand = fract(fract(blade.w).add(h1));

  // The ground under the root: four field texels round it, read with the field's modulo (+½
  // keeps the division off integer boundaries, where GPU division may round down).
  const load = (ix: Node<'float'>, iz: Node<'float'>): Node<'vec4'> => {
    const sx = ix.sub(floor(ix.add(0.5).div(size)).mul(size));
    const sz = iz.sub(floor(iz.add(0.5).div(size)).mul(size));
    const node = textureLoad(field, ivec2(int(sx.add(0.5)), int(sz.add(0.5))));
    loads.push(node);
    return node;
  };
  const ix = floor(root.x);
  const iz = floor(root.y);
  const fx = root.x.sub(ix);
  const fz = root.y.sub(iz);
  const t00 = load(ix, iz);
  const t10 = load(ix.add(1), iz);
  const t01 = load(ix, iz.add(1));
  const t11 = load(ix.add(1), iz.add(1));
  // Height on the LOD-0 triangles: each cell is split from its +x corner to its +z corner.
  const lower = t00.x.add(fx.mul(t10.x.sub(t00.x))).add(fz.mul(t01.x.sub(t00.x)));
  const upper = t11.x
    .add(float(1).sub(fx).mul(t01.x.sub(t11.x)))
    .add(float(1).sub(fz).mul(t10.x.sub(t11.x)));
  const groundY = select(fx.add(fz).lessThanEqual(1), lower, upper);
  // Smooth (bilinear) slope for the normal and the rock test.
  const dhdx = mix(t10.x.sub(t00.x), t11.x.sub(t01.x), fz);
  const dhdz = mix(t01.x.sub(t00.x), t11.x.sub(t10.x), fx);
  const groundN = vec3(dhdx.negate(), 1, dhdz.negate()).normalize();
  const weight = mix(mix(t00.y, t10.y, fx), mix(t01.y, t11.y, fx), fz);

  // Where grass grows: the field's weight, minus the terrain material's rock (slopes, high rim).
  const { rockSlope } = TERRAIN_TUNING;
  const { rockAbove } = TERRAIN_TUNING.material;
  const rock = smoothstep(rockSlope.from, rockSlope.full, float(1).sub(groundN.y)).max(
    smoothstep(rockAbove.fromM, rockAbove.fullM, groundY).mul(rockAbove.max),
  );
  const grows = smoothstep(tuning.weight.from, tuning.weight.full, weight).mul(float(1).sub(rock));

  // Thinning: the share kept at this distance (× density), by rank, and the ring's edge.
  const th = tuning.thinning;
  const d = cameraPosition.xz.distance(root);
  const keep = float(th.fullM).div(d.max(th.fullM)).pow(th.falloff).max(th.min).mul(density).min(1);
  const share = keep.mul(grows);
  const kept = float(1).sub(smoothstep(share.mul(0.75), share, rank));
  const edge = float(1).sub(smoothstep(radiusM.sub(tuning.edgeFadeM), radiusM, d));
  const presence = kept.mul(edge);
  const widen = float(1).div(keep.sqrt()).min(th.maxWiden);

  // The blade.
  const [hMin, hMax] = tuning.blade.heightM;
  // Patches of taller and drier grass: two channels of one low-frequency noise.
  const patchy = noiseTex(root, tuning.patches.scaleM, 0, 0);
  const clump = mix(
    float(tuning.patches.height[0]),
    float(tuning.patches.height[1]),
    smoothstep(0.3, 0.7, patchy.y),
  );
  const height = mix(float(hMin), float(hMax), rand)
    .mul(clump)
    .mul(grows.mul(0.45).add(0.55))
    .mul(presence);
  const width = widthM.mul(widen).mul(presence);
  const yaw = fract(rand.mul(7.31).add(h2)).mul(TAU);
  const across = vec3(yaw.cos(), 0, yaw.sin());
  const facing = vec3(yaw.sin().negate(), 0, yaw.cos());
  const t = positionGeometry.y;
  const bend = t.mul(t);
  const lean = fract(rand.mul(3.71).add(h3)).mul(0.9).add(0.4).mul(tuning.blade.lean);
  const sway = windSway(wind, {
    root,
    phase: rand,
    bend,
    amplitudeM: tuning.sway.amplitudeM,
    swayHz: tuning.sway.hz,
  }).mul(height.div(hMax * tuning.patches.height[1]));
  // The player parts the grass round their feet (only when standing at its level).
  const away = root.sub(pusher.xz);
  const awayM = away.length();
  const near = float(1)
    .sub(smoothstep(0, tuning.push.radiusM, awayM))
    .mul(float(1).sub(smoothstep(0.5, 1.5, groundY.sub(pusher.y).abs())));
  const pushed = near.mul(tuning.push.amount).mul(bend).mul(height);
  const awayDir = away.div(awayM.max(0.01));
  const world = vec3(root.x, groundY.sub(tuning.blade.sinkM), root.y)
    .add(across.mul(positionGeometry.x).mul(width))
    .add(vec3(0, t.mul(height), 0))
    .add(facing.mul(lean.mul(bend).mul(height)))
    .add(sway)
    .add(vec3(awayDir.x.mul(pushed), pushed.mul(-0.6), awayDir.y.mul(pushed)));

  const material = new MeshLambertNodeMaterial();
  material.name = 'grass';
  material.side = DoubleSide;
  material.positionNode = world.sub(vec3(origin.x, modelPosition.y, origin.y));

  // Colour: dark roots to lighter tips, dry in patches, a little variety per blade.
  const c = tuning.colors;
  const dry = smoothstep(tuning.patches.dry[0], tuning.patches.dry[1], patchy.x);
  const tip = mix(rgb(c.tip), rgb(c.dry), dry.mul(0.85));
  const shade = mix(rgb(c.root), tip, t.pow(0.7)).mul(fract(rand.mul(5.17)).mul(0.35).add(0.8));
  material.colorNode = vec4(vertexStage(shade), 1);
  wetMaterial(material, { wetness, ...WETNESS_TUNING.materials.grass });
  // The ground's normal turned a little towards the viewer (both faces light alike).
  const toCamera = cameraPosition.sub(world).normalize();
  const face = facing.mul(select(facing.dot(toCamera).lessThan(0), float(-1), float(1)));
  const lit = groundN.mul(0.75).add(face.mul(0.25)).normalize();
  material.normalNode = vertexStage(cameraViewMatrix.mul(vec4(lit, 0)).xyz).normalize();

  return {
    material,
    radiusM,
    density,
    pusher,
    widthM,
    setField(texture, next) {
      for (const node of loads) node.value = texture;
      size.value = next;
    },
    dispose() {
      material.dispose();
    },
  };
}
