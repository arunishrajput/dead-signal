import { FOOTSTEPS } from '@content/audio/footsteps';
import { SCARES } from '@content/scares/library';
import type { ScareAction, ScareDef } from '@content/schemas/scare.schema';
import type { LoadedModel } from '@engine/assets/loaders';
import { instantiateModel } from '@engine/assets/loaders';
import { log } from '@engine/core/log';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { queryGroups } from '@engine/physics/groups';
import { warmInPlace } from '@engine/render/precompile';
import type { CreatureRuntime } from '@game/ai/creature-runtime';
import type { ScareService } from '@game/ai/director/DirectorSystem';
import { useModel } from '@game/assets/useAsset';
import type { Lightning } from '@game/atmosphere/lightning';
import type { RadioPort } from '@game/audio/radio';
import type { GameEventBus } from '@game/events';
import type { InteractableRegistry } from '@game/interaction/registry';
import { useLevelEnv } from '@game/level/level-env';
import type { PlayerPose } from '@game/player/pose';
import type { MetaStore } from '@game/stores/meta.store';
import type { AssetId } from '@generated/assets';
import { useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import type { ReactElement } from 'react';
import { useCallback, useEffect, useState } from 'react';
import type { Object3D } from 'three/webgpu';
import { Frustum, Group, Matrix4, Vector3 } from 'three/webgpu';
import { createApparitionFigures } from './apparition-figures';
import type { ScareEffects, Vec3 } from './scare-player';
import { createScarePlayer, placePoint } from './scare-player';

const scareLog = log.logger('scares');
const OCCLUDERS = queryGroups(['WORLD_STATIC']);
/** The player's chest above the feet: lamp light and sight lines are measured there, m. */
const CHEST_M = 1.2;
/** Looked at (GDD §8.6): within this of the view's centre, radians (20°). */
const GAZE_RAD = 0.35;
/** Context tags: a door / an open door / a shut door / a radio within these, m. */
const NEAR = { door: 20, doorOpen: 25, doorShut: 18, radio: 40 } as const;
/** A lamp reaching the player at least this much: `lamplit`. */
const LAMPLIT = 0.05;
/** The models the library's object scares set down (held for the session: one per id). */
const OBJECT_MODELS: readonly AssetId[] = [
  ...new Set(
    SCARES.flatMap((s) => s.actions.flatMap((a) => (a.kind === 'object' ? [a.model] : []))),
  ),
] as AssetId[];
/** Under the player's start while the warm-up draws the stand-ins, m. */
const WARM_DEPTH_M = 8;

export type ScaresProps = {
  readonly events: GameEventBus;
  readonly pose: PlayerPose;
  readonly lightning: Lightning;
  readonly radio: RadioPort;
  readonly creatures: { readonly current: CreatureRuntime | null };
  readonly interactables: InteractableRegistry;
  readonly meta: MetaStore;
  /** Where the service is published for the Director (and P15's story). */
  readonly port: { current: ScareService | null };
  readonly rand: () => number;
};

type Apparition = {
  readonly group: Group;
  active: boolean;
  scareId: string;
  action: Extract<ScareAction, { kind: 'apparition' }> | null;
  ageS: number;
  gazeS: number;
  seen: boolean;
};

type PlacedObject = {
  readonly root: Object3D;
  phase: 'placed' | 'seen' | 'moved';
  awayS: number;
  ageS: number;
  lifeS: number;
};

const v = new Vector3();
const fwd = new Vector3();
const frustum = new Frustum();
const projScreen = new Matrix4();

/**
 * The scares in play (P14.3, GDD §9.1), inside the open world's level: the scare player
 * (`scare-player.ts`) over the world's effects (recorded sounds through `sound:requested`, the
 * ambience's calls, doors slammed or swung open, streetlights dying toward the player, lightning,
 * a radio's voice, apparitions that vanish when approached or looked at, objects moved while
 * unseen, the player's footsteps going on after they stop, the Chudail's drop, the meta scares),
 * the context only it knows (`door-near`, `door-open-near`, `door-shut-near`, `radio-near`,
 * `lamplit`) and `ai.scares` (update, order 61) that runs their timelines. Publishes the
 * `ScareService` the Director plays through. Debug: `__DS__.scares.{list(), play(id), log(), clear()}`,
 * `state().scares`.
 */
export function Scares(props: ScaresProps): ReactElement {
  const { events, pose, lightning, radio, creatures, interactables, meta, port, rand } = props;
  const scheduler = useScheduler();
  const env = useLevelEnv();
  const { world, rapier } = useRapier();
  const camera = useThree((s) => s.camera);
  const scene = useThree((s) => s.scene);
  const [models] = useState(() => new Map<string, LoadedModel>());
  const [, setModelsLoaded] = useState(0);
  const onModel = useCallback(
    (id: string, model: LoadedModel | null) => {
      if (model) models.set(id, model);
      else models.delete(id);
      setModelsLoaded(models.size);
    },
    [models],
  );

  useEffect(() => {
    const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    const cast = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
      const dx = bx - ax;
      const dy = by - ay;
      const dz = bz - az;
      const length = Math.hypot(dx, dy, dz);
      if (length < 0.05) return null;
      ray.origin.x = ax;
      ray.origin.y = ay;
      ray.origin.z = az;
      ray.dir.x = dx / length;
      ray.dir.y = dy / length;
      ray.dir.z = dz / length;
      return world.castRay(ray, length - 0.05, true, undefined, OCCLUDERS);
    };
    const blocked = (x: number, y: number, z: number): boolean =>
      cast(pose.x, pose.y + pose.eyeM, pose.z, x, y, z) !== null;
    /** The ground under (x, z) near height y (a floor, the terrain), or y itself. */
    const groundAt = (x: number, y: number, z: number): number => {
      const hit = cast(x, y + 6, z, x, y - 14, z);
      return hit ? y + 6 - hit.timeOfImpact : y;
    };
    const inFrustum = (x: number, y: number, z: number): boolean => {
      camera.updateMatrixWorld();
      projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projScreen);
      return frustum.containsPoint(v.set(x, y, z));
    };
    const gazed = (x: number, y: number, z: number): boolean => {
      camera.getWorldDirection(fwd);
      v.set(x - camera.position.x, y - camera.position.y, z - camera.position.z).normalize();
      return fwd.dot(v) > Math.cos(GAZE_RAD);
    };
    const near = (x: number, z: number): number => Math.hypot(x - pose.x, z - pose.z);
    const radios = (): { x: number; y: number; z: number }[] =>
      interactables.ids().flatMap((id) => {
        // A POI's radio spots are `tune` interactables (`content/interaction/spots.ts`).
        const item = interactables.get(id);
        if (item?.kind !== 'tune') return [];
        const p = item.point;
        return [{ x: p.x, y: p.y, z: p.z }];
      });
    const doorsBy = (ok: (state: string) => boolean, withinM: number) => {
      let best: { id: string; x: number; y: number; z: number } | null = null;
      let bestD = withinM;
      for (const d of env.doors?.list() ?? []) {
        if (!ok(d.state) || d.body !== 'active') continue;
        const [x, y, z] = d.hinge;
        const dist = near(x, z);
        if (dist <= bestD) {
          bestD = dist;
          best = { id: d.id, x, y: y + 1.2, z };
        }
      }
      return best;
    };

    // --- apparitions ------------------------------------------------------------------------
    const figures = createApparitionFigures();
    const root = new Group();
    root.name = 'scares';
    const apparitions = new Map<string, Apparition>();
    for (const [figure, group] of Object.entries(figures.groups)) {
      root.add(group);
      apparitions.set(figure, {
        group,
        active: false,
        scareId: '',
        action: null,
        ageS: 0,
        gazeS: 0,
        seen: false,
      });
    }
    const hide = (a: Apparition): void => {
      a.active = false;
      a.group.visible = false;
    };
    // Warm their pipelines at load: shown under the player's start until drawn, then hidden.
    for (const a of apparitions.values()) {
      a.group.visible = true;
      a.group.position.set(pose.x, pose.y - WARM_DEPTH_M, pose.z);
    }
    let warmed = false;
    const cancelWarm = warmInPlace(root, 10, () => {
      warmed = true;
      for (const a of apparitions.values()) if (!a.active) hide(a);
    });

    // --- objects ----------------------------------------------------------------------------
    let placed: PlacedObject | null = null;
    const removeObject = (): void => {
      placed?.root.removeFromParent();
      placed = null;
    };

    // --- echoing footsteps ------------------------------------------------------------------
    let nowS = 0;
    const steps: { atS: number; surface: string }[] = [];
    let echo: { steps: number; untilS: number } | null = null;
    const timers: { atS: number; run: () => void }[] = [];
    const later = (delayS: number, run: () => void): void => {
      timers.push({ atS: nowS + delayS, run });
    };

    const fx: ScareEffects = {
      locate(place, out, heightM) {
        if (place.at === 'door') {
          const d = doorsBy(() => true, place.withinM);
          if (!d) return false;
          out.x = d.x;
          out.y = d.y;
          out.z = d.z;
          return true;
        }
        if (place.at === 'radio') {
          let best: Vec3 | null = null;
          let bestD = place.withinM;
          for (const r of radios()) {
            const dist = near(r.x, r.z);
            if (dist <= bestD) {
              bestD = dist;
              best = r;
            }
          }
          if (!best) return false;
          out.x = best.x;
          out.y = best.y;
          out.z = best.z;
          return true;
        }
        placePoint(place, pose, rand, out, heightM);
        if (place.at !== 'above') out.y = groundAt(out.x, pose.y, out.z);
        return true;
      },
      sound(asset, at, gain, falloff) {
        events.emit('sound:requested', {
          asset,
          pos: { x: at.x, y: at.y, z: at.z },
          gain,
          falloff,
        });
      },
      ambience(shot) {
        events.emit('ambience:shot', { id: shot });
        return true;
      },
      door(action, withinM) {
        const doors = env.doors;
        if (!doors) return false;
        const d =
          action === 'slam'
            ? doorsBy((s) => s === 'open', withinM)
            : doorsBy((s) => s === 'closed', withinM);
        if (!d) return false;
        return action === 'slam' ? doors.slam(d.id) : doors.use(d.id, { x: d.x, z: d.z }) !== null;
      },
      lights(radiusM, intervalS) {
        events.emit('director:lights-out', { x: pose.x, z: pose.z, radiusM, intervalS });
        return true;
      },
      lightning(distanceM) {
        lightning.strike({ distanceM });
        return true;
      },
      voice(line, at) {
        const voice = radio.current?.voice;
        return voice
          ? voice.playVoice(line, { position: { x: at.x, y: at.y, z: at.z } }) !== null
          : false;
      },
      apparition(action, at, scareId) {
        const a = apparitions.get(action.figure);
        if (!a || a.active || !warmed) return false;
        // A figure no one could see is wasted: a few tries for a clear line from the eye.
        const headM = action.figure === 'child' ? 1.05 : 1.5;
        let tries = 0;
        while (blocked(at.x, at.y + headM, at.z)) {
          if (++tries > 6 || !fx.locate(action.place, at, 0)) return false;
        }
        a.active = true;
        a.scareId = scareId;
        a.action = action;
        a.ageS = 0;
        a.gazeS = 0;
        a.seen = false;
        a.group.position.set(at.x, at.y, at.z);
        // Facing the player.
        a.group.rotation.y = Math.atan2(-(pose.x - at.x), -(pose.z - at.z));
        a.group.visible = true;
        return true;
      },
      echoSteps(count, waitS) {
        if (echo) return false;
        echo = { steps: count, untilS: nowS + waitS };
        return true;
      },
      object(model, at, lifeS) {
        const loaded = models.get(model);
        if (!loaded || placed) return false;
        const clone = instantiateModel(loaded);
        clone.position.set(at.x, at.y, at.z);
        clone.rotation.y = rand() * Math.PI * 2;
        root.add(clone);
        placed = { root: clone, phase: 'placed', awayS: 0, ageS: 0, lifeS };
        return true;
      },
      creature(kind, at) {
        const rt = creatures.current;
        const sim = rt?.spawn(kind, { x: at.x, y: at.y, z: at.z }) ?? null;
        if (!rt || !sim) return false;
        // She drops, screams, and is gone: held a moment (no catch), then she slips away.
        rt.stun(sim.id, 1.3, 'debug');
        events.emit('sound:requested', {
          asset: 'sfx/chudail-scream-01',
          pos: { x: at.x, y: at.y + 1.5, z: at.z },
          falloff: 'voice',
        });
        later(1.3, () => {
          if (rt.get(sim.id)) rt.withdraw();
        });
        return true;
      },
      meta(action) {
        if (action.what === 'dial') meta.setState({ dialKhz: action.dialKhz });
        else meta.setState({ slotText: action.slotText });
        return true;
      },
      began(def: ScareDef) {
        events.emit('scare:triggered', { scareId: def.id, fear: def.fear, stinger: def.stinger });
      },
      rand,
    };
    const player = createScarePlayer(SCARES, fx);

    const service: ScareService = {
      play(id) {
        const ok = player.play(id);
        if (!ok) scareLog.debug(`${id}: can't happen here`);
        return ok;
      },
      tags(tags) {
        if (doorsBy(() => true, NEAR.door)) tags.add('door-near');
        if (doorsBy((s) => s === 'open', NEAR.doorOpen)) tags.add('door-open-near');
        if (doorsBy((s) => s === 'closed', NEAR.doorShut)) tags.add('door-shut-near');
        if (radios().some((r) => near(r.x, r.z) <= NEAR.radio)) tags.add('radio-near');
        if (env.lights.lightAt(pose.x, pose.y + CHEST_M, pose.z) >= LAMPLIT) tags.add('lamplit');
      },
    };
    port.current = service;

    const updateApparitions = (dt: number): void => {
      for (const a of apparitions.values()) {
        const act = a.action;
        if (!a.active || !act) continue;
        a.ageS += dt;
        const p = a.group.position;
        const headY = p.y + (act.figure === 'child' ? 1.05 : 1.5);
        const visible = inFrustum(p.x, headY, p.z) && !blocked(p.x, headY, p.z);
        if (visible && !a.seen) {
          a.seen = true;
          if (act.stingOnSight) {
            events.emit('scare:triggered', {
              scareId: `${a.scareId}:seen`,
              fear: 25,
              stinger: 'hit',
            });
          }
        }
        a.gazeS =
          visible && gazed(p.x, headY, p.z) ? a.gazeS + dt : Math.max(0, a.gazeS - dt * 0.5);
        if (near(p.x, p.z) < act.vanishM || a.gazeS >= act.gazeS || a.ageS >= act.lifeS) hide(a);
      }
    };

    const updateObject = (dt: number): void => {
      const o = placed;
      if (!o) return;
      o.ageS += dt;
      const p = o.root.position;
      const visible = inFrustum(p.x, p.y + 0.3, p.z) && !blocked(p.x, p.y + 0.3, p.z);
      if (o.phase === 'placed' && visible) o.phase = 'seen';
      else if (o.phase === 'seen') {
        o.awayS = visible ? 0 : o.awayS + dt;
        // Looked away a moment: it has moved (closer, turned), once.
        if (o.awayS > 0.8) {
          const dx = pose.x - p.x;
          const dz = pose.z - p.z;
          const d = Math.max(0.01, Math.hypot(dx, dz));
          const step = Math.min(1.5, d * 0.4);
          p.x += (dx / d) * step;
          p.z += (dz / d) * step;
          p.y = groundAt(p.x, p.y, p.z);
          o.root.rotation.y += Math.PI / 2;
          o.phase = 'moved';
          events.emit('sound:requested', {
            asset: 'sfx/click-metal-01',
            pos: { x: p.x, y: p.y, z: p.z },
            gain: 0.25,
            falloff: 'near',
          });
        }
      }
      if (o.ageS >= o.lifeS || near(p.x, p.z) > 60) removeObject();
    };

    const updateEcho = (): void => {
      if (!echo) return;
      if (nowS > echo.untilS) {
        echo = null;
        return;
      }
      const last = steps[steps.length - 1];
      const prev = steps[steps.length - 2];
      if (!last || !prev || nowS - last.atS < 0.45 || last.atS - prev.atS > 1) return;
      // They've stopped after walking: their steps go on behind them.
      const gap = Math.min(0.7, Math.max(0.35, last.atS - prev.atS));
      // The surface's recorded layer (mud's first layer is synthesized: use the next).
      const layer = FOOTSTEPS.surfaces[last.surface as keyof typeof FOOTSTEPS.surfaces]?.find(
        (l) => 'sounds' in l,
      );
      const count = echo.steps;
      echo = null;
      if (!layer || !('sounds' in layer)) return;
      for (let k = 0; k < count; k++) {
        later(k * gap, () => {
          const n = 1 + Math.floor(rand() * layer.count);
          const behind = pose.yawRad + Math.PI;
          events.emit('sound:requested', {
            asset: `${layer.sounds}-${String(n).padStart(2, '0')}`,
            pos: {
              x: pose.x - Math.sin(behind) * (1.8 + k * 0.2),
              y: pose.y,
              z: pose.z - Math.cos(behind) * (1.8 + k * 0.2),
            },
            gain: layer.gain,
            falloff: 'near',
          });
        });
      }
    };

    scene.add(root);
    const removers = [
      scheduler.register({
        id: 'ai.scares',
        phase: 'update',
        order: 61,
        enabled: true,
        update: (_ctx, dt) => {
          nowS += dt;
          player.update(dt);
          for (let i = 0; i < timers.length; ) {
            const t = timers[i];
            if (t && t.atS <= nowS) {
              timers.splice(i, 1);
              t.run();
            } else i++;
          }
          updateApparitions(dt);
          updateObject(dt);
          updateEcho();
        },
      }),
      events.on('player:footstep', (e) => {
        steps.push({ atS: nowS, surface: e.surface });
        if (steps.length > 6) steps.shift();
      }),
      exposeDebug('scares', {
        list: () => SCARES.map((s) => ({ id: s.id, class: s.class, note: s.note })),
        play: (id: string) => service.play(id, { hallucination: false, story: true }),
        log: () => [...player.log],
        /** Takes away the object and the figures in play (tests). */
        clear: () => {
          removeObject();
          for (const a of apparitions.values()) hide(a);
        },
      }),
      exposeDebugState('scares', () => ({
        pending: player.pending,
        apparitions: [...apparitions.entries()].filter(([, a]) => a.active).map(([f]) => f),
        object: placed ? placed.phase : null,
        echo: echo !== null,
        log: player.log.slice(-6),
      })),
    ];
    return () => {
      for (const remove of removers) remove();
      cancelWarm();
      if (port.current === service) port.current = null;
      removeObject();
      root.removeFromParent();
      figures.dispose();
    };
  }, [
    scheduler,
    env,
    world,
    rapier,
    camera,
    scene,
    events,
    pose,
    lightning,
    radio,
    creatures,
    interactables,
    meta,
    port,
    rand,
    models,
  ]);

  return (
    <>
      {OBJECT_MODELS.map((id) => (
        <ScareModel key={id} id={id} onModel={onModel} />
      ))}
    </>
  );
}

/** Holds one object model for the session (the library's object scares set it down). */
function ScareModel(props: {
  readonly id: AssetId;
  readonly onModel: (id: string, model: LoadedModel | null) => void;
}): null {
  const { id, onModel } = props;
  const model = useModel(id);
  useEffect(() => {
    onModel(id, model);
    return () => onModel(id, null);
  }, [id, model, onModel]);
  return null;
}
