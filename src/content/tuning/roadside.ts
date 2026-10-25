/**
 * Roadside furniture along the open world's roads (P5.7, `game/world/roadside.ts`): an LT power
 * line on concrete poles with sagging wires, W-beam crash barriers where the ground falls away,
 * and the signboards' looks. Where signs and vehicles stand is authored in
 * `content/world/roadside.ts`. Lengths in metres.
 */
export type Vec3 = readonly [number, number, number];

export type RoadsideTuning = {
  readonly poles: {
    /** The pole model (`scripts/blender/electric-pole.py`: 8 m, a 1.4 m crossarm, 3 pins). */
    readonly asset: 'mdl/electric-pole-01';
    /** Roads that carry the line, and on which side (1 right of travel, −1 left). */
    readonly roads: Readonly<Record<string, { readonly side: 1 | -1 }>>;
    readonly spacingM: number;
    /** Out from the road's shoulder edge. */
    readonly offsetM: number;
    /** No pole where its foot is further than this above or below the road's edge. */
    readonly maxStepM: number;
    /** A line breaks where two poles end up further apart than this (skipped poles). */
    readonly maxSpanM: number;
    /** Wire grooves on the insulators, in the model's frame (+x along the crossarm). */
    readonly attach: readonly Vec3[];
    readonly collider: { readonly radiusM: number; readonly heightM: number };
  };
  readonly wires: {
    /** Sag at mid-span as a share of the span. */
    readonly sag: number;
    readonly segments: number;
    readonly radiusM: number;
    /** Far wires stay this many radians of view wide (about a pixel), so they never vanish. */
    readonly minAngle: number;
    readonly color: string;
  };
  readonly barriers: {
    readonly roads: readonly string[];
    /** Outward from the paved edge, where the barrier stands. */
    readonly offsetM: number;
    /**
     * A barrier stands where the ground `lookM` beyond its line lies `dropM` below it on the
     * valley side (dropping `valleyM` more than across the road), or `cliffM` below it anywhere.
     * An ordinary embankment, falling alike on both sides, gets none.
     */
    readonly dropM: number;
    readonly valleyM: number;
    readonly cliffM: number;
    readonly lookM: number;
    readonly stepM: number;
    readonly minRunM: number;
    readonly extendM: number;
    readonly postSpacingM: number;
    /** The W-beam: its centre height above the ground, its height and its depth. */
    readonly rail: {
      readonly heightM: number;
      readonly sizeM: number;
      readonly depthM: number;
    };
    readonly post: { readonly widthM: number; readonly heightM: number };
    readonly color: string;
    readonly rust: string;
  };
  readonly signs: {
    /** Atlas cell size per metre of board (pixels). */
    readonly pxPerM: number;
    readonly atlasPx: number;
    readonly post: { readonly widthM: number; readonly color: string };
    readonly boardDepthM: number;
  };
  readonly colliders: {
    /** Boards and barriers count as tin underfoot, posts and poles as stone. */
    readonly metal: 'tin';
  };
};

export const ROADSIDE_TUNING: RoadsideTuning = {
  poles: {
    asset: 'mdl/electric-pole-01',
    roads: {
      'road:highway': { side: -1 },
      'road:ridge-service': { side: 1 },
      'road:ghat-road': { side: 1 },
    },
    spacingM: 38,
    offsetM: 1.2,
    maxStepM: 2.5,
    maxSpanM: 80,
    // electric-pole.py: pins at x = −0.6, 0, 0.6 on the arm (Blender y 0.10 → glTF z −0.10),
    // grooves 0.225 m above the arm at 8 − 0.35; the top pin's groove 0.195 m above the tip.
    attach: [
      [-0.6, 7.875, -0.1],
      [0, 7.875, -0.1],
      [0.6, 7.875, -0.1],
      [0, 8.195, 0],
    ],
    collider: { radiusM: 0.12, heightM: 8 },
  },
  wires: {
    sag: 0.03,
    segments: 14,
    radiusM: 0.007,
    minAngle: 0.0009,
    color: '#1b1a18',
  },
  barriers: {
    roads: ['road:highway', 'road:ghat-road', 'road:ridge-service'],
    offsetM: 0.9,
    dropM: 1.2,
    valleyM: 0.6,
    cliffM: 3.5,
    lookM: 3.5,
    stepM: 2,
    minRunM: 14,
    extendM: 6,
    postSpacingM: 2,
    rail: { heightM: 0.55, sizeM: 0.31, depthM: 0.08 },
    post: { widthM: 0.12, heightM: 0.72 },
    color: '#9a9c98',
    rust: '#6b4528',
  },
  signs: {
    pxPerM: 220,
    atlasPx: 2048,
    post: { widthM: 0.07, color: '#d8d5cc' },
    boardDepthM: 0.04,
  },
  colliders: { metal: 'tin' },
};
