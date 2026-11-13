import type { ActionId } from '@content/input/bindings';
import type { InteractionTuning } from '@content/tuning/interaction';
import { INTERACTION_TUNING } from '@content/tuning/interaction';
import type { Scheduler } from '@engine/core/scheduler';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import type { InputDevice } from '@engine/input';
import { queryGroups } from '@engine/physics/groups';
import type { PhysicsWorld, RapierModule } from '@engine/physics/rapier';
import type { InteractionStore, Prompt } from '@game/stores/interaction.store';
import { samePrompt } from '@game/stores/interaction.store';
import type { Camera } from 'three/webgpu';
import { Vector3 } from 'three/webgpu';
import { createConeScratch, createUseState, pickInCone, stepUse } from './focus';
import type { FocusHint } from './hint';
import type { Interactable, InteractableRegistry } from './registry';

/** Rays stop at whatever is solid in front of the eye, never the player's own capsule. */
const RAY_GROUPS = queryGroups(['WORLD_STATIC', 'WORLD_DYNAMIC', 'INTERACTABLE']);
/** Kept in `log` (debug, E2E): the latest uses. */
const LOG_LENGTH = 32;

export type InteractionDeps = {
  readonly registry: InteractableRegistry;
  readonly world: PhysicsWorld;
  readonly rapier: RapierModule;
  /** The player's camera (pinned at mount). */
  readonly camera: Camera;
  readonly input: {
    pressed(action: ActionId): boolean;
    held(action: ActionId): boolean;
    readonly device: InputDevice;
  };
  readonly store: InteractionStore;
  readonly hint: FocusHint;
  readonly tuning?: InteractionTuning;
};

/**
 * Focus and use (P11.1, ARCHITECTURE §14), one `update` system after the camera rig (the eye is
 * this frame's): the centre ray first (an interactable's own collider hit within reach: a door's
 * leaf), else the registered point nearest the view's centre within reach and the cone with a
 * clear line of sight. `interact` pressed uses a press-kind focus; on a hold-kind one it starts a
 * hold that fires after its `holdS` unless let go or looked away. The hint follows the focus; the
 * prompt store changes only when what it shows does. Returns the remover. Debug:
 * `__DS__.interaction.{focus(), use(id), ids(), info(id)}`, `__DS__.state().interaction`.
 */
export function registerInteraction(scheduler: Scheduler, deps: InteractionDeps): () => void {
  const { registry, world, rapier, camera, input, store, hint } = deps;
  const tuning = deps.tuning ?? INTERACTION_TUNING;
  const cosCone = Math.cos((tuning.coneDeg * Math.PI) / 180);
  const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
  const flags = rapier.QueryFilterFlags.EXCLUDE_SENSORS;
  const eye = new Vector3();
  const dir = new Vector3();
  const scratch = createConeScratch();
  const near: Interactable[] = [];
  const use = createUseState();
  let focus: Interactable | null = null;
  let holdStartedMs: number | null = null;
  let uses = 0;
  const log: string[] = [];

  const castFromEye = (dx: number, dy: number, dz: number, maxM: number) => {
    ray.origin.x = eye.x;
    ray.origin.y = eye.y;
    ray.origin.z = eye.z;
    ray.dir.x = dx;
    ray.dir.y = dy;
    ray.dir.z = dz;
    return world.castRay(ray, maxM, true, flags, RAY_GROUPS);
  };
  /** Line of sight to a cone pick: nothing solid before its point but its own collider. */
  const sees = (item: Interactable, distM: number): boolean => {
    const inv = 1 / distM;
    const hit = castFromEye(
      (item.point.x - eye.x) * inv,
      (item.point.y - eye.y) * inv,
      (item.point.z - eye.z) * inv,
      Math.max(0, distM - tuning.sightSlackM),
    );
    return !hit || registry.byCollider(hit.collider.handle) === item;
  };
  const pick = (): Interactable | null => {
    camera.updateMatrixWorld();
    camera.getWorldPosition(eye);
    camera.getWorldDirection(dir);
    const override = registry.override;
    if (override) return override.available() ? override : null;
    const hit = castFromEye(dir.x, dir.y, dir.z, tuning.reachM);
    if (hit) {
      const aimed = registry.byCollider(hit.collider.handle);
      if (aimed?.available()) return aimed;
    }
    return pickInCone(eye, dir, registry.near(eye, near), tuning.reachM, cosCone, sees, scratch);
  };
  const fire = (item: Interactable): void => {
    uses += 1;
    log.push(`${item.verb()} ${item.id}`);
    if (log.length > LOG_LENGTH) log.shift();
    item.interact(eye);
  };
  const publish = (): void => {
    const prompt: Prompt | null = focus && {
      id: focus.id,
      kind: focus.kind,
      verb: focus.verb(),
      holdS: focus.holdS(),
      holdStartedMs,
    };
    const prev = store.getState();
    if (samePrompt(prev.prompt, prompt) && prev.device === input.device) return;
    store.setState({ prompt, device: input.device });
  };

  const removers = [
    scheduler.register({
      id: 'interaction.focus',
      phase: 'update',
      // After the camera rig (0) and the doors' leaves (5).
      order: 20,
      enabled: true,
      update: (ctx, dtS) => {
        focus = pick();
        const step = stepUse(
          use,
          focus?.id ?? null,
          focus?.holdS() ?? 0,
          input.pressed('interact'),
          input.held('interact'),
          dtS,
          INTERACTION_TUNING.pressBufferS,
        );
        if (step === 'start') holdStartedMs = performance.now();
        else if (step === 'cancel') holdStartedMs = null;
        else if (step === 'fire' && focus) {
          holdStartedMs = null;
          fire(focus);
        }
        hint.show(focus?.hint ?? null);
        hint.breathe(ctx.elapsedS);
        publish();
      },
      dispose: () => {
        hint.show(null);
        store.setState({ prompt: null });
      },
    }),
    exposeDebug('interaction', {
      /** The focused EntityId this frame, or null. */
      focus: () => focus?.id ?? null,
      /** Uses an interactable directly, from the eye (no focus or reach needed). */
      use: (id: string) => {
        const item = registry.get(id);
        if (!item) return false;
        fire(item);
        return true;
      },
      ids: () => registry.ids(),
      /** One interactable as the focus sees it (its point in world space), or null. */
      info: (id: string) => {
        const item = registry.get(id);
        if (!item) return null;
        const { x, y, z } = item.point;
        return {
          id,
          kind: item.kind,
          verb: item.verb(),
          holdS: item.holdS(),
          available: item.available(),
          point: [x, y, z],
        };
      },
    }),
    exposeDebugState('interaction', () => ({
      focus: focus?.id ?? null,
      verb: focus?.verb() ?? null,
      holding: use.holding,
      registered: registry.size,
      hintParts: hint.parts,
      uses,
      log: [...log],
    })),
  ];
  return () => {
    for (const remove of removers) remove();
  };
}
