import { CHUDAIL_TUNING } from '@content/creatures/chudail';
import { CREATURES_TUNING } from '@content/tuning/creatures';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { registerOverlayLine } from '@engine/debug/overlay';
import { registerDebugFolder } from '@engine/debug/panel';
import { queryGroups } from '@engine/physics/groups';
import { createRng } from '@engine/procgen/rng';
import type { QualityStore } from '@engine/render/quality';
import type { GameTime } from '@game/atmosphere/time';
import type { Weather } from '@game/atmosphere/weather';
import type { GameEventBus, Vec3 } from '@game/events';
import { useLevelEnv } from '@game/level/level-env';
import type { Flashlight } from '@game/player/flashlight';
import type { HideSpots } from '@game/player/hiding';
import type { PlayerPose } from '@game/player/pose';
import type { Wards } from '@game/protections/wards';
import type { SettingsStore } from '@game/stores/settings.store';
import { useRapier } from '@react-three/rapier';
import type { ReactElement } from 'react';
import { useEffect, useState } from 'react';
import { createBodyPose } from './body/body-pose';
import { ChudailBody } from './body/ChudailBody';
import { CreatureDebug, creatureLine } from './CreatureDebug';
import type { CreatureKind, CreatureSim } from './creature';
import { CREATURE_KINDS } from './creature';
import type { CreatureRoster } from './creature-roster';
import type { CreatureRuntime } from './creature-runtime';
import { createCreatureRuntime } from './creature-runtime';
import { Footprints } from './footprints/Footprints';
import type { PlayerHabits } from './habits';
import { buildRoadGraph } from './road-graph';

const OCCLUDERS = queryGroups(['WORLD_STATIC']);

export type CreaturesProps = {
  readonly events: GameEventBus;
  readonly pose: PlayerPose;
  readonly torch: Flashlight;
  readonly time: GameTime;
  readonly weather: Weather;
  readonly quality: QualityStore;
  readonly habits: PlayerHabits;
  readonly hideSpots: HideSpots;
  readonly wards: Wards;
  readonly settings: SettingsStore;
  readonly seed: number;
  /** Where the creatures are published for others (the radio's static), or null. */
  readonly port: { current: CreatureRuntime | null };
  /** A loaded save's creatures, respawned at mount (P13.6). */
  readonly roster: CreatureRoster;
  /** The Director's mercy (P14.2): chase speeds × this (1: none). */
  readonly mercyChaseScale?: () => number;
};

/**
 * The creatures in play (P13.6–P13.7), mounted inside the level (`<Physics>`, `LevelEnv`): the
 * runtime (spawning, LOD, perception, brains, locomotion) and a body per near creature. Debug:
 * `__DS__.spawn(kind = 'chudail', at?)`, `__DS__.creatures.{list(), despawn(id), repel(id),
 * awareness(id, v)}`, `__DS__.state().creatures`.
 */
export function Creatures(props: CreaturesProps): ReactElement | null {
  const { events, pose, torch, time, weather, quality, habits, hideSpots, wards, settings } = props;
  const { seed, port, mercyChaseScale } = props;
  // A loaded save's creatures (the roster's own closure: safe to call detached).
  const takeRestored = props.roster.take;
  const scheduler = useScheduler();
  const env = useLevelEnv();
  const { world, rapier } = useRapier();
  const [runtime, setRuntime] = useState<CreatureRuntime | null>(null);
  const [ids, setIds] = useState<readonly string[]>([]);
  // The AI debug overlay (P13.9): paths, cones, sight lines (`__DS__.creatures.show`, AI panel).
  const [shown, setShown] = useState(false);
  useEffect(() => {
    let on = false;
    const set = (value: boolean): void => {
      on = value;
      setShown(value);
    };
    return registerDebugFolder('AI', { overlay: { kind: 'toggle', get: () => on, set } });
  }, []);

  useEffect(() => {
    const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    const blocked = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
      const dx = bx - ax;
      const dy = by - ay;
      const dz = bz - az;
      const length = Math.hypot(dx, dy, dz);
      if (length < 0.05) return false;
      ray.origin.x = ax;
      ray.origin.y = ay;
      ray.origin.z = az;
      ray.dir.x = dx / length;
      ray.dir.y = dy / length;
      ray.dir.z = dz / length;
      return world.castRay(ray, length - 0.05, true, undefined, OCCLUDERS) !== null;
    };
    const rng = createRng('creatures', seed);
    // Tests pin the dice (`__DS__.creatures.fixRoll`): every roll returns that value.
    let fixed: number | null = null;
    const log: string[] = [];
    const rt = createCreatureRuntime({
      scheduler,
      events,
      nav: env.nav,
      blocked,
      pose,
      torchOn: () => torch.on && torch.charge > 0,
      // Night's ambient, or the lamps round the player's chest (P14.1's `lightAt`).
      ambientLight: () =>
        Math.max(time.isNight ? 0.05 : 0.8, env.lights.lightAt(pose.x, pose.y + 1.2, pose.z)),
      hour: () => time.clock.minuteOfDay / 60,
      habits,
      hideSpots,
      wards,
      doors: () => env.doors,
      gentle: () => settings.getState().accessibility.gentle,
      ...(mercyChaseScale ? { mercyChaseScale } : {}),
      rand: () => fixed ?? rng.next(),
      tuning: CREATURES_TUNING,
      chudail: CHUDAIL_TUNING,
      roads: env.world ? buildRoadGraph(env.world.layout) : null,
    });
    port.current = rt;
    setRuntime(rt);
    // A loaded save's creatures, where they were (P13.6).
    for (const c of takeRestored()) {
      const sim = rt.spawn(c.kind, { x: c.pos[0], y: c.pos[1], z: c.pos[2] });
      if (sim) sim.mover.yawRad = (c.yawDeg * Math.PI) / 180;
    }
    // The navmesh streams only while a creature is in the world (P13.9).
    const sync = (): void => {
      setIds(rt.list().map((s) => s.id));
      env.navDemand.set('creatures', rt.list().length > 0);
    };
    const removers = [
      events.on('creature:spawned', sync),
      events.on('creature:despawned', sync),
      events.on('creature:state-changed', (e) => {
        log.push(`${e.from}>${e.to}`);
        if (log.length > 64) log.shift();
      }),
      exposeDebug(
        'spawn',
        (kind: CreatureKind = 'chudail', at?: Vec3 | [number, number, number]) => {
          if (!CREATURE_KINDS.includes(kind)) throw new Error(`[creatures] unknown kind: ${kind}`);
          const p = Array.isArray(at) ? { x: at[0], y: at[1], z: at[2] } : at;
          return rt.spawn(kind, p)?.id ?? null;
        },
      ),
      exposeDebug('creatures', {
        list: () => rt.list().map(snapshot),
        despawn: (id: string) => rt.despawn(id, 'debug'),
        repel: (id: string) => rt.repel(id, 'debug'),
        awareness: (id: string, value: number) => {
          const sim = rt.get(id);
          if (sim) sim.memory.awareness = value;
        },
        /** A noise of `radiusM` at the player's feet (as if they made it). */
        noise: (radiusM: number) =>
          events.emit('noise:emitted', {
            pos: { x: pose.x, y: pose.y, z: pose.z },
            radius: radiusM,
            source: 'player',
          }),
        fixRoll: (value: number | null) => {
          fixed = value;
        },
        /** The latest brain transitions, `from>to`, oldest first. */
        log: () => [...log],
        /** The AI debug overlay: paths, cones, sight lines (P13.9). */
        show: (on: boolean) => setShown(on),
      }),
      // State labels and awareness bars in the `?debug` overlay (P13.9).
      registerOverlayLine('ai', () => {
        const list = rt.list();
        return list.length === 0
          ? 'ai: no creatures'
          : list.map((s) => creatureLine(s, rt)).join(' · ');
      }),
      exposeDebugState('creatures', () => ({
        nowS: rt.nowS,
        player: { ...rt.player, hidden: rt.player.hidden?.id ?? null },
        list: rt.list().map(snapshot),
      })),
    ];
    // Creatures respawned from a save above came before the subscriptions: catch up.
    sync();
    return () => {
      for (const remove of removers) remove();
      rt.dispose();
      env.navDemand.set('creatures', false);
      if (port.current === rt) port.current = null;
      setRuntime(null);
    };
  }, [
    scheduler,
    events,
    env,
    world,
    rapier,
    pose,
    torch,
    time,
    habits,
    hideSpots,
    wards,
    settings,
    seed,
    port,
    takeRestored,
    mercyChaseScale,
  ]);

  if (!runtime) return null;
  return (
    <>
      {ids.map((id) => {
        const sim = runtime.get(id);
        return sim ? <CreatureBody key={id} sim={sim} wetness={weather.uniforms.wetness} /> : null;
      })}
      {shown && (
        <CreatureDebug runtime={runtime} tuning={CREATURES_TUNING} chudail={CHUDAIL_TUNING} />
      )}
      <Footprints
        creatures={runtime.list}
        surfaceAt={null}
        wetness={() => weather.wetness}
        quality={quality}
      />
    </>
  );
}

function snapshot(s: CreatureSim) {
  const m = s.mover;
  const lk = s.memory.lastKnown;
  return {
    id: s.id,
    kind: s.kind,
    lod: s.lod,
    state: s.state,
    label: s.label,
    pos: [m.x, m.y, m.z],
    yawDeg: (m.yawRad * 180) / Math.PI,
    speedMps: m.speedMps,
    mode: m.mode,
    gait: s.gait,
    action: s.action,
    awareness: s.memory.awareness,
    level: s.memory.level,
    seesPlayer: s.seesPlayer,
    sight: s.sight,
    heard: s.heard,
    lastKnown: lk ? { pos: [lk.x, lk.y, lk.z], atS: lk.atS, kind: lk.kind } : null,
    path: { count: m.pathCount, index: m.pathIndex, arrived: m.arrived },
    waitingLink: s.waitingLink,
  };
}

/** Keeps the body's root where the runtime snapped it (`mover.y` follows the navmesh). */
const KEEP_ROOT_Y = (): null => null;

/**
 * A near creature's body (P13.5): its `CreatureBodyPose` is copied from the sim every frame by
 * `ai.body.pose:<id>` (update, order 39: after the runtime's locomotion, before the body's
 * animator at 40), and `ChudailBody` poses the skinned model from it.
 */
function CreatureBody(props: {
  readonly sim: CreatureSim;
  readonly wetness: Weather['uniforms']['wetness'];
}): ReactElement {
  const { sim, wetness } = props;
  const scheduler = useScheduler();
  const [pose] = useState(createBodyPose);
  const [look] = useState(() => ({ x: 0, y: 0, z: 0 }));
  useEffect(
    () =>
      scheduler.register({
        id: `ai.body.pose:${sim.id}`,
        phase: 'update',
        order: 39,
        enabled: true,
        update: () => {
          const m = sim.mover;
          pose.x = m.x;
          pose.y = m.y;
          pose.z = m.z;
          pose.yawRad = m.yawRad;
          pose.speedMps = m.speedMps;
          pose.gait = sim.gait;
          pose.action = sim.action;
          pose.wrongness = sim.wrongness;
          pose.visible = sim.lod === 'near';
          if (sim.looking) {
            look.x = sim.lookAt.x;
            look.y = sim.lookAt.y;
            look.z = sim.lookAt.z;
            pose.lookAt = look;
          } else {
            pose.lookAt = null;
          }
        },
      }),
    [scheduler, sim, pose, look],
  );
  return <ChudailBody pose={pose} ground={KEEP_ROOT_Y} wetness={wetness} debugId={sim.id} />;
}
