/** AudioWorklet processor names and their parameters, shared by the worklet and the main thread. */
export const PROCESSORS = {
  noise: 'ds-noise',
  rain: 'ds-rain',
  drone: 'ds-drone',
  heartbeat: 'ds-heartbeat',
  insects: 'ds-insects',
  frogs: 'ds-frogs',
  water: 'ds-water',
} as const;

/** Messages the main thread sends a processor. */
export type ProcessorMessage =
  | { readonly type: 'dispose' }
  | { readonly type: 'beat'; readonly kind: 'lub' | 'dub'; readonly strength: number };
