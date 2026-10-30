import { KIT } from '@content/buildings/kit';
import type { SurfaceId } from '@content/world/surfaces';
import { Matrix4 } from 'three/webgpu';
import { allFaces, createKitBuilder } from './kit-builder';
import {
  buildAwning,
  buildBalcony,
  buildPillar,
  buildShutter,
  buildSlab,
  buildStairs,
} from './kit-parts';
import { buildRoof } from './kit-roofs';
import type { KitDims, KitGeometry, KitPiece, KitPieceSpec, KitSlot } from './kit-types';
import { buildWall } from './kit-walls';

/**
 * The modular building kit (P10.1, ARCHITECTURE §10.4): pure functions from plain-data specs
 * (`content/schemas/kit.schema.ts`) to geometry per surface slot, simplified collision boxes and
 * the openings cut. Build-time code: no scene objects. `batchKit` (kit-batch.ts) merges placed
 * pieces into one mesh per slot; `createKitMaterials` (kit-materials.ts) draws them.
 *
 * Frame convention: y up, metres. A wall runs from x = 0 to `width` along +x, stands on y = 0 and
 * is centred on z = 0 with its outside face towards −z, so a building's footprint edges are wall
 * centrelines. Slabs, roofs, balconies and sunshades span x ∈ [0, width], z ∈ [0, depth]
 * (balconies and sunshades stick out along +z from a wall face at z = 0: `onWallFace`). A rolling
 * shutter is in the wall's frame (outside −z) at the wall's outside face. Pillars stand centred on
 * the origin.
 */

export { pieceTriangles } from './kit-builder';
export type {
  KitCollider,
  KitDims,
  KitGeometry,
  KitOpening,
  KitPiece,
  KitPieceSpec,
  KitSlot,
  OpeningSpec,
} from './kit-types';

/** Builds one piece. Throws on a spec that can't be built (openings past the wall, overlaps). */
export function buildKitPiece(
  spec: KitPieceSpec,
  dims: KitDims = KIT.dims,
  surfaces: Readonly<Record<KitSlot, SurfaceId>> = KIT.surfaces,
): KitPiece {
  const b = createKitBuilder();
  switch (spec.kind) {
    case 'wall':
      buildWall(spec, dims, surfaces, b);
      break;
    case 'slab':
      buildSlab(spec, dims, surfaces, b);
      break;
    case 'stairs':
      buildStairs(spec, dims, surfaces, b);
      break;
    case 'roof':
      buildRoof(spec, dims, surfaces, b);
      break;
    case 'balcony':
      buildBalcony(spec, dims, surfaces, b);
      break;
    case 'shutter':
      buildShutter(spec, dims, surfaces, b);
      break;
    case 'pillar':
      buildPillar(spec, dims, surfaces, b);
      break;
    case 'awning':
      buildAwning(spec, dims, surfaces, b);
      break;
  }
  return b.build();
}

/**
 * A plank door leaf for P10.4 (doors left out of their openings): x ∈ [0, width] from the hinge
 * at x = 0, y ∈ [0, height], centred on z = 0, its outside face towards −z, with ledges on the
 * inside. In a cut of width w and height h with frame face f (`KitOpening.frameM`), the leaf is
 * (w − 2f) × (h − f). Draw it with the wood material by batching it alone in its own frame:
 * `batchKit([{ piece: { parts: { wood: leaf }, colliders: [], openings: [] }, matrix }])`.
 */
export function doorLeafGeometry(
  width: number,
  height: number,
  dims: KitDims = KIT.dims,
): KitGeometry {
  const { depthM, battenM, battens } = dims.doorLeaf;
  const reveal = dims.exposure.reveal;
  const b = createKitBuilder();
  const h = depthM / 2;
  b.box('wood', [0, 0, -h], [width, height, h], { ...allFaces(reveal), nz: 1, pz: 0 });
  // Ledges across the inside face, inset from the edges.
  const inset = 0.06;
  for (let i = 0; i < battens; i++) {
    const y = battens === 1 ? height / 2 : 0.2 + ((height - 0.4) * i) / (battens - 1);
    b.box('wood', [inset, y - battenM / 2, h], [width - inset, y + battenM / 2, h + 0.025], {
      pz: 0,
      py: 0,
      ny: 0,
      nx: 0,
      px: 0,
    });
  }
  const wood = b.build().parts.wood;
  if (!wood) throw new Error('[kit] door leaf built no geometry');
  return wood;
}

/**
 * The matrix placing a piece that sticks out along +z from z = 0 (a balcony, a sunshade) onto a
 * wall's outside face, in the wall's frame: its x ∈ [0, width] covers the wall's [x, x + width]
 * at height `y`. Multiply by the wall's own matrix.
 */
export function onWallFace(
  x: number,
  y: number,
  width: number,
  dims: KitDims = KIT.dims,
  wallThickness = dims.wallM,
): Matrix4 {
  // Turning half round y maps +z to −z (outside) and x ∈ [0, w] to [−w, 0]: shift it back.
  return new Matrix4()
    .makeTranslation(x + width, y, -wallThickness / 2)
    .multiply(new Matrix4().makeRotationY(Math.PI));
}
