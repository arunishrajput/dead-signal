import type { PoolDef } from '@content/schemas/pool.schema';
import { POOLS } from '@content/world/pools';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebugState } from '@engine/debug/ds';
import { COLLISION } from '@engine/physics/groups';
import type { Collider } from '@engine/physics/rapier';
import { isLive, removeColliders } from '@engine/physics/rapier';
import { warmInPlace } from '@engine/render/precompile';
import { useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { useEffect, useRef } from 'react';
import { Color, Group, Mesh, MeshStandardNodeMaterial, PlaneGeometry } from 'three/webgpu';
import { barrierUp, stepLevel } from './pools';
import type { OpenWorld } from './world-level';

const DEG = Math.PI / 180;
/** Barriers that are down wait this far below their place (out of everyone's way). */
const PARK_DROP_M = 10_000;

type WorldPoolsProps = {
  readonly world: OpenWorld;
  /** The surface the story asks of a pool now (GameRoot: its levels' conditions). */
  readonly targetY: (def: PoolDef) => number;
};

type Live = {
  readonly def: PoolDef;
  readonly mesh: Mesh;
  /** The POI's origin (the pad's height) and its yaw, rad. */
  readonly origin: { readonly x: number; readonly y: number; readonly z: number };
  readonly yaw: number;
  readonly barriers: {
    readonly collider: Collider;
    readonly center: [number, number, number];
    footY: number;
    up: boolean;
  }[];
  y: number;
  target: number;
};

/**
 * Standing water (P17.1, `content/world/pools.ts`): each pool a dark, glossy surface over its
 * rectangle that eases to the level the story asks for (`world.pools`, update: the baoli's tank
 * draining as its valves turn; a load starts at the asked level, no draining). While the water
 * stands over a flight's foot, a wall only the player meets closes that flight's top step
 * (`COLLISION.playerOnly`: never removed in play, parked below the world when down). Debug:
 * `__DS__.state().pools`.
 */
export function WorldPools({ world, targetY }: WorldPoolsProps): null {
  const scheduler = useScheduler();
  const scene = useThree((s) => s.scene);
  const { world: physics, rapier } = useRapier();
  const target = useRef(targetY);
  target.current = targetY;

  useEffect(() => {
    const root = new Group();
    root.name = 'pools';
    scene.add(root);
    const geometries: PlaneGeometry[] = [];
    const materials: MeshStandardNodeMaterial[] = [];
    const colliders: Collider[] = [];
    const pools: Live[] = [];
    for (const def of POOLS) {
      const poi = world.layout.pois.find((p) => p.id === def.poi);
      if (!poi) continue;
      const [px, pz] = poi.position;
      const origin = { x: px, y: world.terrain.height(px, pz), z: pz };
      const yaw = poi.yawDeg * DEG;
      const { x0, z0, x1, z1 } = def.rect;
      const geometry = new PlaneGeometry(x1 - x0, z1 - z0);
      geometry.rotateX(-Math.PI / 2);
      geometry.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
      const material = new MeshStandardNodeMaterial({
        color: new Color(def.color),
        roughness: def.roughness,
        metalness: 0,
      });
      const mesh = new Mesh(geometry, material);
      mesh.name = def.id;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.rotation.y = yaw;
      root.add(mesh);
      geometries.push(geometry);
      materials.push(material);
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      const barriers = def.barriers.map((b) => {
        const [bx, by, bz] = b.at;
        const by0 = b.yawDeg * DEG + yaw;
        const half = Math.sin(by0 / 2);
        const center: [number, number, number] = [
          origin.x + bx * cos + bz * sin,
          origin.y + by + b.heightM / 2,
          origin.z - bx * sin + bz * cos,
        ];
        const collider = physics.createCollider(
          rapier.ColliderDesc.cuboid(b.widthM / 2, b.heightM / 2, 0.1)
            .setTranslation(center[0], center[1] - PARK_DROP_M, center[2])
            .setRotation({ x: 0, y: half, z: 0, w: Math.cos(by0 / 2) })
            .setCollisionGroups(COLLISION.playerOnly),
        );
        colliders.push(collider);
        return { collider, center, footY: b.footY, up: false };
      });
      pools.push({ def, mesh, origin, yaw, barriers, y: Number.NaN, target: Number.NaN });
    }
    const place = { x: 0, y: 0, z: 0 };
    const setBarriers = (p: Live): void => {
      for (const b of p.barriers) {
        const up = barrierUp(p.def, b.footY, p.y);
        if (up === b.up || !isLive(b.collider)) continue;
        b.up = up;
        place.x = b.center[0];
        place.y = b.center[1] - (up ? 0 : PARK_DROP_M);
        place.z = b.center[2];
        b.collider.setTranslation(place);
      }
    };
    const removers = [
      scheduler.register({
        id: 'world.pools',
        phase: 'update',
        order: 47,
        enabled: true,
        update: (_ctx, dt) => {
          for (const p of pools) {
            p.target = target.current(p.def);
            p.y = Number.isNaN(p.y) ? p.target : stepLevel(p.y, p.target, p.def.drainMPerS, dt);
            p.mesh.position.set(p.origin.x, p.origin.y + p.y, p.origin.z);
            setBarriers(p);
          }
        },
      }),
      exposeDebugState('pools', () =>
        pools.map((p) => ({
          id: p.def.id,
          y: p.y,
          target: p.target,
          barriersUp: p.barriers.filter((b) => b.up).length,
        })),
      ),
    ];
    const unwarm = warmInPlace(root);
    return () => {
      for (const remove of removers) remove();
      unwarm();
      scene.remove(root);
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      removeColliders(physics, colliders);
    };
  }, [world, scene, scheduler, physics, rapier]);
  return null;
}
