import type { WalkStage } from '@content/levels/slice';
import { ATMOSPHERIC_WALK } from '@content/levels/slice';
import { parseHhmm } from '@engine/core/clock';
import type { Scheduler } from '@engine/core/scheduler';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import type { Polyline, PolylineHit, PolylinePoint } from '@engine/procgen/spline';
import { nearestOnPolyline, pointOnPolyline } from '@engine/procgen/spline';
import type { Lightning } from '@game/atmosphere/lightning';
import type { GameTime } from '@game/atmosphere/time';
import { nightTime } from '@game/atmosphere/time';
import type { Weather } from '@game/atmosphere/weather';
import type { GameEventBus } from '@game/events';
import type { Object3D } from 'three/webgpu';
import {
  CapsuleGeometry,
  Group,
  Mesh,
  MeshStandardNodeMaterial,
  SphereGeometry,
  Vector3,
} from 'three/webgpu';

const DEG = 180 / Math.PI;
/**
 * Where the figure waits, far below the ground: visible to the renderer (so the warm-up compiles
 * its shaders through the scene pass; P8.7 measured an 80–144 ms hitch when it first appeared),
 * but outside every view and shadow frustum.
 */
const PARKED_Y = -2000;
/** The reveal's scare, for the music's stinger (`content/audio/music.ts`). */
export const SLICE_SCARE = 'scare:slice-figure';

/** The stages whose start the walk has reached and not yet fired, in order (pure). */
export function stagesDue(
  stages: readonly WalkStage[],
  fired: number,
  alongM: number,
): readonly WalkStage[] {
  const due: WalkStage[] = [];
  for (let i = fired; i < stages.length; i++) {
    const stage = stages[i];
    if (!stage || stage.atM > alongM) break;
    due.push(stage);
  }
  return due;
}

/** Compass bearing (0 north = +z, 90 east = +x) of a direction in the x–z plane. */
export function bearingOf(dirX: number, dirZ: number): number {
  return (((Math.atan2(dirX, dirZ) * DEG) % 360) + 360) % 360;
}

/** The figure: a dark silhouette, a capsule and a head (a hardcoded test apparition, P8.6). */
function createFigure(): { readonly root: Group; cull(): void; dispose(): void } {
  const f = ATMOSPHERIC_WALK.figure;
  const material = new MeshStandardNodeMaterial({ color: f.color, roughness: 1 });
  const bodyHeight = f.heightM * 0.78;
  const radius = f.shoulderM / 2;
  const body = new CapsuleGeometry(radius, bodyHeight - radius * 2, 4, 10);
  const head = new SphereGeometry(f.heightM * 0.07, 12, 8);
  const root = new Group();
  root.name = 'slice figure';
  const torso = new Mesh(body, material);
  torso.position.y = bodyHeight / 2;
  torso.scale.z = 0.6;
  const skull = new Mesh(head, material);
  skull.position.y = f.heightM - f.heightM * 0.07;
  for (const mesh of [torso, skull]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // Drawn (parked out of sight) through the loading frames, so its shadow passes compile too;
    // culled again once play starts.
    mesh.frustumCulled = false;
  }
  root.add(torso, skull);
  root.position.y = PARKED_Y;
  return {
    root,
    cull: () => {
      torso.frustumCulled = true;
      skull.frustumCulled = true;
    },
    dispose: () => {
      body.dispose();
      head.dispose();
      material.dispose();
    },
  };
}

export type AtmosphericWalkDeps = {
  readonly time: GameTime;
  readonly weather: Weather;
  readonly lightning: Lightning;
  readonly events: GameEventBus;
  /** The highway's compiled centerline. */
  readonly road: Polyline;
  readonly heightAt: (x: number, z: number) => number;
  /** The player's eye (the camera's position). */
  readonly eye: { readonly x: number; readonly z: number };
  /** Where the figure is added. */
  readonly parent: Object3D;
};

/**
 * The Atmospheric Walk (P8.6, `content/levels/slice.ts`): sets Night 1's 18:30 and the drizzle,
 * then follows the player's distance along the highway (10 Hz) and fires each stage as it is
 * reached: the Director's weather overrides, and the reveal (the lamps ahead put out, then in the
 * dark a strike off the road shows a figure standing there, gone once the flash has passed). Debug: `__DS__.state().slice`, `__DS__.slice.{at(alongM), reveal()}`.
 */
export function registerAtmosphericWalk(
  scheduler: Scheduler,
  deps: AtmosphericWalkDeps,
): () => void {
  const w = ATMOSPHERIC_WALK;
  const stages: readonly WalkStage[] = w.stages;
  const { time, weather, lightning, events, road, heightAt, eye } = deps;
  const hit: PolylineHit = { distanceM: 0, segment: 0, t: 0, s: 0 };
  const point: PolylinePoint = { x: 0, z: 0, dirX: 1, dirZ: 0 };
  const figure = createFigure();
  deps.parent.add(figure.root);
  let fired = 0;
  let alongM = 0;
  let furthestM = 0;
  let revealS = -1;
  let reveal: WalkStage['reveal'] | null = null;

  time.set(nightTime(w.start.night, parseHhmm(w.start.time)));
  weather.override(w.start.weather, 0);

  let strikeInS = -1;
  let shown = false;
  const standAt = new Vector3();
  const doReveal = (r: NonNullable<WalkStage['reveal']>): void => {
    pointOnPolyline(road, furthestM + r.aheadM, point);
    const x = point.x;
    const z = point.z;
    standAt.set(x, heightAt(x, z), z);
    // Facing back up the road, toward the player.
    figure.root.rotation.y = Math.atan2(-point.dirX, -point.dirZ);
    events.emit('director:lights-out', { x, z, radiusM: 30, intervalS: 0.15 });
    reveal = r;
    strikeInS = r.leadS;
  };

  const strike = (r: NonNullable<WalkStage['reveal']>): void => {
    figure.root.position.copy(standAt);
    shown = true;
    lightning.strike({
      bearingDeg: bearingOf(point.dirX, point.dirZ) + r.strike.bearingOffsetDeg,
      distanceM: r.strike.distanceM,
    });
    // The music answers the sight (P9.8: a stinger).
    events.emit('scare:triggered', { scareId: SLICE_SCARE });
    revealS = 0;
  };

  const fire = (stage: WalkStage): void => {
    if (stage.weather) weather.override(stage.weather.id, stage.weather.blendS);
    if (stage.reveal) doReveal(stage.reveal);
  };

  const removers = [
    scheduler.register({
      id: 'level.atmosphericWalk',
      phase: 'update',
      tickHz: 10,
      enabled: true,
      update: () => {
        // Play has started (update runs only then): the loading frames have compiled it.
        figure.cull();
        nearestOnPolyline(road, eye.x, eye.z, hit);
        if (hit.distanceM > w.maxOffRoadM) return;
        alongM = hit.s;
        furthestM = Math.max(furthestM, alongM);
        for (const stage of stagesDue(stages, fired, furthestM)) {
          fired += 1;
          fire(stage);
        }
      },
    }),
    // The strike after the lamps die, and the figure leaving with the flash: every frame.
    scheduler.register({
      id: 'level.atmosphericWalkFigure',
      phase: 'update',
      enabled: true,
      update: (_ctx, dt) => {
        if (!reveal) return;
        if (strikeInS >= 0) {
          strikeInS -= dt;
          if (strikeInS < 0) strike(reveal);
          return;
        }
        if (revealS < 0) return;
        revealS += dt;
        const passed = revealS > reveal.minS && lightning.flash < 0.05;
        if (passed || revealS > reveal.maxS) {
          figure.root.position.y = PARKED_Y;
          shown = false;
          revealS = -1;
        }
      },
    }),
    exposeDebugState('slice', () => ({
      alongM: Math.round(alongM),
      furthestM: Math.round(furthestM),
      stage: fired,
      figure: shown,
    })),
    exposeDebug('slice', {
      /** A spot `m` along the highway, on the ground, facing along it: [x, y, z, yawDeg]. */
      at: (m: number) => {
        pointOnPolyline(road, m, point);
        return [
          point.x,
          heightAt(point.x, point.z),
          point.z,
          Math.atan2(-point.dirX, -point.dirZ) * DEG,
        ];
      },
      /** Fires the reveal now, from where the player is. */
      reveal: () => {
        const stage = stages.find((s) => s.reveal);
        if (stage?.reveal) doReveal(stage.reveal);
      },
    }),
  ];
  return () => {
    for (const remove of removers) remove();
    deps.parent.remove(figure.root);
    figure.dispose();
    weather.release(0);
  };
}
