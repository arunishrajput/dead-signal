import { KALAGHAT } from '@content/world/layout';
import type { PlayStores } from '@game/stores/play-stores';
import type { ReactElement } from 'react';
import { useStore } from 'zustand';
import styles from './BholaMap.module.css';
import { hashSeed, pencilRing } from './ink';
import { facingOnSheetDeg } from './projection';
import { SheetBase, SheetWear } from './SheetBase';
import { SheetPlaces } from './SheetPlaces';
import type { SheetArt } from './sheet-art';
import { drawSheetArt, SHEET } from './sheet-art';
import { mapSummary } from './sheet-labels';

export type BholaMapProps = { readonly play: PlayStores };

/** The player's spot: a pencil ring bigger than a found place's, round (0, 0). */
const PLAYER_RING = pencilRing(0, 0, 21, hashSeed('player'), 40);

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
 * pencil for the places found. No arrow: only standing by a known place (`here`) does the player
 * pencil in where they are, with a tick the way they face. Purely visual.
 */
export function BholaMap({ play }: BholaMapProps): ReactElement | null {
  const open = useStore(play.overlay, (s) => s.open?.id === 'map');
  const discovered = useStore(play.map, (s) => s.discovered);
  const here = useStore(play.map, (s) => s.here);
  const player = useStore(play.map, (s) => s.player);
  if (!open) return null;
  const art = sheetArt();
  const mark = here !== null && player !== null ? art.projection.toSheet(player.x, player.z) : null;
  return (
    <div
      className={styles.map}
      role="img"
      aria-label={mapSummary(art.places, discovered, here)}
      data-testid="bhola-map"
    >
      <svg
        viewBox={`0 0 ${SHEET.width} ${SHEET.height}`}
        className={styles.sheet}
        aria-hidden="true"
      >
        <SheetBase art={art} />
        <SheetPlaces art={art} discovered={discovered} />
        {mark && player && (
          <g
            transform={`translate(${mark[0].toFixed(1)} ${mark[1].toFixed(1)}) rotate(${facingOnSheetDeg(player.yawDeg)})`}
            data-testid="map-player"
            data-here={here}
          >
            {/* A pencilled ring and dot where you stand, and a tick the way you face. */}
            <path d={PLAYER_RING} className={styles.player} />
            <circle r="3.5" className={styles.playerDot} />
            <path d="M0 -25 L0 -46 M-6 -38 L0 -47 L6 -38" className={styles.player} />
          </g>
        )}
        <SheetWear art={art} />
      </svg>
    </div>
  );
}
