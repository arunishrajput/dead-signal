import type { ActionId } from '@content/input/bindings';
import type { RadioItemTuning, Station } from '@content/schemas/radio.schema';
import { AUDIO_TUNING } from '@content/tuning/audio';
import { RADIO_ITEM_TUNING } from '@content/tuning/radio-item';
import { detuneLevel } from '@engine/audio/radio';
import type { Scheduler } from '@engine/core/scheduler';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import type { RadioPort } from '@game/audio/radio';
import type { GameEventBus } from '@game/events';
import { countOf } from '@game/items/inventory';
import type { Hands } from '@game/player/hands';
import type { PlayerPose } from '@game/player/pose';
import type { InventoryStore } from '@game/stores/inventory.store';
import type { OverlayStore } from '@game/stores/overlay.store';
import { closeOverlay } from '@game/stores/overlay.store';
import type { RadioStore, RadioView } from '@game/stores/radio.store';
import { sameRadioView } from '@game/stores/radio.store';
import type { RadioItemState } from './radio-item';
import { createRadioItemState, stepRadioItem } from './radio-item';
import type { PlacedStation } from './radio-signal';
import { proximityStatic, stationStrength, tunedStation } from './radio-signal';

/** Signal changes smaller than this aren't sent to the chain. */
const SIGNAL_EPSILON = 0.005;

export type RadioItemDeps = {
  readonly input: {
    pressed(action: ActionId): boolean;
    held(action: ActionId): boolean;
    released(action: ActionId): boolean;
  };
  readonly pose: PlayerPose;
  readonly events: GameEventBus;
  readonly port: RadioPort;
  readonly stations: readonly (PlacedStation & { readonly station: Station })[];
  readonly store: RadioStore;
  readonly inventory: InventoryStore;
  readonly overlay: OverlayStore;
  readonly hands: Hands;
  /** Covered ears (null: no audio). */
  readonly muffle: ((amount: number, timeConstantS: number) => void) | null;
  /** Where creatures stand for the static (P13 registers them; none yet). */
  readonly staticSources?: () => readonly { readonly x: number; readonly z: number }[];
  readonly tuning?: RadioItemTuning;
  /** The radio's state, when its owner keeps it (GameRoot: it's saved, P12.3). */
  readonly state?: RadioItemState;
  /** Is a station on the air now (P15.6: its `when`; absent: all are)? */
  readonly onAir?: (station: Station) => boolean;
  /** A station's programme was heard through once, tuned in (P15.6: its tale). */
  readonly onHeard?: (station: Station) => void;
};

/**
 * The radio item (P11.7, GDD §7.3–7.4), one `update` system: the radio action (tap: raise or
 * lower; hold: on or off), the wheel and Q/E tuning while raised, the antenna (hold R), the cell
 * (`item:combined` loading the radio refills it; using the radio from the jhola raises it), the
 * set's signal and detune from the tuned station's strength where the player stands and faces,
 * its programme played through the radio while tuned in, the static as a warning from tagged
 * sources, noise while on (8 m pulses), covered ears (hold V: the mix muffled,
 * `player:ears-covered`), `hands.radioRaised` for the player's lean, the dial's store at ≤ 10 Hz.
 * Returns the remover. Debug: `__DS__.radioItem.{tune(khz), power(on), raise(on), setCharge(x),
 * staticAt(x, z), clearStatic()}`, `__DS__.state().radioItem`.
 */
export function registerRadioItem(scheduler: Scheduler, deps: RadioItemDeps): () => void {
  const { input, pose, events, port, stations, store, inventory, overlay, hands } = deps;
  const t = deps.tuning ?? RADIO_ITEM_TUNING;
  const lostKhz = AUDIO_TUNING.radio.lostKhz;
  const s = deps.state ?? createRadioItemState(t);
  const debugSources: { x: number; z: number }[] = [];
  const sources = (): readonly { x: number; z: number }[] => {
    const real = deps.staticSources?.() ?? [];
    return debugSources.length === 0 ? real : [...real, ...debugSources];
  };
  let earsCovered = false;
  let noiseS = 0;
  let publishS = 0;
  let sentSignal = -1;
  let sentDetune = Number.NaN;
  let strength = 0;
  let detuneKhz = lostKhz;
  let warning = 0;
  // The programme: the line playing (its handle and id), whose station, the next line's index,
  // when the last one ended.
  let line: { handle: number; lineId: string; station: string } | null = null;
  let nextLine = 0;
  let quietSinceS = Number.NEGATIVE_INFINITY;
  let current: string | null = null;
  let ownLineEndedS = Number.NEGATIVE_INFINITY;
  // How many of the current station's lines have played through in a row (its whole programme
  // once: heard).
  let heardLines = 0;
  const onAir = deps.onAir
    ? (s: PlacedStation & { readonly station: Station }) => deps.onAir?.(s.station) ?? true
    : undefined;

  const power = (on: boolean, cause: 'player' | 'dead'): void => {
    events.emit('radio:switched', { on, cause });
  };
  const stopLine = (): void => {
    if (line) port.current?.voice.stop(line.handle);
    line = null;
  };

  const unsubscribe = [
    events.on('item:combined', (e) => {
      if (e.loads === 'radio') s.charge = 1;
    }),
    events.on('item:used', (e) => {
      if (e.use !== 'equipRadio') return;
      s.raised = true;
      closeOverlay(overlay);
    }),
  ];

  const publish = (): void => {
    const view: RadioView = {
      carried: countOf(inventory.getState(), 'item:radio') > 0,
      on: s.on,
      raised: s.raised,
      freqKhz: Math.round(s.freqKhz),
      // The needle: the station's strength as the dial passes it.
      signalPct: s.on
        ? Math.round(strength * detuneLevel(detuneKhz, AUDIO_TUNING.radio) * 20) * 5
        : 0,
      antenna: s.antenna,
      chargePct: Math.round(s.charge * 100),
      earsCovered: s.earsCovered,
    };
    if (!sameRadioView(view, store.getState())) store.setState(view);
  };

  const removers = [
    scheduler.register({
      id: 'radio.item',
      phase: 'update',
      order: 30,
      enabled: true,
      update: (ctx, dtS) => {
        const carried = countOf(inventory.getState(), 'item:radio') > 0;
        const notches = (input.pressed('tuneUp') ? 1 : 0) - (input.pressed('tuneDown') ? 1 : 0);
        const sweep = s.raised
          ? (input.held('leanRight') ? 1 : 0) - (input.held('leanLeft') ? 1 : 0)
          : 0;
        const change = stepRadioItem(
          s,
          {
            carried,
            radioPressed: input.pressed('radio'),
            radioHeld: input.held('radio'),
            radioReleased: input.released('radio'),
            notches,
            sweep,
            antennaHeld: input.held('antenna'),
            coverEarsHeld: input.held('coverEars'),
          },
          dtS,
          t,
        );
        hands.radioRaised = s.raised;
        if (change.power) power(change.power === 'on', change.power === 'dead' ? 'dead' : 'player');

        // The dial against the stations, where the player stands and faces.
        const tuned = tunedStation(s.freqKhz, stations, lostKhz, onAir);
        strength = tuned ? stationStrength(tuned.station, pose, s.antenna, t) : 0;
        detuneKhz = tuned ? tuned.detuneKhz : lostKhz;
        warning = proximityStatic(sources(), pose, t.staticRangeM, t.staticPower);
        const audio = port.current;
        if (audio) {
          if (audio.radio.switchedOn !== s.on) audio.radio.setSwitchedOn(s.on);
          // A line sent through the radio from elsewhere (a call, the story: `playVoice` with
          // `radio`) holds the set on and comes in clear, whatever the dial says; the dial's own
          // programme is as strong as the station is here.
          // (Not during our own line's tail: the set holds on a moment after it.)
          const ownTail = ctx.elapsedS - ownLineEndedS < AUDIO_TUNING.voice.radioTailS + 0.1;
          const sent = audio.radio.holding && !line && !ownTail;
          const signal = sent ? 1 : strength;
          const detune = sent ? 0 : detuneKhz;
          if (Math.abs(signal - sentSignal) > SIGNAL_EPSILON) {
            sentSignal = signal;
            audio.radio.chain.setSignal(signal);
          }
          if (detune !== sentDetune) {
            sentDetune = detune;
            audio.radio.chain.setDetune(detune);
          }
          audio.radio.setWarning(warning);
          // The programme: lines in turn while on and tuned to a station that reaches here.
          const station = s.on && tuned && strength > 0 ? tuned.station.station : null;
          if (station?.id !== current) {
            stopLine();
            current = station?.id ?? null;
            if (station) events.emit('radio:tuned', { stationId: station.id });
            nextLine = 0;
            heardLines = 0;
            quietSinceS = Number.NEGATIVE_INFINITY;
          }
          if (line && !audio.voice.active.some((a) => a.radio && a.lineId === line?.lineId)) {
            line = null;
            quietSinceS = ctx.elapsedS;
            ownLineEndedS = ctx.elapsedS;
            heardLines += 1;
            if (station && heardLines === station.programme.lines.length) deps.onHeard?.(station);
          }
          if (station && !line && ctx.elapsedS - quietSinceS >= station.programme.gapS) {
            const lineId = station.programme.lines[nextLine % station.programme.lines.length];
            nextLine += 1;
            const handle = lineId ? audio.voice.playVoice(lineId, { radio: true }) : null;
            if (handle !== null && lineId) line = { handle, lineId, station: station.id };
            else quietSinceS = ctx.elapsedS;
          }
        }

        // Heard while on (GDD §7.4), in pulses like the player's own noise.
        if (s.on) {
          noiseS += dtS;
          const every = 1 / t.noisePulseHz;
          if (noiseS >= every) {
            noiseS -= every;
            events.emit('noise:emitted', {
              pos: { x: pose.x, y: pose.y + 1, z: pose.z },
              radius: t.noiseRadiusM,
              source: 'radio',
            });
          }
        } else {
          noiseS = 0;
        }

        if (s.earsCovered !== earsCovered) {
          earsCovered = s.earsCovered;
          deps.muffle?.(earsCovered ? 1 : 0, t.earsTimeConstantS);
          events.emit('player:ears-covered', { covered: earsCovered });
        }

        publishS += dtS;
        if (publishS >= 1 / t.publishHz) {
          publishS = 0;
          publish();
        }
      },
      dispose: () => {
        stopLine();
        port.current?.radio.setSwitchedOn(false);
        port.current?.radio.setWarning(0);
        if (earsCovered) deps.muffle?.(0, t.earsTimeConstantS);
        hands.radioRaised = false;
      },
    }),
    exposeDebug('radioItem', {
      tune: (khz: number) => {
        s.freqKhz = khz;
      },
      power: (on: boolean) => {
        if (s.on === on) return;
        s.on = on && s.charge > 0;
        if (s.on === on) power(on, 'player');
      },
      raise: (on: boolean) => {
        s.raised = on;
      },
      setCharge: (x: number) => {
        s.charge = Math.min(1, Math.max(0, x));
      },
      staticAt: (x: number, z: number) => debugSources.push({ x, z }),
      clearStatic: () => {
        debugSources.length = 0;
      },
    }),
    exposeDebugState('radioItem', () => {
      const tuned = tunedStation(s.freqKhz, stations, lostKhz, onAir);
      return {
        on: s.on,
        raised: s.raised,
        freqKhz: s.freqKhz,
        antenna: s.antenna,
        charge: s.charge,
        ears: s.earsCovered,
        station: tuned?.station.id ?? null,
        detuneKhz: tuned?.detuneKhz ?? null,
        strength,
        warning,
        line: line?.lineId ?? null,
        audio: port.current !== null,
      };
    }),
  ];
  return () => {
    for (const u of unsubscribe) u();
    for (const remove of removers) remove();
  };
}
