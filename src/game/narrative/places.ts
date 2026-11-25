import type { PoiPrefab } from '@content/pois';
import { POI_PREFABS } from '@content/pois';

/** A layout POI as the story places things by it: its centre and its yaw. */
export type PoiPlace = {
  readonly id: string;
  readonly position: readonly [number, number];
  readonly yawDeg?: number;
};

/**
 * Where a POI's prefab marker is (P17), as an offset from the POI's centre on world axes, with its
 * height above the POI's origin: `[dx, dy, dz]`, or null when the POI has no such marker. The
 * prefab's frame turns with the POI's yaw (three's rotation about +y, as the prefabs are placed).
 */
export type MarkerLookup = (
  poi: PoiPlace,
  marker: string,
) => readonly [number, number, number] | null;

const DEG = Math.PI / 180;

export const prefabMarker: MarkerLookup = (poi, marker) => {
  const prefabs: Readonly<Record<string, PoiPrefab | undefined>> = POI_PREFABS;
  const m = prefabs[poi.id]?.markers[marker];
  if (!m) return null;
  const yaw = (poi.yawDeg ?? 0) * DEG;
  const [lx, ly, lz] = m.position;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return [lx * cos + lz * sin, ly, -lx * sin + lz * cos];
};
