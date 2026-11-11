import { itemDef } from '@content/items/items';
import type { VerbId } from '@content/schemas/interaction.schema';
import type { ItemId, ItemUse } from '@content/schemas/item.schema';
import { PROTECTION_TUNING } from '@content/tuning/protections';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { queryGroups } from '@engine/physics/groups';
import { useAssets } from '@game/assets/AssetProvider';
import type { Weather } from '@game/atmosphere/weather';
import type { GameEventBus } from '@game/events';
import type { Interactable, InteractableRegistry } from '@game/interaction/registry';
import type { InventoryService } from '@game/items/inventory-service';
import type { ItemModel } from '@game/items/item-models';
import { buildProceduralItem, createItemModel } from '@game/items/item-models';
import { useLevelEnv } from '@game/level/level-env';
import type { OverlayStore } from '@game/stores/overlay.store';
import { closeOverlay } from '@game/stores/overlay.store';
import { useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { useEffect, useState } from 'react';
import type { Object3D } from 'three/webgpu';
import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Line,
  LineBasicNodeMaterial,
  LineSegments,
  Vector3,
} from 'three/webgpu';
import type { DiyaFlame } from './placed';
import { createDiyaFlame, createPlacedRoot, createSaltStrip, driveNail } from './placed';
import type { Ward, Wards } from './wards';
import { saltLine } from './wards';

const T = PROTECTION_TUNING;
/** Placement rays: the static world (ground, floors, walls, door frames), never bodies. */
const GROUND = queryGroups(['WORLD_STATIC']);
const PLACING_USES = ['placeDiya', 'driveNail', 'pourSalt'] as const;
type PlacingUse = (typeof PLACING_USES)[number];
const ITEM_OF: Record<PlacingUse, ItemId> = {
  placeDiya: 'item:diya-filled',
  driveNail: 'item:nail',
  pourSalt: 'item:salt',
};
const VERB_OF: Record<PlacingUse, VerbId> = {
  placeDiya: 'place',
  driveNail: 'driveNail',
  pourSalt: 'pourSalt',
};
const HOLD_OF: Record<PlacingUse, number> = {
  placeDiya: T.diya.holdS,
  driveNail: T.nail.holdS,
  pourSalt: T.salt.growS,
};
const isPlacing = (use: ItemUse): use is PlacingUse =>
  (PLACING_USES as readonly string[]).includes(use);

type PlacedDiya = {
  readonly id: string;
  readonly at: Vector3;
  readonly model: ItemModel;
  readonly flame: DiyaFlame;
  lit: boolean;
  /** Oil left, s (0: spent). */
  oilS: number;
  /** Time spent uncovered in rain since it was lit, s. */
  rainS: number;
  unregister: (() => void) | null;
};

type Placed = {
  readonly ward: Ward;
  /** Its ground's height (the rain's shelter test). */
  readonly y: number;
  remainingS: number;
  readonly dispose: () => void;
};

export type ProtectionsProps = {
  readonly registry: InteractableRegistry;
  readonly inventory: InventoryService;
  readonly overlay: OverlayStore;
  readonly events: GameEventBus;
  readonly input: { held(action: 'interact'): boolean; released(action: 'interact'): boolean };
  readonly weather: Weather;
  /** The wards in force (GameRoot's: the creatures read them, P13). */
  readonly wards: Wards;
  /**
   * A nail used from the jhola is first held up at a creature (GDD §7.6: within 2 m of the
   * Chudail it repels her once and is spent): true when it did (no placing then).
   */
  readonly brandish?: () => boolean;
  /** Draw the wards' volumes (`?debug`; `__DS__.protections.show(on)`). */
  readonly debug: boolean;
};

/**
 * Folk protections placed by the player (P11.9, GDD §7.6). Using a filled diya, a nail or salt
 * from the jhola closes it and starts placing: the interaction system's focus is overridden by
 * the placement (its verb, its hold ring; the aimed spot within reach on level-enough ground, or
 * a door's frame for the nail). A diya goes down lit when there are matches (2.5 s; a match
 * spent) or unlit, to be lit later (1 s, a match); lit, it's a warm 6 m safe circle against
 * Pishach and Listeners and a lamp in the pool for 60 s, put out by rain when uncovered. A nail
 * in a door's frame bars the Chudail for 90 s; a salt line (grown while held, up to 3 m) bars
 * Pishach for 90 s, rain halving it. The wards (`protections.ts`) are what P13–P14's creatures
 * will read; events `protection:placed` and `protection:ended`. Debug: `__DS__.protections.{show(on),
 * place(use)}`, `__DS__.state().protections`; the volumes drawn with `?debug`.
 */
export function Protections(props: ProtectionsProps): null {
  const { registry, inventory, overlay, events, input, weather, wards, brandish, debug } = props;
  const scheduler = useScheduler();
  const assets = useAssets();
  const { lights, shelters } = useLevelEnv();
  const { world, rapier } = useRapier();
  const scene = useThree((s) => s.scene);
  const [camera] = useState(useThree((s) => s.camera));

  useEffect(() => {
    const root = createPlacedRoot();
    scene.add(root);
    const placed: Placed[] = [];
    const diyas: PlacedDiya[] = [];
    const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    const eye = new Vector3();
    const dir = new Vector3();
    const hit = new Vector3();
    const normal = new Vector3();
    const minUp = Math.cos((T.maxSlopeDeg * Math.PI) / 180);
    let mode: PlacingUse | null = null;
    let valid = false;
    let next = 1;
    let nowS = 0;
    // The salt being poured this hold: how long it's been held, and whether it went down.
    let pourS = 0;
    let poured = false;
    let live = true;

    // The previews: a diya, a nail, a strip of salt.
    const ghost = new Group();
    ghost.name = 'placing';
    ghost.visible = false;
    root.add(ghost);
    // Loaded on the first diya placed (not at mount: every level mounts this, the asset viewer
    // too, which counts what's held).
    let ghostDiya: ItemModel | null = null;
    let ghostLoading = false;
    const loadGhostDiya = (): void => {
      if (ghostDiya || ghostLoading) return;
      ghostLoading = true;
      createItemModel(itemDef('item:diya-filled'), assets).then(
        (m) => {
          if (!live) return m.dispose();
          ghostDiya = m;
        },
        () => {
          ghostLoading = false;
        },
      );
    };
    const ghostNail = buildProceduralItem('nail');
    const ghostSalt = createSaltStrip();

    // The debug volumes.
    const volumes = new Group();
    volumes.name = 'ward-volumes';
    volumes.visible = debug;
    root.add(volumes);
    const volumeMaterial = new LineBasicNodeMaterial({ color: 0x7fdc8a });
    const drawVolume = (ward: Ward, y: number): Object3D => {
      const g = new BufferGeometry();
      const s = ward.shape;
      if (s.kind === 'circle') {
        const pts: number[] = [];
        // A closed `Line` (three's WebGPU renderer has no LineLoop): the first point again last.
        for (let i = 0; i <= 48; i++) {
          const a = (i / 48) * Math.PI * 2;
          pts.push(s.x + Math.cos(a) * s.radiusM, y + 0.05, s.z + Math.sin(a) * s.radiusM);
        }
        g.setAttribute('position', new Float32BufferAttribute(pts, 3));
        return new Line(g, volumeMaterial);
      }
      g.setAttribute(
        'position',
        new Float32BufferAttribute([s.ax, y + 0.05, s.az, s.bx, y + 0.05, s.bz], 3),
      );
      return new LineSegments(g, volumeMaterial);
    };
    const volumeOf = new Map<string, Object3D>();
    const addWard = (ward: Ward, y: number): void => {
      wards.add(ward);
      const v = drawVolume(ward, y);
      v.name = ward.id;
      volumes.add(v);
      volumeOf.set(ward.id, v);
    };
    const endWard = (id: string, cause: 'expired' | 'rain' | 'burnt'): void => {
      const ward = wards.end(id);
      const v = volumeOf.get(id);
      if (v) {
        v.removeFromParent();
        (v as Line).geometry.dispose();
        volumeOf.delete(id);
      }
      if (ward) events.emit('protection:ended', { id, source: ward.source, cause });
    };

    const aim = (): boolean => {
      camera.updateMatrixWorld();
      camera.getWorldPosition(eye);
      camera.getWorldDirection(dir);
      ray.origin.x = eye.x;
      ray.origin.y = eye.y;
      ray.origin.z = eye.z;
      ray.dir.x = dir.x;
      ray.dir.y = dir.y;
      ray.dir.z = dir.z;
      const h = world.castRayAndGetNormal(ray, T.reachM, true, undefined, GROUND);
      if (!h) return false;
      hit.copy(eye).addScaledVector(dir, h.timeOfImpact);
      normal.set(h.normal.x, h.normal.y, h.normal.z);
      if (mode === 'driveNail') {
        // A door's frame: a door's focus point close by, on a wall-like face.
        if (Math.abs(normal.y) > 0.5) return false;
        const near: Interactable[] = [];
        registry.near(hit, near);
        return near.some(
          (i) => i.kind === 'open' && Math.hypot(i.point.x - hit.x, i.point.z - hit.z) < 0.9,
        );
      }
      return normal.y >= minUp;
    };

    const yaw = (): number => Math.atan2(-dir.x, -dir.z);

    const spendPlacing = (use: PlacingUse): boolean => inventory.spend(ITEM_OF[use]);

    const placeDiya = (at: Vector3, lit: boolean): void => {
      const id = `diya:${next++}`;
      const flame = createDiyaFlame(lights, at.x, at.y, at.z, next * 7919);
      root.add(flame.mesh);
      const holder = new Group();
      holder.position.copy(at);
      root.add(holder);
      createItemModel(itemDef('item:diya-filled'), assets).then(
        (model) => {
          if (!live) return model.dispose();
          holder.add(model.object);
          const d: PlacedDiya = {
            id,
            at: at.clone(),
            model,
            flame,
            lit: false,
            oilS: T.diya.burnS,
            rainS: 0,
            unregister: null,
          };
          diyas.push(d);
          if (lit) light(d);
          else offerLight(d);
        },
        () => flame.dispose(),
      );
      events.emit('protection:placed', {
        id,
        source: 'diya',
        pos: { x: at.x, y: at.y, z: at.z },
      });
    };

    const light = (d: PlacedDiya): void => {
      d.unregister?.();
      d.unregister = null;
      d.lit = true;
      d.rainS = 0;
      d.flame.setLit(true);
      addWard(
        {
          id: d.id,
          source: 'diya',
          shape: { kind: 'circle', x: d.at.x, z: d.at.z, radiusM: T.diya.radiusM },
          against: ['pishach', 'listener'],
          endsAtS: Number.POSITIVE_INFINITY,
        },
        d.at.y,
      );
      events.emit('diya:lit', { id: d.id, pos: { x: d.at.x, y: d.at.y, z: d.at.z } });
    };
    const putOut = (d: PlacedDiya, cause: 'rain' | 'burnt'): void => {
      d.lit = false;
      d.flame.setLit(false);
      endWard(d.id, cause);
      if (d.oilS > 0) offerLight(d);
    };
    /** An unlit diya with oil: lit by hand with a match. */
    const offerLight = (d: PlacedDiya): void => {
      if (d.unregister) return;
      d.unregister = registry.add({
        id: `poi:player/${d.id}`,
        kind: 'use',
        point: { x: d.at.x, y: d.at.y + 0.05, z: d.at.z },
        verb: () => 'light',
        holdS: () => T.diya.lightHoldS,
        available: () => !d.lit && d.oilS > 0 && inventory.count('item:matches') > 0,
        hint: d.model.object,
        interact: () => {
          if (inventory.spend('item:matches')) light(d);
        },
      });
    };

    const place = (lengthM?: number): void => {
      const use = mode;
      if (!use || !valid) return;
      if (use === 'pourSalt') {
        if (poured) return;
        const len = Math.min(T.salt.maxM, lengthM ?? T.salt.maxM);
        if (len < T.salt.minM || !spendPlacing(use)) return;
        poured = true;
        const line = saltLine(hit.x, hit.z, yaw(), len);
        const strip = createSaltStrip();
        strip.set(line.ax, line.az, line.bx, line.bz, hit.y);
        root.add(strip.mesh);
        const ward: Ward = {
          id: `salt:${next++}`,
          source: 'salt',
          shape: { kind: 'line', ...line },
          against: ['pishach'],
          endsAtS: Number.POSITIVE_INFINITY,
        };
        addWard(ward, hit.y);
        placed.push({ ward, y: hit.y, remainingS: T.salt.durationS, dispose: strip.dispose });
        events.emit('protection:placed', {
          id: ward.id,
          source: 'salt',
          pos: { x: hit.x, y: hit.y, z: hit.z },
        });
      } else if (use === 'placeDiya') {
        if (!spendPlacing(use)) return;
        const lit = inventory.spend('item:matches');
        placeDiya(hit.clone(), lit);
      } else {
        if (!spendPlacing(use)) return;
        const nail = buildProceduralItem('nail');
        driveNail(nail.object, hit, normal);
        root.add(nail.object);
        // The threshold: along the wall through the doorway, a door's width.
        const along = new Vector3(0, 1, 0).cross(normal).normalize();
        const ward: Ward = {
          id: `nail:${next++}`,
          source: 'nail',
          shape: {
            kind: 'line',
            ax: hit.x - along.x * 0.6,
            az: hit.z - along.z * 0.6,
            bx: hit.x + along.x * 0.6,
            bz: hit.z + along.z * 0.6,
          },
          against: ['chudail'],
          endsAtS: Number.POSITIVE_INFINITY,
        };
        addWard(ward, hit.y);
        // The nail stays in the frame after its ward has gone.
        placed.push({ ward, y: hit.y, remainingS: T.nail.durationS, dispose: () => {} });
        events.emit('protection:placed', {
          id: ward.id,
          source: 'nail',
          pos: { x: hit.x, y: hit.y, z: hit.z },
        });
        disposeLater.push(nail.dispose);
      }
      // Keep placing while there's more to place; stop when it's spent.
      if (inventory.count(ITEM_OF[use]) === 0) stop();
    };
    const disposeLater: (() => void)[] = [];

    const placing: Interactable = {
      id: 'placing',
      kind: 'use',
      point: { x: 0, y: 0, z: 0 },
      verb: () => (mode ? VERB_OF[mode] : 'place'),
      holdS: () => (mode ? HOLD_OF[mode] : 0),
      available: () => valid,
      hint: null,
      interact: () => place(),
    };
    const start = (use: PlacingUse): void => {
      if (use === 'placeDiya') loadGhostDiya();
      mode = use;
      pourS = 0;
      poured = false;
      registry.override = placing;
    };
    const stop = (): void => {
      mode = null;
      valid = false;
      ghost.visible = false;
      if (registry.override === placing) registry.override = null;
    };

    const unsubscribe = [
      events.on('item:used', (e) => {
        if (e.use === 'driveNail' && brandish?.()) {
          inventory.spend(ITEM_OF.driveNail);
          closeOverlay(overlay);
        } else if (isPlacing(e.use)) {
          start(e.use);
          closeOverlay(overlay);
        } else if (e.use === 'lightMatch') {
          // Light the nearest unlit diya within reach.
          camera.getWorldPosition(eye);
          const d = diyas.find(
            (x) => !x.lit && x.oilS > 0 && x.at.distanceTo(eye) <= T.reachM + 0.5,
          );
          if (d && inventory.spend('item:matches')) light(d);
        }
      }),
      // Opening the jhola again puts the item back.
      overlay.subscribe((s) => {
        if (s.open?.id === 'jhola' && mode) stop();
      }),
    ];

    const removers = [
      scheduler.register({
        id: 'protections.place',
        phase: 'update',
        // Before the focus (20): the override's point is this frame's.
        order: 15,
        enabled: true,
        update: (_ctx, dtS) => {
          if (!mode) return;
          if (inventory.count(ITEM_OF[mode]) === 0) return stop();
          valid = aim();
          placing.point.x = hit.x;
          placing.point.y = hit.y;
          placing.point.z = hit.z;
          // The preview.
          ghost.clear();
          if (valid) {
            if (mode === 'placeDiya' && ghostDiya) {
              ghostDiya.object.position.copy(hit);
              ghost.add(ghostDiya.object);
            } else if (mode === 'driveNail') {
              driveNail(ghostNail.object, hit, normal);
              ghost.add(ghostNail.object);
            } else if (mode === 'pourSalt') {
              // Grows while `interact` is held; let go early, it's poured that long.
              if (input.held('interact') && !poured) pourS += dtS;
              const len = Math.max(T.salt.minM, (pourS / T.salt.growS) * T.salt.maxM);
              const line = saltLine(hit.x, hit.z, yaw(), Math.min(T.salt.maxM, len));
              ghostSalt.set(line.ax, line.az, line.bx, line.bz, hit.y);
              ghost.add(ghostSalt.mesh);
              if (input.released('interact') && !poured && pourS > 0) {
                place((pourS / T.salt.growS) * T.salt.maxM);
                pourS = 0;
              }
            }
          }
          ghost.visible = valid;
          if (!input.held('interact')) {
            pourS = 0;
            poured = false;
          }
        },
      }),
      scheduler.register({
        id: 'protections.tick',
        phase: 'update',
        order: 40,
        enabled: true,
        update: (ctx, dtS) => {
          nowS = ctx.elapsedS;
          const rain = weather.values.rain;
          for (const d of diyas) {
            d.flame.update();
            if (!d.lit) continue;
            d.oilS = Math.max(0, d.oilS - dtS);
            const exposed =
              rain >= T.diya.rainIntensity && !shelters.covers(d.at.x, d.at.y + 0.3, d.at.z);
            d.rainS = exposed ? d.rainS + dtS * rain : 0;
            if (d.oilS === 0) putOut(d, 'burnt');
            else if (d.rainS >= T.diya.rainOutS) putOut(d, 'rain');
          }
          for (let i = placed.length - 1; i >= 0; i--) {
            const p = placed[i] as Placed;
            // Rain wears salt down twice as fast where it falls (GDD: rain halves it).
            const sh = p.ward.shape;
            const mid =
              sh.kind === 'line' ? { x: (sh.ax + sh.bx) / 2, z: (sh.az + sh.bz) / 2 } : sh;
            const wet =
              p.ward.source === 'salt' &&
              rain >= T.diya.rainIntensity &&
              !shelters.covers(mid.x, p.y + 0.3, mid.z);
            p.remainingS -= dtS / (wet ? T.salt.rainFactor : 1);
            if (p.remainingS > 0) continue;
            placed.splice(i, 1);
            endWard(p.ward.id, 'expired');
            p.dispose();
          }
        },
      }),
      exposeDebug('protections', {
        show: (on: boolean) => {
          volumes.visible = on;
        },
        place: (use: PlacingUse) => start(use),
        wards: () => wards.list().map((w) => ({ ...w, shape: { ...w.shape } })),
      }),
      exposeDebugState('protections', () => ({
        placing: mode,
        valid,
        volumesShown: volumes.visible,
        wards: wards.list().map((w) => ({ id: w.id, source: w.source, shape: w.shape.kind })),
        diyas: diyas.map((d) => ({ id: d.id, lit: d.lit, oilS: d.oilS, rainS: d.rainS })),
        nowS,
      })),
    ];

    return () => {
      live = false;
      stop();
      for (const u of unsubscribe) u();
      for (const r of removers) r();
      for (const d of diyas) {
        d.unregister?.();
        d.flame.dispose();
        d.model.dispose();
      }
      for (const p of placed) p.dispose();
      for (const fn of disposeLater) fn();
      ghostDiya?.dispose();
      ghostNail.dispose();
      ghostSalt.dispose();
      for (const v of volumeOf.values()) (v as Line).geometry.dispose();
      volumeMaterial.dispose();
      root.removeFromParent();
      // The placed protections are gone with the scene: so are their wards.
      for (const w of [...wards.list()]) wards.end(w.id);
    };
  }, [
    scheduler,
    assets,
    lights,
    shelters,
    world,
    rapier,
    scene,
    camera,
    registry,
    inventory,
    overlay,
    events,
    input,
    weather,
    wards,
    brandish,
    debug,
  ]);

  return null;
}
