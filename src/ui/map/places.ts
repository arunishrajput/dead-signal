/**
 * How each place sits on Bhola's sheet (P11.8): presentation only (where its label goes, what he
 * drew there), keyed by POI id; the words are `en.map.places`. Bhola inked the places he knew
 * (GDD §6.2: his dhaba, the bazaar, the mandir, the bridge, the tower); the rest the player
 * pencils in as they're found.
 */
export type PlaceGlyph = 'hut' | 'shops' | 'temple' | 'bridge' | 'mast';

export type LabelSpot = {
  /** From the place's point on the sheet, sheet units (y down). */
  readonly dx: number;
  readonly dy: number;
  readonly anchor: 'start' | 'middle' | 'end';
  /** Where the player's pencilled gloss goes under Bhola's ink label (from the label). */
  readonly glossDy: number;
};

export type SheetPlace = {
  /** Bhola's own mark and label in ink (shown from the start); null: the player's pencil only. */
  readonly glyph: PlaceGlyph | null;
  readonly label: LabelSpot;
};

const at = (dx: number, dy: number, anchor: LabelSpot['anchor'], glossDy = 26): LabelSpot => ({
  dx,
  dy,
  anchor,
  glossDy,
});

// The town's four places sit within 40 units of each other: their labels fan out round it.
export const SHEET_PLACES: Readonly<Record<string, SheetPlace>> = {
  // The highway comes in from the left and the tunnel's arrow leaves bottom right: stack above.
  'poi:dhaba': { glyph: 'hut', label: at(-4, -56, 'middle', 24) },
  'poi:bazaar': { glyph: 'shops', label: at(20, 34, 'start') },
  'poi:post-exchange': { glyph: null, label: at(-18, 20, 'end') },
  'poi:talkies': { glyph: null, label: at(18, 8, 'start') },
  'poi:bus-stand': { glyph: null, label: at(-18, 0, 'end') },
  'poi:phc-hostel': { glyph: null, label: at(22, 9, 'start') },
  'poi:mandir': { glyph: 'temple', label: at(24, 12, 'start') },
  'poi:haveli': { glyph: null, label: at(20, -10, 'start') },
  'poi:baoli': { glyph: null, label: at(16, 40, 'start') },
  'poi:iron-bridge': { glyph: 'bridge', label: at(-26, -14, 'end') },
  'poi:kaal-ghat': { glyph: null, label: at(-20, 8, 'end') },
  'poi:relay-station': { glyph: 'mast', label: at(26, -8, 'start', 24) },
  'poi:staff-quarters': { glyph: null, label: at(-22, 9, 'end') },
  'poi:terraces': { glyph: null, label: at(0, 36, 'middle') },
  'poi:landslide-scar': { glyph: null, label: at(0, 38, 'middle') },
  // The Deep Sthaan shrines (P12.4): only the player's pencil, on the uphill side of the road.
  'poi:sthaan-highway': { glyph: null, label: at(-12, -12, 'end') },
  'poi:sthaan-ghat': { glyph: null, label: at(12, 16, 'start') },
  'poi:sthaan-ridge': { glyph: null, label: at(-14, 4, 'end') },
  'poi:sthaan-junction': { glyph: null, label: at(14, 16, 'start') },
  'poi:sthaan-midway': { glyph: null, label: at(-12, -12, 'end') },
  'poi:sthaan-phc-lane': { glyph: null, label: at(0, -14, 'middle') },
  'poi:sthaan-haveli-drive': { glyph: null, label: at(0, -14, 'middle') },
  'poi:sthaan-relay-gate': { glyph: null, label: at(-14, 10, 'end') },
  // P16.1: where the drive ended, along the highway from the dhaba.
  'poi:barricade': { glyph: null, label: at(0, 30, 'middle') },
  'poi:shortcut': { glyph: null, label: at(-16, 4, 'end') },
};

/** A place the sheet doesn't know: pencilled with its label below. */
export const DEFAULT_PLACE: SheetPlace = { glyph: null, label: at(0, 34, 'middle') };
