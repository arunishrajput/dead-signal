import { ROAD_TUNING } from '@content/tuning/roads';
import { ROADSIDE_TUNING } from '@content/tuning/roadside';
import { KALAGHAT_ROADSIDE } from '@content/world/roadside';
import type { LoadedFont, LoadedModel } from '@engine/assets';
import { log } from '@engine/core/log';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { COLLISION } from '@engine/physics/groups';
import type { Collider } from '@engine/physics/rapier';
import { removeColliders } from '@engine/physics/rapier';
import { warmInPlace } from '@engine/render/precompile';
import { useAssets } from '@game/assets/AssetProvider';
import type { AssetId } from '@generated/assets';
import { useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { useEffect } from 'react';
import { Quaternion, Vector3 } from 'three/webgpu';
import { planRoads } from './roads';
import { planRoadside } from './roadside';
import { createRoadsideMeshes } from './roadside-meshes';
import type { BoardFace } from './sign-atlas';
import { createSignAtlas } from './sign-atlas';
import type { SurfaceMap } from './surface-map';
import type { OpenWorld } from './world-level';
import type { WorldUniforms } from './world-uniforms';

type WorldRoadsideProps = {
  readonly world: OpenWorld;
  readonly surfaces: SurfaceMap;
  /** The weather's wetness (P7.5). */
  readonly uniforms: WorldUniforms;
  /** Called once the models and fonts have loaded (or the wait ran out) and the meshes exist. */
  readonly onReady: () => void;
};

const roadsideLog = log.logger('roadside');
/** Give up waiting for models and fonts after this long: what loaded shows. */
const ASSET_WAIT_MS = 20_000;
const FONTS = { road: 'font/mukta-bold-01', painted: 'font/kalam-bold-01' } as const;
/** Line sizes on a kilometre stone's face: place, place in English, the number. */
const PLAQUE_LINES = [0.22, 0.17, 0.4] as const;
const PLAQUE_SIZE_M = [0.44, 0.36] as const;
/** Boards whose bottom is below this stop the player (higher ones they walk under). */
const HEAD_M = 2;

const _q = new Quaternion();
const _up = new Vector3(0, 1, 0);
const _v = new Vector3();

/**
 * The roadside furniture (P5.7, ARCHITECTURE §10.2): the power line, crash barriers, signboards
 * (painted into one atlas with the bundled Devanagari fonts), kilometre-stone faces and the
 * abandoned vehicles, placed by `planRoadside` and drawn by `createRoadsideMeshes`. Static
 * colliders for poles, barriers, sign posts, low boards and vehicles, created once and removed
 * only on unmount. Debug: `__DS__.state().roadside`, `__DS__.roadside`.
 */
export function WorldRoadside(props: WorldRoadsideProps): null {
  const { world, surfaces, uniforms, onReady } = props;
  const assets = useAssets();
  const scene = useThree((s) => s.scene);
  const { world: physics, rapier } = useRapier();

  useEffect(() => {
    let cancelled = false;
    const cleanups: (() => void)[] = [];
    const started = performance.now();
    const roads = planRoads(world);
    const plan = planRoadside(world, roads.milestones, KALAGHAT_ROADSIDE, ROADSIDE_TUNING);

    const held: AssetId[] = [];
    const hold = <T,>(id: AssetId, load: (id: AssetId) => Promise<T>): Promise<[AssetId, T]> =>
      load(id).then((value) => {
        held.push(id);
        return [id, value] as [AssetId, T];
      });
    cleanups.push(() => {
      for (const id of held) assets.release(id);
    });
    const modelIds = [
      ROADSIDE_TUNING.poles.asset,
      ...new Set(KALAGHAT_ROADSIDE.vehicles.map((v) => v.asset)),
    ] as AssetId[];
    const loads = Promise.allSettled([
      ...modelIds.map((id) => hold(id, assets.acquireModel)),
      ...Object.values(FONTS).map((id) => hold(id as AssetId, assets.acquireFont)),
    ]);
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), ASSET_WAIT_MS));

    const start = (loaded: ReadonlyMap<string, LoadedModel | LoadedFont>): void => {
      if (cancelled) return;
      const model = (id: string): LoadedModel | null => {
        const v = loaded.get(id);
        return v && 'scene' in v ? v : null;
      };
      const font = (id: string, fallback: string): string => {
        const v = loaded.get(id);
        return v && 'family' in v ? v.family : fallback;
      };
      for (const id of [...modelIds, ...Object.values(FONTS)]) {
        if (!loaded.has(id)) roadsideLog.warn(`${id} missing`);
      }

      const faces: BoardFace[] = [
        ...plan.signs.map((s) => ({
          key: s.def.id,
          kind: s.def.kind,
          sizeM: s.def.sizeM,
          lines: s.def.lines.map((l, i) => ({ text: s.lines[i] ?? l.text, size: l.size })),
        })),
        ...plan.plaques.map((p, i) => ({
          key: `plaque:${i}`,
          kind: 'plaque' as const,
          sizeM: PLAQUE_SIZE_M,
          lines: p.lines.map((text, j) => ({ text, size: PLAQUE_LINES[j] ?? 0.2 })),
        })),
      ];
      const atlas = createSignAtlas(
        faces,
        {
          road: font(FONTS.road, 'sans-serif'),
          painted: font(FONTS.painted, 'serif'),
        },
        ROADSIDE_TUNING.signs,
      );
      cleanups.push(() => atlas.dispose());
      const vehicles = new Map<string, LoadedModel>();
      for (const v of KALAGHAT_ROADSIDE.vehicles) {
        const m = model(v.asset);
        if (m) vehicles.set(v.asset, m);
      }
      const meshes = createRoadsideMeshes({
        plan,
        tuning: ROADSIDE_TUNING,
        milestones: ROAD_TUNING.milestones,
        pole: model(ROADSIDE_TUNING.poles.asset),
        vehicles,
        atlas,
        wetness: uniforms.wetness,
      });
      scene.add(meshes.group);
      cleanups.push(warmInPlace(meshes.group), () => meshes.dispose());

      const colliders = createColliders(plan, meshes.vehicleBoxes);
      cleanups.push(() => {
        for (const c of colliders) surfaces.delete(c.handle);
        removeColliders(physics, colliders);
      });

      cleanups.push(
        exposeDebugState('roadside', () => ({ ...meshes.counts, colliders: colliders.length })),
        exposeDebug('roadside', {
          stats: () => ({ ...meshes.counts, colliders: colliders.length }),
          visible: (on: boolean) => {
            meshes.group.visible = on;
          },
          /** Poles as [x, y, z] (screenshots, tests). */
          poles: () => plan.poles.map((p) => [p.x, p.y, p.z] as const),
          /** Signs as [id, x, y, z, yaw]. */
          signs: () => plan.signs.map((s) => [s.def.id, s.x, s.y, s.z, s.yaw] as const),
          /** Vehicles as [id, x, y, z, yaw]. */
          vehicles: () => plan.vehicles.map((v) => [v.def.id, v.x, v.y, v.z, v.yaw] as const),
          /** Barrier runs as their first point [x, y, z] and length in points. */
          barriers: () =>
            plan.barriers.map((b) => [b.points[0], b.points[1], b.points[2], b.points.length / 3]),
        }),
      );
      roadsideLog.info(
        `${plan.poles.length} poles, ${plan.spans.length} wires, ${meshes.counts.barrierM} m of barrier, ` +
          `${plan.signs.length} signs, ${meshes.counts.vehicles} vehicles, ${colliders.length} colliders ` +
          `(${(performance.now() - started).toFixed(0)} ms)`,
      );
      onReady();
    };

    /** Static colliders: poles, barrier segments, sign posts and low boards, vehicles. */
    const createColliders = (
      p: typeof plan,
      boxes: ReturnType<typeof createRoadsideMeshes>['vehicleBoxes'],
    ): Collider[] => {
      const out: Collider[] = [];
      const add = (
        desc: ReturnType<typeof rapier.ColliderDesc.cuboid>,
        surface: Parameters<SurfaceMap['set']>[1],
      ): void => {
        const c = physics.createCollider(desc.setCollisionGroups(COLLISION.worldStatic));
        surfaces.set(c.handle, surface);
        out.push(c);
      };
      const rot = (yaw: number) => {
        _q.setFromAxisAngle(_up, yaw);
        return { x: _q.x, y: _q.y, z: _q.z, w: _q.w };
      };
      const pole = ROADSIDE_TUNING.poles.collider;
      for (const pl of p.poles) {
        add(
          rapier.ColliderDesc.capsule(pole.heightM / 2 - pole.radiusM, pole.radiusM).setTranslation(
            pl.x,
            pl.y + pole.heightM / 2,
            pl.z,
          ),
          'stone',
        );
      }
      const b = ROADSIDE_TUNING.barriers;
      const metal = ROADSIDE_TUNING.colliders.metal;
      for (const run of p.barriers) {
        const n = run.points.length / 3;
        for (let i = 1; i < n; i++) {
          const ax = run.points[(i - 1) * 3] ?? 0;
          const az = run.points[(i - 1) * 3 + 2] ?? 0;
          const bx = run.points[i * 3] ?? 0;
          const bz = run.points[i * 3 + 2] ?? 0;
          const y = Math.min(run.points[(i - 1) * 3 + 1] ?? 0, run.points[i * 3 + 1] ?? 0);
          const len = Math.hypot(bx - ax, bz - az);
          if (len < 0.05) continue;
          add(
            rapier.ColliderDesc.cuboid(
              0.08,
              (b.rail.heightM + b.rail.sizeM / 2) / 2,
              len / 2 + 0.05,
            )
              .setTranslation(
                (ax + bx) / 2,
                y + (b.rail.heightM + b.rail.sizeM / 2) / 2,
                (az + bz) / 2,
              )
              .setRotation(rot(Math.atan2(bx - ax, bz - az))),
            metal,
          );
        }
      }
      const postW = ROADSIDE_TUNING.signs.post.widthM;
      const depth = ROADSIDE_TUNING.signs.boardDepthM;
      for (const s of p.signs) {
        const [w, h] = s.def.sizeM;
        const c = Math.cos(s.yaw);
        const sn = Math.sin(s.yaw);
        // A local point (x, z) on the sign, in world space (yaw about +y).
        const at = (x: number, z: number) =>
          _v.set(s.x + x * c + z * sn, s.y, s.z - x * sn + z * c);
        const xs = s.def.posts === 2 ? [-w / 2 + 0.2, w / 2 - 0.2] : s.def.posts === 1 ? [0] : [];
        for (const px of xs) {
          const tall = s.def.liftM + h;
          const q = at(px, -depth / 2 - postW / 2);
          add(
            rapier.ColliderDesc.cuboid(postW / 2, tall / 2, postW / 2)
              .setTranslation(q.x, s.y + tall / 2, q.z)
              .setRotation(rot(s.yaw)),
            metal,
          );
        }
        if (s.def.liftM < HEAD_M) {
          const q = at(0, 0);
          add(
            rapier.ColliderDesc.cuboid(w / 2, h / 2, Math.max(depth, 0.06) / 2)
              .setTranslation(q.x, s.y + s.def.liftM + h / 2, q.z)
              .setRotation(rot(s.yaw)),
            metal,
          );
        }
      }
      p.vehicles.forEach((v, i) => {
        const box = boxes[i];
        if (!box || box.isEmpty()) return;
        const size = box.getSize(new Vector3());
        const centre = box.getCenter(new Vector3());
        const c = Math.cos(v.yaw);
        const sn = Math.sin(v.yaw);
        add(
          rapier.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2)
            .setTranslation(
              v.x + centre.x * c + centre.z * sn,
              v.y + centre.y,
              v.z - centre.x * sn + centre.z * c,
            )
            .setRotation(rot(v.yaw)),
          metal,
        );
      });
      return out;
    };

    Promise.race([loads, timeout]).then((results) => {
      const loaded = new Map<string, LoadedModel | LoadedFont>();
      for (const r of results ?? []) {
        if (r.status === 'fulfilled')
          loaded.set(r.value[0], r.value[1] as LoadedModel | LoadedFont);
      }
      start(loaded);
    });

    return () => {
      cancelled = true;
      for (const cleanup of cleanups.reverse()) cleanup();
    };
  }, [world, surfaces, uniforms, onReady, assets, scene, physics, rapier]);

  return null;
}
