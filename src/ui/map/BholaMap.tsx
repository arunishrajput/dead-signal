import { en } from '@content/strings/en';
import { KALAGHAT } from '@content/world/layout';
import type { PlayStores } from '@game/stores/play-stores';
import type { ReactElement } from 'react';
import { useStore } from 'zustand';
import styles from './BholaMap.module.css';
import { SheetBase, SheetWear } from './SheetBase';
import { SheetPlaces } from './SheetPlaces';
import type { SheetArt } from './sheet-art';
import { drawSheetArt, SHEET } from './sheet-art';

export type BholaMapProps = { readonly play: PlayStores };

let cachedArt: SheetArt | null = null;
/** The sheet's fixed drawing, made the first time the map opens (the layout never changes). */
function sheetArt(): SheetArt {
  cachedArt ??= drawSheetArt(KALAGHAT);
  return cachedArt;
}

/**
 * Bhola's hand-drawn map (P11.8, GDD §11): shown while `play.overlay` has the map open, held in
 * real time over the live world (the game keeps the pointer: the sheet takes none). Ink on worn
 * paper, the valley as the player sees it, Bhola's labels for the places he knew and the player's
 * pencil for the places found. Purely visual.
 */
export function BholaMap({ play }: BholaMapProps): ReactElement | null {
  const open = useStore(play.overlay, (s) => s.open?.id === 'map');
  const discovered = useStore(play.map, (s) => s.discovered);
  if (!open) return null;
  const art = sheetArt();
  return (
    <div className={styles.map} role="img" aria-label={en.map.title} data-testid="bhola-map">
      <svg
        viewBox={`0 0 ${SHEET.width} ${SHEET.height}`}
        className={styles.sheet}
        aria-hidden="true"
      >
        <SheetBase art={art} />
        <SheetPlaces art={art} discovered={discovered} />
        <SheetWear art={art} />
      </svg>
    </div>
  );
}
