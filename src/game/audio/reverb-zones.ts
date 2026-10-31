import { AMBIENCE } from '@content/audio/ambience';
import { REVERB } from '@content/audio/reverb';
import type { AmbienceZone } from '@content/schemas/ambience.schema';
import { AMBIENCE_ZONES } from '@content/schemas/ambience.schema';
import type { ReverbDef, ReverbSpaceId, ReverbVolumeDef } from '@content/schemas/reverb.schema';
import { REVERB_SPACES } from '@content/schemas/reverb.schema';
import type { Reverb } from '@engine/audio/reverb';
import { createReverb } from '@engine/audio/reverb';
import type { Vec3Like } from '@engine/audio/spatial';
import type { AmbientVolumes } from '@game/atmosphere/ambient-volumes';
import { volumeWeight } from '@game/atmosphere/ambient-volumes';
import type { OpenWorld } from '@game/world/world-level';
import type { ZoneWeights } from './ambience-zones';
import { createZoneSampler, createZoneWeights } from './ambience-zones';
import type { GameAudioEngine } from './game-audio';
import type { SynthWorker } from './synth-worker';

/** How far inside a box a point is, 0 (outside) … 1 (past its fade). */
export function boxWeight(v: ReverbVolumeDef, p: Vec3Like): number {
  const inside = Math.min(
    p.x - v.min[0],
    v.max[0] - p.x,
    p.y - v.min[1],
    v.max[1] - p.y,
    p.z - v.min[2],
    v.max[2] - p.z,
  );
  return inside <= 0 ? 0 : Math.min(1, inside / v.fadeM);
}

/** Whether a string names a reverb space. */
export const isReverbSpace = (s: string): s is ReverbSpaceId =>
  (REVERB_SPACES as readonly string[]).includes(s);

/**
 * The reverb space of the room (an ambient volume, P10.5) the point is inside, past half its
 * fade, or null (outside, or the volume names none or an unknown one).
 */
export function roomSpace(ambient: AmbientVolumes, p: Vec3Like): ReverbSpaceId | null {
  const v = ambient.innermost(p.x, p.y, p.z);
  const space = v?.reverb;
  if (!v || space === undefined || !isReverbSpace(space)) return null;
  return volumeWeight(v, p.x, p.y, p.z) >= 0.5 ? space : null;
}

/**
 * The space to hear at `p` (P9.6): inside an enclosed volume (past half its fade), its space;
 * else inside a room (`room`: its ambient volume's space, P10.5), that; else outdoors, the space
 * whose zones weigh most (an unnamed interior is a `room`), switching away from `current` only
 * when the new one leads by `margin` (no flapping along a zone's edge); with no zones at all,
 * `fallback`.
 */
export function chooseSpace(
  p: Vec3Like,
  volumes: readonly ReverbVolumeDef[],
  weights: ZoneWeights,
  current: ReverbSpaceId,
  def: Pick<ReverbDef, 'zones' | 'fallback' | 'margin'>,
  room: ReverbSpaceId | null = null,
): ReverbSpaceId {
  let best: ReverbVolumeDef | null = null;
  let bestW = 0.5;
  for (const v of volumes) {
    const w = boxWeight(v, p);
    if (w >= bestW) {
      best = v;
      bestW = w;
    }
  }
  if (best) return best.space;
  if (room) return room;
  const scores: Partial<Record<ReverbSpaceId, number>> = {};
  let total = 0;
  for (const zone of AMBIENCE_ZONES) {
    const w = weights[zone as AmbienceZone];
    if (w <= 0) continue;
    const space = def.zones[zone];
    scores[space] = (scores[space] ?? 0) + w;
    total += w;
  }
  if (total <= 0) return def.fallback;
  let top: ReverbSpaceId = def.fallback;
  let topScore = -1;
  for (const space of REVERB_SPACES) {
    const s = scores[space] ?? 0;
    if (s > topScore) {
      top = space;
      topScore = s;
    }
  }
  const held = scores[current] ?? 0;
  return top !== current && topScore > held + def.margin ? top : held > 0 ? current : top;
}

export type ReverbZones = {
  readonly reverb: Reverb<ReverbSpaceId>;
  /** Pins a space (debug), or null to follow the zones again. */
  pin(space: ReverbSpaceId | null): void;
  readonly pinned: ReverbSpaceId | null;
  update(listener: Vec3Like): void;
  dispose(): void;
};

/**
 * The reverb by zone (P9.6): an engine reverb with a convolver per space (impulses rendered in
 * the synth worker at load), fed from the sfx and voice buses, the space chosen from the level's
 * enclosed volumes, then the room the listener is in (a building's room registers an ambient
 * volume naming its space, P10.5), and otherwise the outdoor ambience zone (any other interior
 * counts as the `interior` zone: a room).
 */
export function createReverbZones(deps: {
  readonly engine: GameAudioEngine;
  readonly synth: SynthWorker;
  readonly world: OpenWorld | null;
  readonly ambientVolumes: AmbientVolumes;
  /** The level's id and its world's: both select volumes. */
  readonly levelId: string;
  readonly seed: number;
}): ReverbZones {
  const { engine, synth } = deps;
  const { context } = engine;
  const def = REVERB;
  const spaces = Object.fromEntries(
    REVERB_SPACES.map((s) => [s, { wet: def.spaces[s].wet }]),
  ) as Record<ReverbSpaceId, { wet: number }>; // every space mapped just above
  const reverb = createReverb(engine, {
    spaces,
    initial: def.fallback,
    sends: { sfx: def.sends.sfx, voice: def.sends.voice },
    crossfadeS: def.crossfadeS,
  });
  let disposed = false;
  REVERB_SPACES.forEach((space, i) => {
    void synth
      .renderImpulse(def.spaces[space].impulse, deps.seed + i, context.sampleRate)
      .then(([left, right]) => {
        if (disposed) return;
        const buffer = context.createBuffer(2, left.length, context.sampleRate);
        buffer.getChannelData(0).set(left);
        buffer.getChannelData(1).set(right);
        reverb.setImpulse(space, buffer);
      });
  });
  const volumes = [
    ...(def.volumes[deps.levelId] ?? []),
    ...(deps.world ? (def.volumes[deps.world.layout.id] ?? []) : []),
  ];
  const sample = createZoneSampler(deps.world?.layout ?? null, AMBIENCE.river);
  const weights = createZoneWeights();
  let pinned: ReverbSpaceId | null = null;
  return {
    reverb,
    pin: (space) => {
      pinned = space;
      if (space) reverb.select(space);
    },
    get pinned() {
      return pinned;
    },
    update: (p) => {
      if (pinned) return;
      sample(p.x, p.z, deps.ambientVolumes.inside(p.x, p.y, p.z), weights);
      const room = roomSpace(deps.ambientVolumes, p);
      reverb.select(chooseSpace(p, volumes, weights, reverb.current, def, room));
    },
    dispose: () => {
      disposed = true;
      reverb.dispose();
    },
  };
}
