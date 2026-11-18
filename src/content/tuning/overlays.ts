/**
 * The overlays over play (P11.3b): the jhola, examine and the documents reader stop the world and
 * give the pointer back (PROGRESS Decisions: reading in a storm shouldn't cost game time at 30×);
 * Bhola's map is held in real time, the pointer kept (GDD §11: diegetic).
 */
export const OVERLAY_TUNING = {
  jhola: { pausesWorld: true, cursor: true },
  examine: { pausesWorld: true, cursor: true },
  document: { pausesWorld: true, cursor: true },
  map: { pausesWorld: false, cursor: false },
  // A Deep Sthaan's save (P12.4): choosing a slot stops the world, like the jhola.
  shrine: { pausesWorld: true, cursor: true },
  // Vikram's diary (P15.1): reading it stops the world, like the jhola.
  journal: { pausesWorld: true, cursor: true },
  // A combination lock's wheels (P17.1): turning them stops the world, like the jhola.
  lock: { pausesWorld: true, cursor: true },
} as const satisfies Record<string, { pausesWorld: boolean; cursor: boolean }>;

export type OverlayId = keyof typeof OVERLAY_TUNING;
