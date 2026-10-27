import { ReverbSchema } from '../schemas/reverb.schema';

/** A stepwell's flutter: ten reflections between narrow stone walls, 21 ms apart, fading. */
const FLUTTER = Array.from({ length: 10 }, (_, k) => ({
  delayS: 0.021 * (k + 1),
  gain: 0.5 * 0.82 ** k,
  pan: k % 2 === 0 ? -0.3 : 0.3,
}));

/**
 * Kalaghat's acoustics (P9.6, GDD §12 "indoor reverb"): generated impulse responses per space
 * (`engine/audio/dsp/impulse.ts`) and where each applies. Outdoors follows the ambience zone: the
 * deodar forest's close, damped scatter off trunks; the open slopes' slow echoes off the hills; the
 * bazaar's lanes slapping back. Inside, rooms. Wet levels are the return into the master.
 */
export const REVERB = ReverbSchema.parse({
  spaces: {
    open: {
      impulse: {
        lengthS: 1,
        decayS: 0.7,
        predelayS: 0.02,
        brightHz: 2500,
        darkHz: 600,
        tail: 0.3,
        reflections: [{ delayS: 0.045, gain: 0.25, pan: 0.3 }],
        smearS: 0.004,
      },
      wet: 0.04,
    },
    forest: {
      impulse: {
        lengthS: 1.8,
        decayS: 1.4,
        predelayS: 0.008,
        brightHz: 2600,
        darkHz: 500,
        tail: 0.9,
        reflections: [
          { delayS: 0.011, gain: 0.3, pan: -0.5 },
          { delayS: 0.017, gain: 0.25, pan: 0.6 },
          { delayS: 0.026, gain: 0.22, pan: -0.2 },
          { delayS: 0.034, gain: 0.2, pan: 0.4 },
          { delayS: 0.048, gain: 0.18, pan: -0.7 },
          { delayS: 0.061, gain: 0.15, pan: 0.2 },
          { delayS: 0.083, gain: 0.12, pan: 0.7 },
          { delayS: 0.11, gain: 0.1, pan: -0.4 },
        ],
        smearS: 0.006,
      },
      wet: 0.14,
    },
    valley: {
      impulse: {
        // 2.6 s, not the RT60's full 60 dB plus the last echo: a 3.4 s impulse cost twice the
        // others to convolve (P9.9b, Chromium).
        lengthS: 2.6,
        decayS: 2.4,
        predelayS: 0.04,
        brightHz: 1800,
        darkHz: 350,
        tail: 0.35,
        // Echoes off the valley's walls.
        reflections: [
          { delayS: 0.36, gain: 0.4, pan: -0.6 },
          { delayS: 0.58, gain: 0.28, pan: 0.55 },
          { delayS: 0.94, gain: 0.18, pan: -0.2 },
          { delayS: 1.4, gain: 0.1, pan: 0.3 },
        ],
        smearS: 0.03,
      },
      wet: 0.16,
    },
    town: {
      impulse: {
        lengthS: 1.6,
        decayS: 1,
        predelayS: 0.006,
        brightHz: 4500,
        darkHz: 1000,
        tail: 0.6,
        reflections: [
          { delayS: 0.012, gain: 0.5, pan: -0.7 },
          { delayS: 0.019, gain: 0.45, pan: 0.7 },
          { delayS: 0.031, gain: 0.3, pan: -0.3 },
          { delayS: 0.047, gain: 0.28, pan: 0.5 },
          { delayS: 0.072, gain: 0.2, pan: -0.5 },
          { delayS: 0.1, gain: 0.12, pan: 0.2 },
        ],
        smearS: 0.003,
      },
      wet: 0.18,
    },
    room: {
      impulse: {
        lengthS: 0.9,
        decayS: 0.5,
        predelayS: 0.003,
        brightHz: 5000,
        darkHz: 1600,
        tail: 0.9,
        reflections: [
          { delayS: 0.004, gain: 0.6, pan: -0.5 },
          { delayS: 0.006, gain: 0.55, pan: 0.6 },
          { delayS: 0.009, gain: 0.45, pan: 0.1 },
          { delayS: 0.013, gain: 0.4, pan: -0.8 },
          { delayS: 0.017, gain: 0.35, pan: 0.8 },
          { delayS: 0.022, gain: 0.3, pan: -0.2 },
        ],
        smearS: 0.0015,
      },
      wet: 0.32,
    },
    hall: {
      impulse: {
        lengthS: 2.6,
        decayS: 1.9,
        predelayS: 0.014,
        brightHz: 4200,
        darkHz: 1200,
        tail: 1,
        reflections: [
          { delayS: 0.014, gain: 0.45, pan: -0.6 },
          { delayS: 0.021, gain: 0.4, pan: 0.6 },
          { delayS: 0.032, gain: 0.32, pan: 0 },
          { delayS: 0.046, gain: 0.25, pan: -0.4 },
          { delayS: 0.061, gain: 0.2, pan: 0.5 },
        ],
        smearS: 0.003,
      },
      wet: 0.28,
    },
    stepwell: {
      impulse: {
        lengthS: 2.6,
        decayS: 2.3,
        predelayS: 0.005,
        brightHz: 6500,
        darkHz: 2200,
        tail: 0.8,
        reflections: FLUTTER,
        smearS: 0.001,
      },
      wet: 0.35,
    },
  },
  zones: {
    forest: 'forest',
    grove: 'forest',
    meadow: 'valley',
    terraces: 'valley',
    scar: 'valley',
    river: 'valley',
    town: 'town',
    interior: 'room',
  },
  fallback: 'open',
  volumes: {
    // The greybox's dark room (`content/levels/greybox.ts`): walls 14.1–20.3 × −10.3–−4.1.
    'level:greybox': [
      { id: 'dark-room', space: 'room', min: [14.1, 0, -10.3], max: [20.3, 3.1, -4.1], fadeM: 0.5 },
    ],
    // Bhola's dhaba, behind its sign at the junction (a placeholder box until P10 builds the dhaba
    // and registers its interiors).
    'world:kalaghat': [
      { id: 'dhaba', space: 'room', min: [-861, 42, -706], max: [-850, 47, -697], fadeM: 1 },
    ],
  },
  sends: { sfx: 0.7, voice: 0.5 },
  oneShotSend: 0.6,
  crossfadeS: 1.2,
  margin: 0.1,
  tickHz: 5,
});
