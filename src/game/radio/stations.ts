import type { Station } from '@content/schemas/radio.schema';
import type { PlacedStation } from './radio-signal';

/**
 * Stations in a level (P11.7): one sent from a POI stands at its centre plus its offset; one
 * without a POI is heard everywhere alike; one whose POI this level hasn't got is left out.
 */
export function placeStations(
  stations: readonly Station[],
  pois: readonly { readonly id: string; readonly position: readonly [number, number] }[],
): (PlacedStation & { readonly station: Station })[] {
  const out: (PlacedStation & { readonly station: Station })[] = [];
  for (const s of stations) {
    let at: { x: number; z: number } | null = null;
    if (s.poi) {
      const poi = pois.find((p) => p.id === s.poi);
      if (!poi) continue;
      at = { x: poi.position[0] + s.offsetM[0], z: poi.position[1] + s.offsetM[1] };
    }
    out.push({
      id: s.id,
      freqKhz: s.freqKhz,
      at,
      clearM: s.clearM,
      rangeM: s.rangeM,
      antennaOnly: s.antennaOnly,
      station: s,
    });
  }
  return out;
}
