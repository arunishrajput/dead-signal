import { KIT_SLOTS } from '@content/schemas/kit.schema';
import type { LoadedTextureSet } from '@engine/assets';
import { log } from '@engine/core/log';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { COLLISION } from '@engine/physics/groups';
import type { Collider } from '@engine/physics/rapier';
import { removeColliders } from '@engine/physics/rapier';
import { useTextureSets } from '@game/assets/useAsset';
import { batchKit } from '@game/buildings/kit-batch';
import { placeColliders } from '@game/buildings/kit-colliders';
import type { KitMaterials } from '@game/buildings/kit-materials';
import { createKitMaterials, kitTextureIds } from '@game/buildings/kit-materials';
import { kitShowcase } from '@game/buildings/kit-showcase';
import type { KitSlot } from '@game/buildings/kit-types';
import type { SurfaceMap } from '@game/world/surface-map';
import type { AssetId } from '@generated/assets';
import { useRapier } from '@react-three/rapier';
import type { ReactElement } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { BufferGeometry, Group, UniformNode } from 'three/webgpu';

const kitLog = log.logger('kit');
/** Draw what loaded after this long rather than nothing (a texture set failed to load). */
const TEXTURE_WAIT_MS = 15_000;

type KitShowcaseProps = {
  /** The level's markers: where the samples and rows stand. */
  readonly markers: Readonly<Record<string, readonly [number, number, number]>>;
  /** The weather's wetness (P7.5). */
  readonly wetness: UniformNode<'float', number>;
  /** Where the kit's colliders register their surfaces. */
  readonly surfaces: SurfaceMap;
};

/**
 * `?level=kit` (P10.1, ARCHITECTURE §10.4): every kit piece in rows and three assembled samples,
 * batched into one mesh per surface slot (`batchKit`) with the shared slot materials
 * (`createKitMaterials`) and the pieces' colliders made straight on the Rapier world. Must sit
 * inside `<Physics>`. Debug: `__DS__.kit.stats()` → `{ ready, pieces, draws, triangles,
 * colliders, perSlot }`, `__DS__.kit.visible(on)`; `__DS__.state().kit`.
 */
export function KitShowcase({ markers, wetness, surfaces }: KitShowcaseProps): ReactElement | null {
  const { world, rapier } = useRapier();
  const placed = useMemo(() => kitShowcase(markers), [markers]);
  const geometries = useMemo(() => batchKit(placed), [placed]);
  useEffect(
    () => () => {
      for (const g of Object.values(geometries)) g.dispose();
    },
    [geometries],
  );

  // Materials once every texture set has loaded (or the wait ran out): one compile per slot.
  const ids = useMemo(() => kitTextureIds() as AssetId[], []);
  const sets = useTextureSets(ids);
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setTimedOut(true), TEXTURE_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  const loaded = sets.every((s) => s !== null);
  const materials = useMemo((): KitMaterials | null => {
    if (!loaded && !timedOut) return null;
    const textures = new Map<string, LoadedTextureSet>();
    ids.forEach((id, i) => {
      const set = sets[i];
      if (set) textures.set(id, set);
      else kitLog.warn(`${id} missing: its slot draws flat`);
    });
    return createKitMaterials({ textures, wetness });
  }, [loaded, timedOut, ids, sets, wetness]);
  useEffect(() => () => materials?.dispose(), [materials]);

  useEffect(() => {
    const boxes = placeColliders(placed);
    const colliders: Collider[] = [];
    for (const box of boxes) {
      const [x, y, z, w] = box.rotation;
      const c = world.createCollider(
        rapier.ColliderDesc.cuboid(box.half[0], box.half[1], box.half[2])
          .setTranslation(box.center[0], box.center[1], box.center[2])
          .setRotation({ x, y, z, w })
          .setCollisionGroups(COLLISION.worldStatic),
      );
      surfaces.set(c.handle, box.surface);
      colliders.push(c);
    }
    kitLog.info(`${placed.length} pieces, ${colliders.length} colliders`);
    return () => {
      for (const c of colliders) surfaces.delete(c.handle);
      removeColliders(world, colliders);
    };
  }, [placed, world, rapier, surfaces]);

  const group = useRef<Group>(null);
  useEffect(() => {
    const perSlot = Object.fromEntries(
      Object.entries(geometries).map(([slot, g]) => [slot, (g.getIndex()?.count ?? 0) / 3]),
    );
    const stats = () => ({
      ready: materials !== null,
      pieces: placed.length,
      draws: materials ? Object.keys(geometries).length : 0,
      triangles: Object.values(perSlot).reduce((n, t) => n + t, 0),
      colliders: placed.reduce((n, p) => n + p.piece.colliders.length, 0),
      perSlot,
    });
    const removers = [
      exposeDebugState('kit', stats),
      exposeDebug('kit', {
        stats,
        visible: (on: boolean) => {
          if (group.current) group.current.visible = on;
        },
      }),
    ];
    return () => {
      for (const remove of removers) remove();
    };
  }, [geometries, placed, materials]);

  if (!materials) return null;
  return (
    <group ref={group} name="kit">
      {KIT_SLOTS.map((slot) => (
        <KitMesh key={slot} slot={slot} geometry={geometries[slot]} materials={materials} />
      ))}
    </group>
  );
}

type KitMeshProps = {
  readonly slot: KitSlot;
  readonly geometry: BufferGeometry | undefined;
  readonly materials: KitMaterials;
};

function KitMesh({ slot, geometry, materials }: KitMeshProps): ReactElement | null {
  if (!geometry) return null;
  return (
    <mesh
      name={`kit:${slot}`}
      geometry={geometry}
      material={materials.materials[slot]}
      castShadow
      receiveShadow
    />
  );
}
