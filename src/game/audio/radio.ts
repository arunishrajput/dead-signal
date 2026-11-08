import { AUDIO_TUNING } from '@content/tuning/audio';
import { fillNoise } from '@engine/audio/dsp/noise';
import { createGate } from '@engine/audio/gate';
import type { ProceduralSource } from '@engine/audio/procedural';
import type { RadioChain } from '@engine/audio/radio';
import { createRadioChain } from '@engine/audio/radio';
import type { ScreenFx } from '@game/render/screen-fx';
import type { GameAudioEngine } from './game-audio';
import type { VoiceSystem } from './voice';

/**
 * The radio's audio for the radio item (P11.7): the set and the voice system (programme lines
 * play through it), set by the scene layers once the worklets are in, null before and after.
 */
export type RadioPort = {
  current: { readonly radio: GameRadio; readonly voice: VoiceSystem } | null;
};

/** Seconds of looped white noise for the static when AudioWorklet is missing. */
const FALLBACK_NOISE_S = 2;

export type GameRadio = {
  readonly chain: RadioChain;
  /** The set is switched on (P11 makes it an item; debug until then). */
  readonly switchedOn: boolean;
  setSwitchedOn(on: boolean): void;
  /** A radio line holds the set on while it plays; call the returned release when it ends. */
  hold(): () => void;
  /** A radio line holds the set on now (its tail included). */
  readonly holding: boolean;
  /**
   * Static as a warning (P11.7, GDD §7.3: a creature within 40 m), 0–1: the interference is the
   * louder of this and the screen's static.
   */
  setWarning(amount: number): void;
  /** Follows the screen's static and the warning as interference (heard only while on). */
  update(): void;
  dispose(): void;
};

/**
 * The player's radio (P9.7, GDD §7.3): the AM chain into the voice bus, its static from the
 * procedural noise worklet (with crackle; a looped noise buffer without AudioWorklet). On while
 * switched on or while a radio line plays (plus a short tail); off it is silent: no static, no
 * warnings (GDD §7.3). The screen's radio static is its interference.
 */
export function createGameRadio(deps: {
  readonly engine: GameAudioEngine;
  readonly noise: ProceduralSource | null;
  readonly fx: ScreenFx;
}): GameRadio {
  const { engine, fx } = deps;
  const { context } = engine;
  let fallback: AudioBufferSourceNode | null = null;
  let noiseNode: AudioNode;
  if (deps.noise) {
    noiseNode = deps.noise.node;
  } else {
    const buffer = context.createBuffer(
      1,
      Math.round(FALLBACK_NOISE_S * context.sampleRate),
      context.sampleRate,
    );
    fillNoise(buffer.getChannelData(0), 'white', 7);
    fallback = context.createBufferSource();
    fallback.buffer = buffer;
    fallback.loop = true;
    fallback.start();
    noiseNode = fallback;
  }
  const chain = createRadioChain(
    context,
    noiseNode,
    deps.noise ? deps.noise.param('crackle') : null,
    AUDIO_TUNING.radio,
  );
  // Off, the set is detached (its noise, filters and oscillators aren't rendered).
  const gate = createGate(chain.output, engine.buses.voice, AUDIO_TUNING.radio.smoothingS * 5);
  let switchedOn = false;
  let holds = 0;
  let interference = -1;
  let warning = 0;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const apply = (): void => {
    const on = switchedOn || holds > 0;
    gate.set(on ? 1 : 0);
    chain.setOn(on);
  };

  return {
    chain,
    get switchedOn() {
      return switchedOn;
    },
    get holding() {
      return holds > 0;
    },
    setSwitchedOn: (on) => {
      switchedOn = on;
      apply();
    },
    hold: () => {
      holds += 1;
      apply();
      let released = false;
      return () => {
        if (released) return;
        released = true;
        // Let the static settle under the line's last word before the set goes quiet.
        const timer = setTimeout(() => {
          timers.delete(timer);
          holds -= 1;
          apply();
        }, AUDIO_TUNING.voice.radioTailS * 1000);
        timers.add(timer);
      };
    },
    setWarning: (amount) => {
      warning = Math.min(1, Math.max(0, amount));
    },
    update: () => {
      const s = Math.max(fx.values.static, warning);
      if (Math.abs(s - interference) < 1e-3) return;
      interference = s;
      chain.setInterference(s);
    },
    dispose: () => {
      for (const timer of timers) clearTimeout(timer);
      gate.dispose();
      chain.dispose();
      fallback?.stop();
      fallback?.disconnect();
    },
  };
}
