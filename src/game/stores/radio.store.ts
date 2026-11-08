import type { StoreApi } from 'zustand/vanilla';
import { createStore } from 'zustand/vanilla';

/**
 * The radio as the dial shows it (P11.7, ARCHITECTURE §7): coarse values (whole kHz, signal in
 * steps of 5 %), so only visible changes reach React. Published by `radio.item` at ≤ 10 Hz.
 */
export type RadioView = {
  readonly carried: boolean;
  readonly on: boolean;
  readonly raised: boolean;
  readonly freqKhz: number;
  /** The tuned station's strength at the dial (detune included), 0–100 in 5s. */
  readonly signalPct: number;
  readonly antenna: boolean;
  readonly chargePct: number;
  readonly earsCovered: boolean;
};

export type RadioStore = StoreApi<RadioView>;

export const INITIAL_RADIO: RadioView = {
  carried: false,
  on: false,
  raised: false,
  freqKhz: 0,
  signalPct: 0,
  antenna: false,
  chargePct: 100,
  earsCovered: false,
};

export function createRadioStore(): RadioStore {
  return createStore<RadioView>()(() => INITIAL_RADIO);
}

/** True when two views show the same thing. */
export function sameRadioView(a: RadioView, b: RadioView): boolean {
  return (
    a.carried === b.carried &&
    a.on === b.on &&
    a.raised === b.raised &&
    a.freqKhz === b.freqKhz &&
    a.signalPct === b.signalPct &&
    a.antenna === b.antenna &&
    a.chargePct === b.chargePct &&
    a.earsCovered === b.earsCovered
  );
}
