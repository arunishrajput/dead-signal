import { AMBIENCE } from '@content/audio/ambience';
import { REVERB } from '@content/audio/reverb';
import type { OneShotDef } from '@content/schemas/ambience.schema';
import type { AudioBusId } from '@content/tuning/audio';
import { AUDIO_TUNING } from '@content/tuning/audio';
import type { CallKind } from '@engine/audio/dsp/calls';
import type { AudioRng } from '@engine/audio/dsp/noise';
import { createAudioRng, nextUnit } from '@engine/audio/dsp/noise';
import { createGate } from '@engine/audio/gate';
import type { ProceduralSource } from '@engine/audio/procedural';
import { createBedSource } from '@engine/audio/procedural';
import type { SpatialAudio, Vec3Like } from '@engine/audio/spatial';
import { approach } from '@engine/audio/spatial-math';
import type { AmbientVolumes } from '@game/atmosphere/ambient-volumes';
import type { GameTime } from '@game/atmosphere/time';
import type { Weather } from '@game/atmosphere/weather';
import type { GameEventBus, GameEvents } from '@game/events';
import type { OpenWorld } from '@game/world/world-level';
import type { ZoneWeights } from './ambience-zones';
import {
  createZoneSampler,
  createZoneWeights,
  layerLevel,
  nightLevel,
  rainHardness,
  shotDue,
} from './ambience-zones';
import type { GameAudioEngine } from './game-audio';
import type { SoundBank } from './sound-bank';
import type { SynthWorker } from './synth-worker';
import type { WeatherAudio } from './weather-audio';

const between = (rng: AudioRng, range: readonly [number, number]): number =>
  range[0] + (range[1] - range[0]) * nextUnit(rng);

/** Thunder's render distances per class (near, mid, far), m. */
const THUNDER_RENDER_M = [800, 2500, 6000] as const;
/** A bed's gain moves only on changes larger than this (no message traffic at rest). */
const GAIN_EPSILON = 1e-3;
/** A silent bed is detached after its gain has eased out (five 0.25 s time constants). */
const BED_RELEASE_S = 1.3;

export type Ambience = {
  /** Zone weights at the listener, eased (the crossfade). */
  readonly weights: Readonly<ZoneWeights>;
  /** 0 by day … 1 at night. */
  readonly night: number;
  /** Each bed's level now (0 … ~1.5, before its gain). */
  readonly beds: Readonly<Record<string, number>>;
  /** One-shots fired so far, per id; thunder claps played. */
  readonly fired: Readonly<Record<string, number>>;
  readonly thunders: number;
  /** Every one-shot and thunder variant has been rendered. */
  readonly ready: boolean;
  /** Debug: fires a one-shot now (false while it has no render yet). */
  fire(id: string): boolean;
  /** Re-weighs zones and layers (`tickHz`), fires due one-shots around `listener`. */
  update(dtS: number, listener: Vec3Like): void;
  dispose(): void;
};

type Shot = {
  readonly def: OneShotDef;
  readonly buffers: AudioBuffer[];
  last: number;
  readonly state: { untilS: number };
};

/**
 * The ambience (P9.4, GDD §12): procedural beds (insects, frogs, the river) whose levels follow
 * the zone weights at the listener (eased over `crossfadeS`, so walking between zones crossfades)
 * times the night and the rain; the rain's hardness by zone (tin in town); one-shots (owls,
 * jackals, dogs, creaks) on far spatial emitters at random bearings, timed by their zones; and
 * thunder from `lightning:thundered` at the strike's bearing. Synthesized one-shots render in the
 * synth worker at creation, recorded ones load from the sound bank; each joins as it arrives.
 */
export function createAmbience(deps: {
  readonly engine: GameAudioEngine;
  readonly spatial: SpatialAudio<AudioBusId>;
  readonly weather: Weather;
  readonly weatherAudio: WeatherAudio;
  readonly time: GameTime;
  readonly world: OpenWorld | null;
  readonly ambientVolumes: AmbientVolumes;
  readonly events: GameEventBus;
  readonly synth: SynthWorker;
  /** Recorded one-shots load from here. */
  readonly bank: SoundBank;
  /** One-shots also send here (the reverb's input) at the content's level. */
  readonly reverbSend: AudioNode | null;
  readonly seed: number;
}): Ambience {
  const { engine, spatial, weather, weatherAudio, time, ambientVolumes, synth } = deps;
  const { context } = engine;
  const bus = engine.buses.ambience;
  const rng = createAudioRng(deps.seed);
  const sample = createZoneSampler(deps.world?.layout ?? null, AMBIENCE.river);
  const raw = createZoneWeights();
  const weights = createZoneWeights();
  let disposed = false;
  let night = 0;
  let hardness = -1;
  let thunders = 0;
  let pendingRenders = 0;
  const listener = { x: 0, y: 0, z: 0 };

  const toBuffer = (samples: Float32Array): AudioBuffer => {
    const buffer = context.createBuffer(1, samples.length, context.sampleRate);
    buffer.getChannelData(0).set(samples);
    return buffer;
  };
  const render = (kind: CallKind, into: AudioBuffer[], distanceM?: number): void => {
    pendingRenders += 1;
    void synth
      .render(kind, Math.floor(nextUnit(rng) * 2 ** 31), context.sampleRate, distanceM)
      .then((samples) => {
        pendingRenders -= 1;
        if (!disposed) into.push(toBuffer(samples));
      });
  };

  const beds = AMBIENCE.beds.map((def, i) => {
    const source: ProceduralSource = createBedSource(context, def.source, deps.seed + 17 * (i + 1));
    const gain = context.createGain();
    gain.gain.value = 0;
    source.node.connect(gain);
    // Detached while silent (no zone, or daytime crickets at 0): not rendered at all.
    const gate = createGate(gain, bus, BED_RELEASE_S);
    return { def, source, amount: source.param('amount'), gain, gate, level: 0, sent: -1 };
  });
  const bedLevels: Record<string, number> = {};

  const shots: Shot[] = AMBIENCE.oneShots.map((def) => {
    const shot: Shot = {
      def,
      buffers: [],
      last: -1,
      // The first call comes sooner than a full interval.
      state: { untilS: between(rng, def.everyS) * nextUnit(rng) },
    };
    if (def.synth) {
      for (let v = 0; v < def.variants; v++) render(def.synth, shot.buffers);
    } else if (def.sounds) {
      const ids = Array.from(
        { length: def.variants },
        (_, i) => `${def.sounds}-${String(i + 1).padStart(2, '0')}`,
      );
      pendingRenders += 1;
      void deps.bank.load(ids).then(() => {
        pendingRenders -= 1;
        if (disposed) return;
        for (const id of ids) {
          const buffer = deps.bank.get(id);
          if (buffer) shot.buffers.push(buffer);
        }
      });
    }
    return shot;
  });
  const fired: Record<string, number> = {};
  for (const shot of shots) fired[shot.def.id] = 0;

  const thunder = THUNDER_RENDER_M.map((distanceM) => {
    const buffers: AudioBuffer[] = [];
    for (let v = 0; v < AMBIENCE.thunder.variants; v++) render('thunder', buffers, distanceM);
    return buffers;
  });

  /** Plays `buffer` once from a temporary emitter at `position`, disposed when it ends. */
  const playAt = (
    buffer: AudioBuffer,
    position: Vec3Like,
    falloff: keyof typeof AUDIO_TUNING.distance,
    gain: number,
    occlude: boolean,
  ): void => {
    const emitter = spatial.createEmitter({
      bus: 'ambience',
      distance: AUDIO_TUNING.distance[falloff],
      position,
      occlude,
      send: deps.reverbSend ? { node: deps.reverbSend, gain: REVERB.oneShotSend } : undefined,
    });
    const voice = emitter.play(buffer, {
      priority: AUDIO_TUNING.priority.ambience,
      gain,
      // A little variety in pitch and size between calls.
      rate: 0.94 + 0.12 * nextUnit(rng),
      onEnded: () => emitter.dispose(),
    });
    if (!voice) emitter.dispose();
  };

  const fireShot = (shot: Shot): boolean => {
    const n = shot.buffers.length;
    if (n === 0) return false;
    let pick = Math.floor(nextUnit(rng) * n);
    if (n > 1 && pick === shot.last) pick = (pick + 1) % n;
    shot.last = pick;
    const buffer = shot.buffers[pick];
    if (!buffer) return false;
    const bearing = 2 * Math.PI * nextUnit(rng);
    const distanceM = between(rng, shot.def.distanceM);
    const position = {
      x: listener.x + Math.sin(bearing) * distanceM,
      y: listener.y + between(rng, shot.def.heightM),
      z: listener.z + Math.cos(bearing) * distanceM,
    };
    playAt(buffer, position, shot.def.falloff, shot.def.gain, true);
    fired[shot.def.id] = (fired[shot.def.id] ?? 0) + 1;
    return true;
  };

  const onThunder = (e: GameEvents['lightning:thundered']): void => {
    const [nearM, farM] = AMBIENCE.thunder.classM;
    const cls = e.distanceM < nearM ? 0 : e.distanceM < farM ? 1 : 2;
    const buffers = thunder[cls] ?? [];
    const buffer = buffers[Math.floor(nextUnit(rng) * buffers.length)];
    if (!buffer) return;
    // Bearing: 0 north (+z), 90 east (+x); the clap comes from the sky over the strike.
    const b = (e.bearingDeg * Math.PI) / 180;
    const { emitterM, heightM, gain } = AMBIENCE.thunder;
    const position = {
      x: listener.x + Math.sin(b) * emitterM,
      y: listener.y + heightM,
      z: listener.z + Math.cos(b) * emitterM,
    };
    playAt(buffer, position, 'sky', gain * e.loudness, false);
    thunders += 1;
  };
  const offThunder = deps.events.on('lightning:thundered', onThunder);

  return {
    weights,
    get night() {
      return night;
    },
    beds: bedLevels,
    fired,
    get thunders() {
      return thunders;
    },
    get ready() {
      return pendingRenders === 0;
    },
    fire: (id) => {
      const shot = shots.find((s) => s.def.id === id);
      return shot ? fireShot(shot) : false;
    },
    update: (dtS, at) => {
      listener.x = at.x;
      listener.y = at.y;
      listener.z = at.z;
      const interior = ambientVolumes.inside(at.x, at.y, at.z);
      sample(at.x, at.z, interior, raw);
      for (const zone of Object.keys(raw) as (keyof ZoneWeights)[]) {
        weights[zone] = approach(weights[zone], raw[zone], AMBIENCE.crossfadeS, dtS);
      }
      night = nightLevel(time.clock.minuteOfDay, AMBIENCE.night);
      const rain = weather.values.rain;
      const now = context.currentTime;
      for (const bed of beds) {
        bed.level = layerLevel(bed.def, weights, night, rain);
        bedLevels[bed.def.id] = bed.level;
        const target = bed.def.gain * bed.level;
        bed.gate.set(target > GAIN_EPSILON ? target : 0);
        if (Math.abs(target - bed.sent) > GAIN_EPSILON) {
          bed.sent = target;
          bed.gain.gain.setTargetAtTime(target, now, 0.25);
          bed.amount.setTargetAtTime(bed.def.amount + bed.def.amountRain * rain, now, 0.5);
        }
      }
      const h = rainHardness(AMBIENCE.rainHardness, weights);
      if (Math.abs(h - hardness) > 0.01) {
        hardness = h;
        weatherAudio.setHardness(h);
      }
      for (const shot of shots) {
        const level = layerLevel(shot.def, weights, night, rain);
        if (shotDue(shot.state, dtS, level)) {
          fireShot(shot);
          shot.state.untilS = between(rng, shot.def.everyS);
        }
      }
    },
    dispose: () => {
      disposed = true;
      offThunder();
      for (const bed of beds) {
        bed.gate.dispose();
        bed.source.dispose();
        bed.gain.disconnect();
      }
    },
  };
}
