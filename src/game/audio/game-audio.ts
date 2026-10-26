import type { AudioBusId } from '@content/tuning/audio';
import { AUDIO_BUSES, AUDIO_TUNING } from '@content/tuning/audio';
import type { AudioEngine } from '@engine/audio/engine';
import { createAudioEngine, rampParam } from '@engine/audio/engine';
import type { Spectrum } from '@engine/audio/meter';
import { createSpectrum } from '@engine/audio/meter';
import { log } from '@engine/core/log';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { registerDebugFolder } from '@engine/debug/panel';
import type { Flow } from '@game/stores/flow';
import { isSimulating } from '@game/stores/flow';
import type { FlowStore } from '@game/stores/flow.store';
import type { Settings, SettingsStore } from '@game/stores/settings.store';

const audioLog = log.logger('audio');

export type GameAudioEngine = AudioEngine<AudioBusId>;

/** The running game's audio (one per GameRoot). */
export type GameAudio = {
  readonly engine: GameAudioEngine;
  dispose(): void;
};

/** The volume settings that map one-to-one onto buses (the `ui` bus follows the master only). */
const VOLUME_BUSES = ['music', 'ambience', 'sfx', 'voice'] as const satisfies readonly AudioBusId[];

type Volume = Settings['volume'];

const sameVolume = (a: Volume, b: Volume): boolean =>
  a.master === b.master && VOLUME_BUSES.every((bus) => a[bus] === b[bus]);

/**
 * Creates the engine with the game's buses and tuning (P9.1), binds the volume settings, and runs
 * the context only while the game simulates (`playing`): loading, pause and menus fade it out and
 * suspend it. Null when Web Audio is unavailable: the game then runs silent.
 * Debug: `__DS__.audio.{engine, tone(on), meter(bus), spectrum(bus, fromHz, toHz)}`,
 * `__DS__.state().audio`, the Audio folder.
 */
export function createGameAudio(deps: {
  readonly settings: SettingsStore;
  readonly flow: FlowStore;
}): GameAudio | null {
  const { settings, flow } = deps;
  let engine: GameAudioEngine;
  try {
    engine = createAudioEngine<AudioBusId>({ buses: AUDIO_BUSES, ...AUDIO_TUNING });
  } catch (error) {
    audioLog.warn('Web Audio unavailable: the game runs silent', error);
    return null;
  }

  const applyVolume = (v: Volume): void => {
    engine.setVolume('master', v.master);
    for (const bus of VOLUME_BUSES) engine.setVolume(bus, v[bus]);
  };
  applyVolume(settings.getState().volume);
  const applyFlow = (state: Flow): void => engine.setPaused(!isSimulating(state.state));
  applyFlow(flow.getState());

  // Debug: a steady sine on the sfx bus (levels, pause fades), faded in and out.
  let tone: { readonly osc: OscillatorNode; readonly gain: GainNode } | null = null;
  const setTone = (on: boolean): void => {
    const { context } = engine;
    const { hz, gain: level } = AUDIO_TUNING.debugTone;
    if (on && !tone) {
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.frequency.value = hz;
      gain.gain.value = 0;
      osc.connect(gain).connect(engine.buses.sfx);
      osc.start();
      rampParam(gain.gain, level, context.currentTime, AUDIO_TUNING.stopFadeS);
      tone = { osc, gain };
    } else if (!on && tone) {
      const { osc, gain } = tone;
      const stopS = context.currentTime + AUDIO_TUNING.stopFadeS;
      rampParam(gain.gain, 0, context.currentTime, AUDIO_TUNING.stopFadeS);
      osc.stop(stopS);
      osc.onended = () => gain.disconnect();
      tone = null;
    }
  };

  // Debug: per-bus spectra, made on first use and kept (an analyser fan-out costs little).
  const spectra = new Map<AudioBusId, Spectrum>();
  const spectrum = (bus: AudioBusId, fromHz: number, toHz: number): number => {
    let s = spectra.get(bus);
    if (!s) {
      s = createSpectrum(engine.context, engine.buses[bus]);
      spectra.set(bus, s);
    }
    return s.band(fromHz, toHz);
  };

  const removers = [
    settings.subscribe((next, prev) => {
      if (!sameVolume(next.volume, prev.volume)) applyVolume(next.volume);
    }),
    flow.subscribe(applyFlow),
    exposeDebug('audio', {
      engine,
      tone: setTone,
      meter: (target: AudioBusId | 'output') => engine.meter(target),
      spectrum,
    }),
    exposeDebugState('audio', () => ({
      context: engine.context.state,
      active: engine.active,
      unlocked: engine.unlocked,
      voices: engine.voiceCount,
      stats: engine.stats,
      sampleRateHz: engine.context.sampleRate,
      tone: tone !== null,
    })),
    registerDebugFolder('Audio', {
      tone: { kind: 'toggle', get: () => tone !== null, set: setTone },
    }),
  ];

  return {
    engine,
    dispose: () => {
      for (const remove of removers) remove();
      for (const s of spectra.values()) s.dispose();
      setTone(false);
      engine.dispose();
    },
  };
}
