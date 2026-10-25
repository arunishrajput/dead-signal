// A ten-minute walk over streamed terrain colliders (BUILD_PLAN P4.6): the player's real
// controller and Rapier KCC, on heightfields the real chunk streamer creates and removes around
// it, from the dhaba along the old highway, across the bazaar and up the relay service road's
// zigzags. Runs in fast-forward (bare fixed steps, no rendering).
import { TERRAIN_TUNING } from '@content/tuning/terrain';
import { KALAGHAT } from '@content/world/layout';
import type { PhysicsWorld, RapierModule } from '@engine/physics/rapier';
import type { TerrainChunkData } from '@engine/procgen';
import { chunksPerSide, generateTerrainChunk } from '@engine/procgen';
import { createChunkStreamer } from '@engine/streaming/chunk-streamer';
import type { HeadlessRig } from '@game/player/headless-rig';
import { createHeadlessRig, FIXED_DT, initRapier } from '@game/player/headless-rig';
import { beforeAll, expect, it } from 'vitest';
import { createGroundGate } from './ground-gate';
import { createSurfaceMap } from './surface-map';
import type { TerrainColliders } from './terrain-colliders';
import { createTerrainColliders } from './terrain-colliders';
import { createTerrainSurface } from './terrain-surface';
import { createOpenWorld } from './world-level';

beforeAll(initRapier);

const MINUTES = 10;
/** Deeper than this under the terrain counts as falling through (skin + triangle error). */
const FALL_THROUGH_M = 0.3;

it(`walks ${MINUTES} minutes on streamed colliders without falling through`, async () => {
  const world = createOpenWorld(KALAGHAT);
  const { grid, terrain } = world;
  const ground = createGroundGate();
  const surfaces = createSurfaceMap();
  let colliders: TerrainColliders | null = null;
  const start = terrain.roads[0];
  const service = terrain.roads[KALAGHAT.roads.findIndex((r) => r.id === 'road:ridge-service')];
  if (!start || !service) throw new Error('missing roads');
  const spawn: [number, number, number] = [-860, terrain.height(-860, -720), -720];

  const rig: HeadlessRig = createHeadlessRig(
    spawn,
    KALAGHAT.spawn.yawDeg,
    (physics, rapier) => {
      colliders = createTerrainColliders({
        world: physics as unknown as PhysicsWorld,
        rapier: rapier as unknown as RapierModule,
        grid,
        surfaces,
        surface: createTerrainSurface(world),
      });
      ground.ready = colliders.covers;
    },
    { greybox: false, ground, surfaces },
  );
  if (!colliders) throw new Error('no colliders');
  const terrainColliders: TerrainColliders = colliders;

  const tuning = TERRAIN_TUNING.streaming;
  const streamer = createChunkStreamer<TerrainChunkData>({
    chunksPerSide: chunksPerSide(grid),
    chunkSizeM: grid.chunkSizeM,
    halfExtentM: grid.halfExtentM,
    // Only colliders matter here: load just past the collider radius.
    radii: {
      loadM: tuning.colliderM + 32,
      loadHysteresisM: tuning.loadHysteresisM,
      lodM: tuning.lodM,
      lodHysteresisM: tuning.lodHysteresisM,
      colliderM: tuning.colliderM,
      colliderHysteresisM: tuning.colliderHysteresisM,
    },
    // The play budget, at 60 updates a second (a slower machine than the 100 Hz dev display).
    budget: { buildsPerFrame: tuning.buildsPerFrame, budgetMs: tuning.budgetMs, maxInFlight: 4 },
    priority: tuning.priority,
    hooks: {
      generate: (cx, cz, want) =>
        Promise.resolve(
          generateTerrainChunk(terrain, grid, { cx, cz, lod: 2, collider: want.collider }),
        ),
      apply: (_cx, _cz, data) => terrainColliders.set(data),
      dropCollider: (cx, cz) => terrainColliders.remove(cx, cz),
      unload: (cx, cz) => terrainColliders.remove(cx, cz),
    },
  });

  // The route: the highway's centreline, then across the chowk to the service road and up it.
  const route: (readonly [number, number])[] = [];
  for (const road of [start, service]) {
    for (let i = 0; i < road.line.count; i += 4)
      route.push([road.line.x[i] ?? 0, road.line.z[i] ?? 0]);
  }
  let target = 0;
  const { sim } = rig;
  const focus = { x: sim.feet.x, z: sim.feet.z, viewX: 0, viewZ: -1, moveX: 0, moveZ: 0 };
  const steps = Math.round((MINUTES * 60) / FIXED_DT);
  let heldSteps = 0;
  let maxColliders = 0;
  let deepest = 0;
  let travelled = 0;
  let lastX = sim.feet.x;
  let lastZ = sim.feet.z;

  for (let step = 0; step < steps; step++) {
    // Steer at the next route point; sprint when stamina allows.
    let point = route[target];
    while (point && Math.hypot(point[0] - sim.feet.x, point[1] - sim.feet.z) < 4) {
      target = Math.min(target + 1, route.length - 1);
      if (target === route.length - 1) break;
      point = route[target];
    }
    if (point) sim.yawRad = Math.atan2(-(point[0] - sim.feet.x), -(point[1] - sim.feet.z));
    focus.x = sim.feet.x;
    focus.z = sim.feet.z;
    focus.viewX = -Math.sin(sim.yawRad);
    focus.viewZ = -Math.cos(sim.yawRad);
    streamer.update(focus);
    // Let finished jobs land (their promises resolve on the microtask queue).
    await Promise.resolve();
    rig.run(FIXED_DT, { forward: 1, sprint: true });

    if (sim.held) heldSteps++;
    maxColliders = Math.max(maxColliders, terrainColliders.count);
    const below = terrain.height(sim.feet.x, sim.feet.z) - sim.feet.y;
    deepest = Math.max(deepest, below);
    expect(
      below,
      `fell through at step ${step} (${sim.feet.x.toFixed(1)}, ${sim.feet.z.toFixed(1)})`,
    ).toBeLessThan(FALL_THROUGH_M);
    travelled += Math.hypot(sim.feet.x - lastX, sim.feet.z - lastZ);
    lastX = sim.feet.x;
    lastZ = sim.feet.z;
  }

  // Held only at the start, while the spawn's collider streamed in.
  expect(heldSteps).toBeLessThan(30);
  // Bounded: about the chunks within the collider radius (+ hysteresis), never piling up.
  expect(maxColliders).toBeLessThan(40);
  // It got somewhere (sprinting while stamina lasts averages ~2.7 m/s): the whole highway
  // (1.26 km), across the chowk and onto the service road.
  expect(travelled).toBeGreaterThan(1400);
  expect(target).toBeGreaterThan(route.length / 2);
  // Report for the log.
  console.info(
    `walk: ${travelled.toFixed(0)} m in ${MINUTES} min, deepest ${deepest.toFixed(3)} m below, ` +
      `max ${maxColliders} colliders, held ${heldSteps} steps, at route point ${target}/${route.length}`,
  );
}, 120_000);
