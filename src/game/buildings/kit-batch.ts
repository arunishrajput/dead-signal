import type { BufferGeometry } from 'three/webgpu';
import type { PlacedPiece } from './kit-batcher';
import { createKitBatcher } from './kit-batcher';
import type { KitSlot } from './kit-types';

/**
 * Batching for the building kit (P10.1, ARCHITECTURE §10.4): any number of placed pieces merge
 * into one `BufferGeometry` per surface slot, so a street of buildings draws in about one call per
 * slot. Build-time code (allocates its output; no per-frame use). The work is the incremental
 * batcher's (`kit-batcher.ts`, P10.2), run in one go; see it for the attributes.
 */

export type { Paint, PlacedPiece } from './kit-batcher';
export { KIT_ATTRIBUTES } from './kit-batcher';

export function batchKit(placed: readonly PlacedPiece[]): Partial<Record<KitSlot, BufferGeometry>> {
  const batcher = createKitBatcher();
  for (const p of placed) batcher.add(p);
  return batcher.finish();
}
