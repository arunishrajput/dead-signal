import type { ReactElement } from 'react';
import styles from './BholaMap.module.css';
import type { PlaceGlyph as Glyph } from './places';

/** Bhola's little drawings, about 30 units across round (0, 0), in his pen. */
const GLYPHS: Readonly<Record<Glyph, string>> = {
  // His dhaba: a hut under a pitched tin roof, a door, steam off the kettle.
  hut: 'M-12 7 V-5 L0 -15 L12 -5 V7 Z M-15 -3 L0 -17 L15 -3 M-3 7 V0 H3 V7 M17 -14 q3 -4 0 -8 q-3 -4 0 -8',
  // The bazaar: shop-houses either side of the street.
  shops:
    'M-15 -12 h9 v9 h-9 Z M-4 -12 h8 v9 h-8 Z M6 -12 h9 v9 h-9 Z M-15 3 h9 v9 h-9 Z M6 3 h9 v9 h-9 Z',
  // The mandir: a stepped spire on its plinth, a flag on top.
  temple:
    'M-11 9 H11 V3 H-11 Z M-8 3 Q-8 -9 0 -18 Q8 -9 8 3 M-4 3 V-3 H4 V3 M0 -18 V-27 L8 -24 L0 -21',
  // The bridge, drawn along the road: two rails, flared at the ends.
  bridge: 'M-14 -5 H14 M-14 5 H14 M-19 -10 L-14 -5 M14 -5 L19 -10 M-19 10 L-14 5 M14 5 L19 10',
  // The tower: a lattice mast, its light, the signal off it.
  mast: 'M-9 11 L0 -26 L9 11 M-6.5 1 H6.5 M-4 -8 H4 M-7.5 6 L5 -4 M7.5 6 L-5 -4 M6 -31 q5 5 0 10 M10 -35 q8 9 0 18 M-6 -31 q-5 5 0 10 M-10 -35 q-8 9 0 18',
};

export type PlaceGlyphProps = {
  readonly glyph: Glyph;
  readonly x: number;
  readonly y: number;
  /** Turned (degrees): a bridge along its road, the rest a little off true, by hand. */
  readonly deg: number;
};

/** One of Bhola's place drawings in ink (P11.8). */
export function PlaceGlyph({ glyph, x, y, deg }: PlaceGlyphProps): ReactElement {
  return (
    <path
      d={GLYPHS[glyph]}
      transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${deg.toFixed(1)})`}
      className={styles.inkGlyph}
    />
  );
}
