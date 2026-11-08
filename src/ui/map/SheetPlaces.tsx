import type { ReactElement } from 'react';
import styles from './BholaMap.module.css';
import { hashSeed, pencilRing, tremor } from './ink';
import { PlaceGlyph } from './PlaceGlyph';
import { DEFAULT_PLACE, SHEET_PLACES } from './places';
import type { SheetArt } from './sheet-art';
import type { LabelText } from './sheet-labels';
import { placeLabels } from './sheet-labels';

export type SheetPlacesProps = {
  readonly art: SheetArt;
  /** The places found (POI ids). */
  readonly discovered: readonly string[];
};

/** The player's quick pencil ring round a found place, sheet units. */
const RING_U = 15;

/** One line written at (x, y) on the sheet, a hand's `deg` off level about its start. */
function lettering(
  x: number,
  y: number,
  line: LabelText,
  deg: number,
  className: string | undefined,
  testId: string,
): ReactElement {
  const lx = (x + line.dx).toFixed(1);
  const ly = (y + line.dy).toFixed(1);
  return (
    <text
      x={lx}
      y={ly}
      textAnchor={line.anchor}
      fontSize={line.fontU}
      transform={`rotate(${deg.toFixed(1)} ${lx} ${ly})`}
      className={className}
      data-testid={testId}
    >
      {line.text}
    </text>
  );
}

/**
 * The places on Bhola's sheet (P11.8, GDD §11): his own inked marks and labels from the start
 * (the places he knew), and the player's pencil as places are found: a quick ring and the name,
 * or, under his Hindi, the English. Undiscovered places he didn't mark aren't there at all.
 */
export function SheetPlaces({ art, discovered }: SheetPlacesProps): ReactElement {
  return (
    <g>
      {art.places.map((p) => {
        const { glyph } = SHEET_PLACES[p.id] ?? DEFAULT_PLACE;
        const lines = placeLabels(p.id);
        const found = discovered.includes(p.id);
        // Bhola's: a glyph and two lines (his ink, then the player's gloss under it).
        const ink = glyph !== null && lines.length === 2 ? lines[0] : undefined;
        const pencil = ink ? lines[1] : lines[0];
        if (!ink && !found) return null;
        const seed = hashSeed(p.id);
        const tilt = tremor(seed, 0.5) * 3;
        return (
          <g key={p.id} data-testid="map-place" data-place={p.id} data-found={found}>
            {glyph !== null && (
              <PlaceGlyph
                glyph={glyph}
                x={p.x}
                y={p.y}
                deg={glyph === 'bridge' ? (art.roadDeg[p.id] ?? 0) : tremor(seed, 1.5) * 5}
              />
            )}
            {ink && lettering(p.x, p.y, ink, tilt, styles.inkLabel, 'map-ink')}
            {found && !ink && (
              <>
                <path d={pencilRing(p.x, p.y, RING_U, seed)} className={styles.pencil} />
                <circle cx={p.x} cy={p.y} r="2.6" className={styles.pencilDot} />
              </>
            )}
            {found &&
              pencil &&
              lettering(
                p.x,
                p.y,
                pencil,
                -tilt * 0.6,
                ink ? styles.pencilGloss : styles.pencilLabel,
                'map-pencil',
              )}
          </g>
        );
      })}
    </g>
  );
}
