import type { RadioItemTuning } from '@content/schemas/radio.schema';
import { tuneDial } from './radio-signal';

/**
 * The radio as the player holds it (P11.7, GDD §7.3): on or off, raised into view (its dial and
 * needle readable, Q/E and the wheel tune) or at the hip, the dial, the cell's charge, the antenna
 * (hold R while raised), and covered ears (hold V; nothing to do with the set, but the same
 * hands). Mutable: owned by the radio system.
 */
export type RadioItemState = {
  on: boolean;
  raised: boolean;
  freqKhz: number;
  /** The cell, 0 (dead) … 1. */
  charge: number;
  antenna: boolean;
  earsCovered: boolean;
  /** How long the radio action has been held this press, and whether that hold already fired. */
  holdS: number;
  holdFired: boolean;
};

export function createRadioItemState(t: RadioItemTuning): RadioItemState {
  return {
    on: false,
    raised: false,
    freqKhz: t.band.startKhz,
    charge: 1,
    antenna: false,
    earsCovered: false,
    holdS: 0,
    holdFired: false,
  };
}

/** This frame's input for the radio. */
export type RadioItemInput = {
  /** The radio is carried (in hand). */
  readonly carried: boolean;
  readonly radioPressed: boolean;
  readonly radioHeld: boolean;
  readonly radioReleased: boolean;
  /** Wheel notches (+ up the dial). */
  readonly notches: number;
  /** Q/E held: −1, 0 or +1 (a sweep). */
  readonly sweep: number;
  readonly antennaHeld: boolean;
  readonly coverEarsHeld: boolean;
};

/** What changed this step that others hear about. */
export type RadioItemChange = { power: 'on' | 'off' | 'dead' | null };

/**
 * One step (pure apart from mutating `s`): a tap of the radio action raises or lowers the set; a
 * hold of `powerHoldS` switches it on or off (once per hold; a dead cell won't switch on). Raised,
 * the wheel steps the dial by channels and Q/E sweep it; the antenna stands only while raised and
 * on. A set that's on drains its cell over `cellS` and dies at 0. Without the radio carried it's
 * off and lowered.
 */
/**
 * The Signal takes the set at midnight (the broadcast): tuned to it and on, its cells woken to at
 * least `minCharge` (P18.6: the riddle needs the set on, and a flat one soft-locked the night).
 */
export function wakeForSignal(s: RadioItemState, khz: number, minCharge: number): void {
  s.charge = Math.max(s.charge, minCharge);
  s.freqKhz = khz;
  s.on = true;
}

export function stepRadioItem(
  s: RadioItemState,
  input: RadioItemInput,
  dtS: number,
  t: RadioItemTuning,
): RadioItemChange {
  const change: RadioItemChange = { power: null };
  s.earsCovered = input.coverEarsHeld;
  if (!input.carried) {
    if (s.on) change.power = 'off';
    s.on = false;
    s.raised = false;
    s.antenna = false;
    s.holdS = 0;
    return change;
  }
  if (input.radioPressed) {
    s.holdS = 0;
    s.holdFired = false;
  }
  if (input.radioHeld && !s.holdFired) {
    s.holdS += dtS;
    if (s.holdS >= t.powerHoldS) {
      s.holdFired = true;
      if (s.on) {
        s.on = false;
        change.power = 'off';
      } else if (s.charge > 0) {
        s.on = true;
        change.power = 'on';
      }
    }
  }
  if (input.radioReleased) {
    if (!s.holdFired) s.raised = !s.raised;
    s.holdS = 0;
    s.holdFired = false;
  }
  if (s.raised) {
    const khz = input.notches * t.band.stepKhz + input.sweep * t.sweepKhzPerS * dtS;
    if (khz !== 0) s.freqKhz = tuneDial(s.freqKhz, khz, t.band);
  }
  s.antenna = s.raised && s.on && input.antennaHeld;
  if (s.on) {
    s.charge = Math.max(0, s.charge - dtS / t.cellS);
    if (s.charge === 0) {
      s.on = false;
      s.antenna = false;
      change.power = 'dead';
    }
  }
  return change;
}
