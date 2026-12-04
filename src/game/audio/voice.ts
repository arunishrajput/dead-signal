import { VOICE_LINES } from '@content/audio/voice-lines';
import type { VoiceLineDef } from '@content/schemas/voice.schema';
import { en } from '@content/strings/en';
import type { AudioBusId } from '@content/tuning/audio';
import { AUDIO_TUNING } from '@content/tuning/audio';
import type { Voice } from '@engine/audio/engine';
import type { Emitter, SpatialAudio, Vec3Like } from '@engine/audio/spatial';
import { log } from '@engine/core/log';
import type { SubtitleCue, SubtitlesStore } from '@game/stores/subtitles.store';
import type { GameAudioEngine } from './game-audio';
import { placeholderSamples } from './placeholder-voice';
import type { GameRadio } from './radio';
import type { SoundBank } from './sound-bank';

const audioLog = log.logger('audio');

export type PlayVoiceOptions = {
  /** Through the radio (the AM chain), with its static; default: clean. */
  readonly radio?: boolean;
  /** From a place in the world (a spatial emitter); default: close, non-spatial. */
  readonly position?: Vec3Like;
};

/**
 * The recordings to release (P17 close): `kept` holds each decoded recording's length, least
 * recently played first; past `capS` in all, the oldest go, skipping any still `busy` (playing).
 */
export function voiceReleases(
  kept: ReadonlyMap<string, number>,
  capS: number,
  busy: (asset: string) => boolean,
): string[] {
  let total = 0;
  for (const s of kept.values()) total += s;
  const out: string[] = [];
  for (const [asset, s] of kept) {
    if (total <= capS) break;
    if (busy(asset)) continue;
    out.push(asset);
    total -= s;
  }
  return out;
}

type Playing = {
  readonly handle: number;
  readonly def: VoiceLineDef;
  readonly radio: boolean;
  /** Context time the line starts at (set when its sound starts). */
  startedS: number;
  /** When its subtitles are gone, s from its start (cues, or the sound's length + linger). */
  endS: number;
  voice: Voice | null;
  emitter: Emitter<AudioBusId> | null;
  release: (() => void) | null;
  /** The sound has ended (its last cue may still be showing). */
  ended: boolean;
  /** Counted among the lines speaking (the music and ambience duck under them). */
  speaking: boolean;
};

/** The cues showing `t` s into a line (pure). */
export function cuesAt(def: VoiceLineDef, t: number): VoiceLineDef['cues'] {
  return def.cues.filter((c) => t >= c.fromS && t < c.untilS);
}

/** When the line's last cue is gone, s from its start (0: a whole-line subtitle, timed by its sound). */
export function lineEndS(def: VoiceLineDef): number {
  let end = 0;
  for (const c of def.cues) end = Math.max(end, c.untilS);
  return end;
}

/** The subtitle texts showing `t` s into a line playing `endS` long (pure, P15.8b). */
export function subtitlesAt(def: VoiceLineDef, t: number, endS: number): string[] {
  if (def.cues.length > 0) {
    return cuesAt(def, t).map((c) => en.subtitles.lines[c.text as keyof typeof en.subtitles.lines]);
  }
  return def.subtitle && t >= 0 && t < endS ? [def.subtitle] : [];
}

export type VoiceSystem = {
  /**
   * Plays a line (P9.7: `playVoice(lineId, { radio?, position? })`), returning a handle, or null
   * for an unknown line. A line whose recording hasn't loaded yet starts when it has.
   */
  playVoice(lineId: string, options?: PlayVoiceOptions): number | null;
  stop(handle: number): void;
  /** Lines playing or still subtitled. */
  readonly active: readonly { readonly lineId: string; readonly radio: boolean }[];
  /** Publishes the subtitles on cue changes (a throttled system). */
  update(): void;
  dispose(): void;
};

/**
 * The voice and subtitles API (P9.7): lines from `content/audio/voice-lines.ts`, recordings from
 * the sound bank (decoded on first play, the least recently played released past
 * `AUDIO_TUNING.voice.keepS`), played clean into the voice bus, from a spatial emitter
 * (`position`), or through the player's radio (`radio`: the radio holds itself on while the line
 * plays). While any line speaks, the music and ambience buses duck (P9.8). Subtitles: each line's
 * cues, timed on the audio clock, published to the subtitles store
 * only when what shows changes (speaker names and texts from the strings table; radio lines carry
 * the [radio] tag).
 */
export function createVoiceSystem(deps: {
  readonly engine: GameAudioEngine;
  readonly bank: SoundBank;
  readonly spatial: SpatialAudio<AudioBusId>;
  /** The player's radio (null until the worklets have loaded, or without them). */
  readonly radio: () => GameRadio | null;
  readonly subtitles: SubtitlesStore;
}): VoiceSystem {
  const { engine, bank, spatial, subtitles } = deps;
  const { context } = engine;
  const lines = new Map(VOICE_LINES.map((l) => [l.id, l]));
  // Recordings decode on first play (a line without one plays placeholder audio, P15.8b) and stay
  // while recent: `kept` is in play order, oldest first.
  const kept = new Map<string, number>();
  const keep = (asset: string, buffer: AudioBuffer): void => {
    kept.delete(asset);
    kept.set(asset, buffer.duration);
    const busy = (id: string): boolean => playing.some((p) => !p.ended && p.def.asset === id);
    const gone = voiceReleases(kept, AUDIO_TUNING.voice.keepS, busy);
    if (gone.length === 0) return;
    for (const id of gone) kept.delete(id);
    bank.release(gone);
  };
  const placeholders = new Map<string, AudioBuffer>();
  const placeholder = (def: VoiceLineDef): AudioBuffer => {
    const cached = placeholders.get(def.id);
    if (cached) return cached;
    const samples = placeholderSamples(
      def.id,
      def.subtitle ?? def.id,
      def.speaker,
      context.sampleRate,
    );
    const buffer = context.createBuffer(1, samples.length, context.sampleRate);
    buffer.copyToChannel(samples, 0);
    placeholders.set(def.id, buffer);
    return buffer;
  };
  const playing: Playing[] = [];
  let nextHandle = 1;
  let published = '';
  let disposed = false;
  let speaking = 0;
  const d = AUDIO_TUNING.voice.duck;
  /** Music and ambience step back while anyone speaks (P9.8). */
  const duck = (on: boolean): void => {
    engine.setDuck('music', on ? d.music : 1, on ? d.attackS : d.releaseS);
    engine.setDuck('ambience', on ? d.ambience : 1, on ? d.attackS : d.releaseS);
  };

  const finish = (p: Playing): void => {
    if (p.speaking) {
      p.speaking = false;
      speaking -= 1;
      if (speaking === 0) duck(false);
    }
    p.ended = true;
    p.release?.();
    p.release = null;
    p.emitter?.dispose();
    p.emitter = null;
  };

  const start = (p: Playing, buffer: AudioBuffer, options: PlayVoiceOptions): void => {
    const radio = p.radio ? deps.radio() : null;
    if (p.radio && !radio) audioLog.warn(`${p.def.id}: no radio yet, played clean`);
    let output: AudioNode = engine.buses.voice;
    if (options.position) {
      p.emitter = spatial.createEmitter({
        bus: 'voice',
        distance: AUDIO_TUNING.distance.voice,
        position: options.position,
      });
      output = p.emitter.input;
    }
    if (radio) {
      p.release = radio.hold();
      output = radio.chain.input;
    }
    p.startedS = context.currentTime;
    p.endS = p.def.cues.length > 0 ? lineEndS(p.def) : buffer.duration + AUDIO_TUNING.voice.lingerS;
    p.voice = engine.play(buffer, {
      bus: 'voice',
      priority: AUDIO_TUNING.priority.voice,
      output,
      onEnded: () => finish(p),
    });
    if (!p.voice) {
      finish(p);
      return;
    }
    p.speaking = true;
    speaking += 1;
    if (speaking === 1) duck(true);
  };

  return {
    playVoice: (lineId, options = {}) => {
      const def = lines.get(lineId);
      if (!def) {
        audioLog.warn(`unknown voice line ${lineId}`);
        return null;
      }
      const p: Playing = {
        handle: nextHandle++,
        def,
        radio: options.radio ?? false,
        startedS: Number.POSITIVE_INFINITY,
        endS: lineEndS(def),
        voice: null,
        emitter: null,
        release: null,
        ended: false,
        speaking: false,
      };
      playing.push(p);
      if (!bank.has(def.asset)) {
        start(p, placeholder(def), options);
        return p.handle;
      }
      const buffer = bank.get(def.asset);
      if (buffer) {
        start(p, buffer, options);
        keep(def.asset, buffer);
      } else {
        void bank.load([def.asset]).then(() => {
          const loaded = bank.get(def.asset);
          if (disposed || p.ended) return;
          if (!loaded) {
            // Never started: ended now, so `update` lets it go and a station's programme moves
            // on (P18.6: a failed download held the station for the session).
            p.startedS = Number.NEGATIVE_INFINITY;
            finish(p);
            return;
          }
          start(p, loaded, options);
          keep(def.asset, loaded);
        });
      }
      return p.handle;
    },
    stop: (handle) => {
      const p = playing.find((x) => x.handle === handle);
      if (!p) return;
      p.voice?.stop();
      finish(p);
      p.startedS = Number.NEGATIVE_INFINITY; // its cues end now
    },
    get active() {
      return playing.map((p) => ({ lineId: p.def.id, radio: p.radio }));
    },
    update: () => {
      const now = context.currentTime;
      const cues: SubtitleCue[] = [];
      for (let i = playing.length - 1; i >= 0; i--) {
        const p = playing[i];
        if (!p) continue;
        const t = now - p.startedS;
        if (p.ended && t >= p.endS) {
          playing.splice(i, 1);
          continue;
        }
        const texts = subtitlesAt(p.def, t, p.endS);
        for (let k = texts.length - 1; k >= 0; k--) {
          cues.unshift({
            key: `${p.handle}:${k}`,
            speaker: en.subtitles.speakers[p.def.speaker as keyof typeof en.subtitles.speakers],
            text: texts[k] ?? '',
            radio: p.radio,
          });
        }
      }
      const signature = cues.map((c) => c.key).join('|');
      if (signature !== published) {
        published = signature;
        subtitles.setState({ cues });
      }
    },
    dispose: () => {
      disposed = true;
      for (const p of playing) {
        p.voice?.stop();
        finish(p);
      }
      playing.length = 0;
      subtitles.setState({ cues: [] });
    },
  };
}
