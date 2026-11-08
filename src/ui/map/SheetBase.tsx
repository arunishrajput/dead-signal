import { en } from '@content/strings/en';
import type { ReactElement } from 'react';
import { memo } from 'react';
import styles from './BholaMap.module.css';
import { hashSeed, inkPath } from './ink';
import type { SheetArt } from './sheet-art';
import { LABEL_FONT_U } from './sheet-labels';

const FOLD_INK = { stepU: 20, ampU: 1.2, waveU: 120 } as const;
const FOLD_V = inkPath(
  [
    [502, 10],
    [498, 990],
  ],
  hashSeed('fold:v'),
  FOLD_INK,
);
const FOLD_H = inkPath(
  [
    [10, 497],
    [990, 503],
  ],
  hashSeed('fold:h'),
  FOLD_INK,
);
const UNDERLINE = inkPath(
  [
    [752, 116],
    [858, 112],
    [948, 118],
  ],
  hashSeed('heading'),
  { stepU: 6, ampU: 1.8, waveU: 30 },
);

/** The trees' drawn size over their scatter size (small enough to stay texture, not clutter). */
const TREE_SCALE = 1.35;

/** A path from (x, y) through relative [dx, dy] steps scaled by s. */
const walk = (x: number, y: number, s: number, steps: readonly (readonly [number, number])[]) =>
  steps
    .map(
      ([dx, dy], i) =>
        `${i === 0 ? 'M' : 'L'}${(x + dx * s).toFixed(1)} ${(y + dy * s).toFixed(1)}`,
    )
    .join(' ');

/** A pine or deodar: two tiers and a stub of trunk. */
const PINE = [
  [0, -10],
  [-4, -4],
  [-2, -4],
  [-6, 2],
  [6, 2],
  [2, -4],
  [4, -4],
  [0, -10],
] as const;
const pine = (x: number, y: number, s: number): string =>
  `${walk(x, y, s, PINE)} M${x.toFixed(1)} ${(y + 2 * s).toFixed(1)} v${(4 * s).toFixed(1)} `;

/** An oak: a lumpy round crown on a trunk. */
const oak = (x: number, y: number, s: number): string => {
  const r = (3.4 * s).toFixed(1);
  const u = (v: number): string => (v * s).toFixed(1);
  return `M${(x - 5 * s).toFixed(1)} ${y.toFixed(1)} a${r} ${r} 0 0 1 ${u(2)} ${u(-6)} a${r} ${r} 0 0 1 ${u(6)} 0 a${r} ${r} 0 0 1 ${u(2)} ${u(6)} Z M${x.toFixed(1)} ${y.toFixed(1)} v${u(5)} `;
};

const peak = (x: number, y: number, s: number): string =>
  `M${(x - 13 * s).toFixed(1)} ${y.toFixed(1)} L${x.toFixed(1)} ${(y - 15 * s).toFixed(1)} L${(x + 9 * s).toFixed(1)} ${(y - 4 * s).toFixed(1)} L${(x + 14 * s).toFixed(1)} ${(y - 9 * s).toFixed(1)} L${(x + 22 * s).toFixed(1)} ${y.toFixed(1)} M${(x + 2 * s).toFixed(1)} ${(y - 11 * s).toFixed(1)} l${(4 * s).toFixed(1)} ${(6 * s).toFixed(1)} `;

/**
 * The parts of Bhola's sheet that never change (P11.8): worn, folded paper with a chai ring, the
 * bowl's mountains, the ridges' hill humps, the forest's trees, the river and the roads in his
 * blue ballpoint, his heading, north arrow, the way on to the tunnel and his name. Drawn once per
 * open (memoised; the art is computed once per layout).
 */
export const SheetBase = memo(function SheetBase({ art }: { art: SheetArt }): ReactElement {
  const s = en.map.sheet;
  const dhaba = art.places.find((p) => p.id === 'poi:dhaba');
  const trees =
    art.pines.map(([x, y, k]) => pine(x, y, k * TREE_SCALE)).join('') +
    art.oaks.map(([x, y, k]) => oak(x, y, k * TREE_SCALE)).join('');
  const peaks = art.peaks.map(([x, y, k]) => peak(x, y, k)).join('');
  return (
    <>
      <defs>
        <filter id="bm-mottle" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.009" numOctaves="3" seed="19" />
          <feColorMatrix
            type="matrix"
            values="0 0 0 0 0.45  0 0 0 0 0.32  0 0 0 0 0.16  0.7 0 0 0 -0.28"
          />
          <feComposite in2="SourceGraphic" operator="in" />
        </filter>
        <filter id="bm-grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" />
          <feColorMatrix
            type="matrix"
            values="0 0 0 0 0.3  0 0 0 0 0.24  0 0 0 0 0.15  1.1 0 0 0 -0.52"
          />
          <feComposite in2="SourceGraphic" operator="in" />
        </filter>
        <radialGradient id="bm-age" cx="0.5" cy="0.5" r="0.72">
          <stop offset="0.55" stopColor="#7a5a2c" stopOpacity="0" />
          <stop offset="1" stopColor="#6b4a20" stopOpacity="0.45" />
        </radialGradient>
        <clipPath id="bm-paper">
          <path d={art.edge} />
        </clipPath>
      </defs>

      <path d={art.edge} className={styles.paper} />
      <path d={art.edge} filter="url(#bm-mottle)" className={styles.fill} />

      <g clipPath="url(#bm-paper)">
        {/* Folded in four for his shirt pocket. */}
        <path d={FOLD_V} className={styles.foldShade} transform="translate(2 0)" />
        <path d={FOLD_V} className={styles.foldLight} />
        <path d={FOLD_H} className={styles.foldShade} transform="translate(0 2)" />
        <path d={FOLD_H} className={styles.foldLight} />
        {/* A glass of chai set down on it. */}
        <circle cx="792" cy="622" r="50" className={styles.stain} />
        <path d="M 748 600 A 50 50 0 0 1 822 584" className={styles.stainEdge} />

        <path d={peaks} className={styles.inkLight} />
        <path d={art.ridges} className={styles.inkLight} />
        <path d={trees} className={styles.inkTree} />

        <path d={art.river} className={styles.riverBank} />
        <path d={art.river} className={styles.riverWater} />
        {art.roads.map((r) =>
          r.kind === 'highway' ? (
            <g key={r.id}>
              <path d={r.d} className={styles.highwayEdge} />
              <path d={r.d} className={styles.highwayFill} />
            </g>
          ) : (
            <path key={r.id} d={r.d} className={styles[`road-${r.kind}`]} />
          ),
        )}
      </g>

      <text
        className={styles.inkLabel}
        fontSize={LABEL_FONT_U.river}
        transform={`translate(${art.riverLabel.x.toFixed(1)} ${art.riverLabel.y.toFixed(1)}) rotate(${art.riverLabel.deg.toFixed(1)})`}
      >
        {s.river}
      </text>

      <text x="850" y="96" className={styles.heading}>
        {s.heading}
      </text>
      <path d={UNDERLINE} className={styles.ink} />

      <g transform="translate(84 900)">
        <path d="M0 40 V-34 M-9 -18 L0 -36 L9 -18" className={styles.ink} />
        <text x="0" y="-46" className={styles.inkNorth}>
          {s.north}
        </text>
      </g>

      {dhaba && (
        <g transform={`translate(${dhaba.x.toFixed(1)} ${dhaba.y.toFixed(1)})`}>
          <path d="M16 14 L46 44 M38 42 L47 45 L44 36" className={styles.inkDashed} />
          <text x="40" y="70" className={styles.inkSmall}>
            {s.tunnel}
          </text>
        </g>
      )}

      <text x="372" y="960" className={styles.signature}>
        {s.signature}
      </text>
    </>
  );
});

/** Age and grain over the whole sheet, the ink and pencil included (drawn last). */
export const SheetWear = memo(function SheetWear({ art }: { art: SheetArt }): ReactElement {
  return (
    <>
      <path d={art.edge} fill="url(#bm-age)" className={styles.fill} />
      <path d={art.edge} filter="url(#bm-grain)" className={styles.fill} />
      <path d={art.edge} className={styles.paperEdge} />
    </>
  );
});
