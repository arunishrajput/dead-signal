import { MASHAAL_TUNING } from '@content/tuning/mashaal';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import type { LocalLight } from '@engine/render/light-manager';
import { warmInPlace } from '@engine/render/precompile';
import type { GameEventBus } from '@game/events';
import type { InventoryService } from '@game/items/inventory-service';
import { buildProceduralItem } from '@game/items/item-models';
import { useLevelEnv } from '@game/level/level-env';
import type { PlayerPose } from '@game/player/pose';
import { kelvinToLinear } from '@game/world/poi-interiors';
import { useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import { clamp, mix, positionLocal, uniform, vec3, vec4 } from 'three/tsl';
import {
  AdditiveBlending,
  ConeGeometry,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  Vector3,
} from 'three/webgpu';
import { burnMashaal, createMashaalFire, lightMashaal, mashaalLevel } from './mashaal-fire';
import type { Wards } from './wards';

const T = MASHAAL_TUNING;
const DEG = Math.PI / 180;
const WARD_ID = 'mashaal';

export type MashaalProps = {
  readonly events: GameEventBus;
  readonly inventory: InventoryService;
  readonly wards: Wards;
  /** The player's feet: the fire's circle is about them. */
  readonly pose: PlayerPose;
};

/**
 * The mashaal (P17.2, GDD §7.6): carried (`item:mashaal`), it's lit at a pyre (using a `pyre` spot
 * with it); lit, it burns `burnS`, held low in the left hand, its flame and a warm moving lamp in
 * the light pool, and a fire circle of `fleeRadiusM` about the player that the Pishach flee
 * (the wards' diya rule, `source: 'mashaal'`, moved to him four times a second). Burnt out, it's
 * spent (`mashaal:burnt`). Its fire isn't saved. `player.mashaal` (update, after the camera).
 * Debug: `__DS__.mashaal.light()`, `__DS__.state().mashaal`.
 */
export function Mashaal({ events, inventory, wards, pose }: MashaalProps): null {
  const scheduler = useScheduler();
  const scene = useThree((s) => s.scene);
  // Pinned at mount (ARCHITECTURE §18): the hand follows the player's eye.
  const [camera] = useState(useThree((s) => s.camera));
  const { lights } = useLevelEnv();

  useEffect(() => {
    const fire = createMashaalFire();
    const root = new Group();
    root.name = 'mashaal';
    // Out of sight until lit (kept drawable so the warm-up compiles it behind the loading screen).
    const AWAY_Y = -10_000;
    root.position.y = AWAY_Y;
    const staff = buildProceduralItem('mashaal');
    // The staff (lying along +x, its head at +x) turned to point from the hand up and forward.
    const dir = new Vector3(T.headDir[0], T.headDir[1], T.headDir[2]).normalize();
    staff.object.quaternion.setFromUnitVectors(new Vector3(1, 0, 0), dir);
    root.add(staff.object);
    const [r, g, b] = kelvinToLinear(T.kelvin);
    const level = uniform(0);
    // Two crossed cones, a hot yellow core at the root going orange and thin toward the tip.
    const material = new MeshBasicNodeMaterial();
    const up = clamp(positionLocal.y.div(T.flameHeightM).add(0.5), 0, 1);
    const hot = mix(vec3(1, 0.86, 0.45), vec3(r, g, b), up);
    material.colorNode = vec4(hot.mul(level.mul(T.flameGlow)).mul(up.oneMinus()), 1);
    material.transparent = true;
    material.blending = AdditiveBlending;
    material.depthWrite = false;
    material.fog = false;
    const flameGeometry = new ConeGeometry(T.flameRadiusM, T.flameHeightM, 10, 1, true);
    const flame = new Group();
    for (const turn of [0, Math.PI / 2]) {
      const cone = new Mesh(flameGeometry, material);
      cone.rotation.y = turn;
      cone.castShadow = false;
      cone.position.y = T.flameHeightM * 0.42;
      flame.add(cone);
    }
    flame.position.copy(dir).multiplyScalar(T.headM);
    root.add(flame);
    scene.add(root);
    // A lamp in the pool that moves with the flame (the manager re-places it every frame).
    const lampAt: [number, number, number] = [0, 0, 0];
    const def = {
      position: lampAt,
      direction: [0, -1, 0] as const,
      color: [r, g, b] as const,
      intensity: T.candela,
      rangeM: T.rangeM,
      angle: Math.min(T.angleDeg, 89) * DEG,
      penumbra: T.penumbra,
      shadow: false,
      priority: 4,
      flicker: { kind: 'buzz', depth: T.flicker.depth, hz: T.flicker.hz } as const,
      seed: 1717,
      moving: true,
    };
    let lamp: LocalLight | null = null;
    let wardS = 0;
    const hand = new Vector3();
    const head = new Vector3();

    const placeWard = (): void => {
      wards.end(WARD_ID);
      wards.add({
        id: WARD_ID,
        source: 'mashaal',
        shape: { kind: 'circle', x: pose.x, z: pose.z, radiusM: T.fleeRadiusM },
        against: ['pishach'],
        endsAtS: Number.POSITIVE_INFINITY,
      });
    };
    const light = (): boolean => {
      if (inventory.count('item:mashaal') === 0 || !lightMashaal(fire, T.burnS)) return false;
      lamp = lights.add(def);
      wardS = 0;
      placeWard();
      events.emit('mashaal:lit', { burnS: T.burnS });
      return true;
    };
    const putOut = (spent: boolean): void => {
      fire.lit = false;
      fire.leftS = 0;
      lamp?.remove();
      lamp = null;
      root.position.y = AWAY_Y;
      level.value = 0;
      wards.end(WARD_ID);
      if (spent) {
        inventory.remove('item:mashaal', 1);
        events.emit('mashaal:burnt', {});
      }
    };

    const removers = [
      // Lit at a pyre's embers: the spot's own use, while he carries one.
      events.on('interactable:used', (e) => {
        if (e.tag === 'pyre') light();
      }),
      scheduler.register({
        id: 'player.mashaal',
        phase: 'update',
        // After player.camera (order 0), which places the eye this frame.
        order: 12,
        enabled: true,
        update: (ctx, dt) => {
          if (!fire.lit) return;
          // Gone from his hands some other way: the fire goes with it.
          if (inventory.count('item:mashaal') === 0) {
            putOut(false);
            return;
          }
          if (burnMashaal(fire, dt)) {
            putOut(true);
            return;
          }
          const [right, up, forward] = T.handOffsetM;
          hand.set(right, up, -forward).applyQuaternion(camera.quaternion).add(camera.position);
          root.position.copy(hand);
          root.quaternion.copy(camera.quaternion);
          // The flame stands up in the world whatever the view's pitch, and dances.
          flame.quaternion.copy(camera.quaternion).invert();
          head.copy(flame.position).applyQuaternion(root.quaternion).add(hand);
          // Ahead along the view's heading, level.
          const fx = -Math.sin(pose.yawRad);
          const fz = -Math.cos(pose.yawRad);
          lampAt[0] = head.x + fx * T.lightAheadM;
          lampAt[1] = head.y + T.lightRiseM;
          lampAt[2] = head.z + fz * T.lightAheadM;
          const k = mashaalLevel(fire, T.lowS);
          const t = ctx.elapsedS;
          const lick = 1 + 0.22 * Math.sin(t * 9.1) + 0.12 * Math.sin(t * 23.7 + 1.3);
          const sway = 1 + 0.08 * Math.sin(t * 13.3 + 0.7);
          flame.scale.set(k * sway, k * lick, k * sway);
          level.value = (lamp?.level ?? 0) * k;
          wardS += dt;
          if (wardS >= T.wardRefreshS) {
            wardS = 0;
            placeWard();
          }
        },
      }),
      exposeDebug('mashaal', {
        /** Lights a carried mashaal as a pyre would (true if it lit). */
        light,
        /** Puts it out (spent: as if burnt down). */
        out: (spent = false) => putOut(spent),
      }),
      exposeDebugState('mashaal', () => ({
        lit: fire.lit,
        leftS: Math.round(fire.leftS * 10) / 10,
        carried: inventory.count('item:mashaal'),
        ward: wards.list().some((w) => w.id === WARD_ID),
      })),
    ];
    const unwarm = warmInPlace(root);
    return () => {
      for (const remove of removers) remove();
      unwarm();
      lamp?.remove();
      wards.end(WARD_ID);
      scene.remove(root);
      staff.dispose();
      flameGeometry.dispose();
      material.dispose();
    };
  }, [scheduler, scene, camera, lights, events, inventory, wards, pose]);
  return null;
}
