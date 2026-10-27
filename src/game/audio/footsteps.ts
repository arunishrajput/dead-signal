import { FOOTSTEPS } from '@content/audio/footsteps';
import type { FootstepLayer, FootstepsDef } from '@content/schemas/footsteps.schema';
import { AUDIO_TUNING } from '@content/tuning/audio';
import type { SurfaceId } from '@content/world/surfaces';
import { SURFACES } from '@content/world/surfaces';
import type { AudioRng } from '@engine/audio/dsp/noise';
import { createAudioRng, nextUnit } from '@engine/audio/dsp/noise';
import { hashSeed } from '@engine/procgen/rng';
import type { Weather } from '@game/atmosphere/weather';
import type { GameEventBus, GameEvents } from '@game/events';
import type { GameAudioEngine } from './game-audio';
import type { SoundBank } from './sound-bank';
import type { SynthWorker } from './synth-worker';

/** Loudness at `speedMps`: piecewise linear through a crouch, a walk and a sprint, clamped. */
export function speedGain(speedMps: number, s: FootstepsDef['speed'] = FOOTSTEPS.speed): number {
  const [m0, m1, m2] = s.mps;
  const [g0, g1, g2] = s.gain;
  if (speedMps <= m0) return g0;
  if (speedMps <= m1) return g0 + ((g1 - g0) * (speedMps - m0)) / (m1 - m0);
  if (speedMps <= m2) return g1 + ((g2 - g1) * (speedMps - m1)) / (m2 - m1);
  return g2;
}

/** The wet layer's level (0 below `from`, rising to 1 when soaked). */
export function wetLevel(wetness: number, from: number): number {
  return Math.min(1, Math.max(0, (wetness - from) / (1 - from)));
}

/**
 * Is the road wet enough to hold water at (x, z), and is this spot one that does? Cells of
 * `cellM`, hashed: the same spot always answers the same, and a `share` of spots splash once
 * soaked (more as it gets wetter).
 */
export function roadPuddle(
  x: number,
  z: number,
  wetness: number,
  r: FootstepsDef['roadPuddles'] = FOOTSTEPS.roadPuddles,
): boolean {
  const wet = wetLevel(wetness, r.from);
  if (wet <= 0) return false;
  const cell = hashSeed('road-puddle', Math.floor(x / r.cellM), Math.floor(z / r.cellM));
  return cell / 2 ** 32 < r.share * wet;
}

/** What a surface sounds like at a wetness (soaked forest floor squelches like mud). */
export function heardSurface(
  surface: SurfaceId,
  wetness: number,
  s: FootstepsDef['soaked'] = FOOTSTEPS.soaked,
): SurfaceId {
  return wetness >= s.from ? (s.becomes[surface] ?? surface) : surface;
}

/** The asset ids of a recorded layer: `<sounds>-01` … `<sounds>-NN`. */
export function layerIds(layer: FootstepLayer): string[] {
  if (!('sounds' in layer)) return [];
  return Array.from(
    { length: layer.count },
    (_, i) => `${layer.sounds}-${String(i + 1).padStart(2, '0')}`,
  );
}

/** Every recorded footstep id the content names (to preload). */
export function footstepIds(def: FootstepsDef = FOOTSTEPS): string[] {
  const ids = new Set<string>();
  for (const surface of SURFACES)
    for (const layer of def.surfaces[surface]) for (const id of layerIds(layer)) ids.add(id);
  return [...ids].sort();
}

/** Picks one of `n` variants, never `last` twice running (when there's a choice). */
export function pickVariant(rng: AudioRng, n: number, last: number): number {
  if (n <= 1) return 0;
  const pick = Math.floor(nextUnit(rng) * (n - 1));
  return pick >= last && last >= 0 ? pick + 1 : pick;
}

export type FootstepLog = {
  readonly surface: SurfaceId;
  readonly foot: 'left' | 'right' | 'both';
  /** What played: asset ids and synth layers, e.g. `sfx/step-dirt-04`, `squelch`. */
  readonly layers: readonly string[];
  readonly gain: number;
};

export type Footsteps = {
  /** Steps played (landings and jumps count). */
  readonly played: number;
  readonly last: FootstepLog | null;
  /** Recorded and synthesized variants loaded / wanted. */
  readonly ready: boolean;
  dispose(): void;
};

/**
 * Footsteps (P9.5, GDD §7.4): `player:footstep` plays its surface's layers (recorded variants,
 * never the same one twice running, plus synthesized squelch and splash), louder with speed
 * (a crouch is quieter), panned a little toward the foot; soaked forest floor squelches like mud and
 * a splash joins on wet hard ground;
 * asphalt splashes in a share of its spots once soaked (road puddles aren't known on the CPU yet).
 * Landing plays both feet louder with the fall; jumping off a scuff. Non-spatial (the listener's
 * own feet), on the sfx bus at footstep priority.
 */
export function createFootsteps(deps: {
  readonly engine: GameAudioEngine;
  readonly bank: SoundBank;
  readonly synth: SynthWorker;
  readonly events: GameEventBus;
  readonly weather: Weather;
  readonly seed: number;
}): Footsteps {
  const { engine, bank, synth, weather } = deps;
  const { context } = engine;
  const t = FOOTSTEPS;
  const rng = createAudioRng(deps.seed);
  const pans = {
    left: new StereoPannerNode(context, { pan: -t.pan }),
    right: new StereoPannerNode(context, { pan: t.pan }),
    both: context.createGain(),
  };
  pans.left.connect(engine.buses.sfx);
  pans.right.connect(engine.buses.sfx);
  pans.both.connect(engine.buses.sfx);

  const synths: Record<'splash' | 'squelch', AudioBuffer[]> = { splash: [], squelch: [] };
  let disposed = false;
  let pendingSynths = 0;
  for (const kind of ['splash', 'squelch'] as const) {
    for (let v = 0; v < t.synthVariants; v++) {
      pendingSynths += 1;
      void synth.render(kind, hashSeed('footstep', kind, v), context.sampleRate).then((samples) => {
        pendingSynths -= 1;
        if (disposed) return;
        const buffer = context.createBuffer(1, samples.length, context.sampleRate);
        buffer.getChannelData(0).set(samples);
        synths[kind].push(buffer);
      });
    }
  }
  const ids = footstepIds();
  let banked = false;
  void bank.load(ids).then(() => {
    banked = true;
  });
  /** The last variant per layer key (no repeats). */
  const lastPick = new Map<string, number>();
  let played = 0;
  let last: FootstepLog | null = null;
  let lastSurface: SurfaceId = 'stone';

  const playLayer = (
    key: string,
    buffers: readonly (AudioBuffer | null)[],
    names: readonly string[],
    gain: number,
    rate: number,
    output: AudioNode,
    delayS: number,
    out: string[],
  ): void => {
    if (buffers.length === 0) return;
    const i = pickVariant(rng, buffers.length, lastPick.get(key) ?? -1);
    lastPick.set(key, i);
    const buffer = buffers[i];
    if (!buffer) return;
    const j = t.jitter;
    engine.play(buffer, {
      bus: 'sfx',
      priority: AUDIO_TUNING.priority.footstep,
      gain: gain * (1 - j.gain + 2 * j.gain * nextUnit(rng)),
      rate: rate * (1 - j.rate + 2 * j.rate * nextUnit(rng)),
      output,
      delayS,
    });
    out.push(names[i] ?? key);
  };

  const step = (
    surface: SurfaceId,
    x: number,
    z: number,
    gain: number,
    foot: FootstepLog['foot'],
    rate = 1,
    delayS = 0,
  ): void => {
    // What the surfaces show (the drawn wetness; `__DS__.weather.wetness(v)` pins it).
    const wetness = weather.uniforms.wetness.value;
    const heard: SurfaceId =
      surface === t.roadPuddles.surface && roadPuddle(x, z, wetness)
        ? 'puddle'
        : heardSurface(surface, wetness, t.soaked);
    const out: string[] = [];
    const output = pans[foot];
    for (const layer of t.surfaces[heard]) {
      if ('sounds' in layer) {
        const names = layerIds(layer);
        playLayer(
          layer.sounds,
          names.map(bank.get),
          names,
          gain * layer.gain,
          rate * layer.rate,
          output,
          delayS,
          out,
        );
      } else {
        const buffers = synths[layer.synth];
        playLayer(
          layer.synth,
          buffers,
          buffers.map(() => layer.synth),
          gain * layer.gain,
          rate * layer.rate,
          output,
          delayS,
          out,
        );
      }
    }
    if (heard !== 'puddle' && t.wet.surfaces.includes(heard)) {
      const wet = wetLevel(wetness, t.wet.from);
      if (wet > 0) {
        const buffers = synths.splash;
        playLayer(
          'wet',
          buffers,
          buffers.map(() => 'splash'),
          gain * t.wet.gain * wet,
          rate,
          output,
          delayS,
          out,
        );
      }
    }
    played += 1;
    lastSurface = surface;
    last = { surface: heard, foot, layers: out, gain };
  };

  const onFootstep = (e: GameEvents['player:footstep']): void => {
    step(e.surface, e.pos.x, e.pos.z, speedGain(e.speedMps), e.foot);
  };
  const onLanded = (e: GameEvents['player:landed']): void => {
    const l = t.landing;
    if (e.fallSpeedMps < l.minFallMps) return;
    const gain = Math.min(l.maxGain, l.gainPerMps * e.fallSpeedMps + speedGain(0));
    step(e.surface, e.pos.x, e.pos.z, gain, 'left', l.rate);
    // The other foot a moment later.
    step(e.surface, e.pos.x, e.pos.z, gain * 0.8, 'right', l.rate, 0.035);
    last = last && { ...last, foot: 'both' };
  };
  const onJumped = (e: GameEvents['player:jumped']): void => {
    step(lastSurface, e.pos.x, e.pos.z, t.jumpGain, 'both');
  };
  const removers = [
    deps.events.on('player:footstep', onFootstep),
    deps.events.on('player:landed', onLanded),
    deps.events.on('player:jumped', onJumped),
  ];

  return {
    get played() {
      return played;
    },
    get last() {
      return last;
    },
    get ready() {
      return banked && pendingSynths === 0;
    },
    dispose: () => {
      disposed = true;
      for (const remove of removers) remove();
      pans.left.disconnect();
      pans.right.disconnect();
      pans.both.disconnect();
    },
  };
}
