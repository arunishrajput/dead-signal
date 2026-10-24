import type { LevelDef } from '@content/schemas/level.schema';
import { worldGridNode } from '@engine/render/tsl/grid';
import { color, float } from 'three/tsl';
import { MeshStandardNodeMaterial } from 'three/webgpu';

type PaletteEntry = LevelDef['palette'][keyof LevelDef['palette']];

// Greybox readability, not art: metre lines and faint 25 cm lines, brighter than the base so they
// still read in moonlight. Speed and distance are easy to judge against them.
const MAJOR_CELL_M = 1;
const MINOR_CELL_M = 0.25;
const MAJOR_WIDTH_PX = 1.4;
const MINOR_WIDTH_PX = 1;
const MAJOR_GAIN = 0.9;
const MINOR_GAIN = 0.25;

/** A greybox surface material: the palette colour with a world-space grid. */
export function createGreyboxMaterial(entry: PaletteEntry): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({
    roughness: entry.roughness,
    metalness: entry.metalness,
  });
  const lines = worldGridNode(MAJOR_CELL_M, MAJOR_WIDTH_PX)
    .mul(MAJOR_GAIN)
    .add(worldGridNode(MINOR_CELL_M, MINOR_WIDTH_PX).mul(MINOR_GAIN));
  material.colorNode = color(entry.color).mul(float(1).add(lines));
  return material;
}
