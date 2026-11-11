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
import { useEffect, useMemo, useState } from 'react';
import {
  CapsuleGeometry,
  Group,
  Mesh,
  MeshStandardNodeMaterial,
  SphereGeometry,
} from 'three/webgpu';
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
};

/**
 * The creatures in play (P13.6–P13.7), mounted inside the level (`<Physics>`, `LevelEnv`): the
 * runtime (spawning, LOD, perception, brains, locomotion) and a body per near creature. Debug:
 * `__DS__.spawn(kind = 'chudail', at?)`, `__DS__.creatures.{list(), despawn(id), repel(id),
 * awareness(id, v)}`, `__DS__.state().creatures`.
 */
export function Creatures(props: CreaturesProps): ReactElement | null {
  const { events, pose, torch, time, weather, quality, habits, hideSpots, wards, settings } = props;
  const { seed, port } = props;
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
      ambientLight: () => (time.isNight ? 0.05 : 0.8),
      hour: () => time.clock.minuteOfDay / 60,
      habits,
      hideSpots,
      wards,
      doors: () => env.doors,
      gentle: () => settings.getState().accessibility.gentle,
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
  ]);

  if (!runtime) return null;
  return (
    <>
      {ids.map((id) => {
        const sim = runtime.get(id);
        return sim ? <PlaceholderBody key={id} sim={sim} /> : null;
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

/**
 * A stand-in body until P13.5's (a pale, too-tall figure with a dark head): follows the sim every
 * frame (`ai.body`, update phase, after locomotion).
 */
function PlaceholderBody({ sim }: { readonly sim: CreatureSim }): ReactElement {
  const scheduler = useScheduler();
  const group = useMemo(() => {
    const g = new Group();
    g.name = sim.id;
    const cloth = new MeshStandardNodeMaterial({ color: 0xb8b0a0, roughness: 0.9 });
    const hair = new MeshStandardNodeMaterial({ color: 0x0a0806, roughness: 0.7 });
    const body = new Mesh(new CapsuleGeometry(0.22, 1.25, 4, 10), cloth);
    body.position.y = 0.85;
    const head = new Mesh(new SphereGeometry(0.15, 12, 8), hair);
    head.position.y = 1.72;
    body.castShadow = true;
    head.castShadow = true;
    g.add(body, head);
    return g;
  }, [sim]);
  useEffect(() => {
    const remove = scheduler.register({
      id: `ai.body:${sim.id}`,
      phase: 'update',
      order: 40,
      enabled: true,
      update: () => {
        const m = sim.mover;
        group.visible = sim.lod === 'near';
        group.position.set(m.x, m.y, m.z);
        group.rotation.y = m.yawRad;
        group.scale.y = sim.gait === 'crawl' ? 0.55 : 1;
      },
    });
    return () => {
      remove();
      group.traverse((o) => {
        if (o instanceof Mesh) {
          o.geometry.dispose();
          (o.material as MeshStandardNodeMaterial).dispose();
        }
      });
    };
  }, [scheduler, sim, group]);
  return <primitive object={group} />;
}
