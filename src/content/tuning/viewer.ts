/** Layout of the asset viewer's exhibits (`?level=assets`, P3.4/P3.8). */
export const VIEWER_TUNING = {
  /** Distance between exhibits along the row. */
  spacingM: 2.5,
  /** Texture sets show on a standing panel this wide and tall, its bottom edge this high. */
  panelSizeM: 1.6,
  panelLiftM: 0.2,
} as const;

/** The material-ball demo (`?level=materials`, P3.5b): one ball per TSL node, left to right. */
export const MATERIAL_BALL_TUNING = {
  radiusM: 0.55,
  spacingM: 1.7,
  segments: 64,
  triplanar: { sharpness: 6 },
  grime: { amount: 0.9, scaleM: 0.6, groundM: 0.5 },
  rust: { coverage: 0.55, scaleM: 0.35 },
  peeling: { peeled: 0.45, scaleM: 0.25, edgeShadow: 0.45 },
  moss: { coverage: 0.6, scaleM: 0.4, upBias: 2 },
  wetness: { porosity: 0.8, cycleS: 6 },
  dither: { cycleS: 4 },
} as const;
