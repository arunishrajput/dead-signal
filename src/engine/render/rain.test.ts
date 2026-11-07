import { uniform } from 'three/tsl';
import { PerspectiveCamera } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import type { RainSettings, RainUpdate } from './rain';
import { createRain } from './rain';
import { createShelters } from './shelters';

const SETTINGS: RainSettings = {
  boxM: [36, 20, 36],
  speedMps: [3.5, 9],
  widthM: 0.006,
  minPixels: 1.2,
  exposureS: 0.035,
  maxStreakM: 0.6,
  ambientGain: 1,
  lightGain: 0.04,
  maxShelters: 4,
  shelterRangeM: 40,
  splash: { perSecond: 600, radiusM: 12, lifeS: 0.35, sizeM: 0.14, gain: 1 },
};

function setup(intensity = 1) {
  const shelters = createShelters();
  const falling = uniform(intensity);
  const rain = createRain(
    SETTINGS,
    { intensity: falling, shelters },
    { drops: 1000, splashes: 64 },
  );
  const camera = new PerspectiveCamera(75, 1.6, 0.05, 500);
  camera.position.set(0, 1.6, 0);
  let seed = 1;
  const update = (patch: Partial<RainUpdate> = {}): void =>
    rain.update({
      camera,
      dtS: 1 / 60,
      windX: 0,
      windZ: 0,
      groundAt: () => 0,
      random: () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
      },
      viewportHeightPx: 800,
      ...patch,
    });
  return { rain, shelters, camera, update, falling };
}

describe('createRain', () => {
  it('spawns splashes at a rate by intensity, where the ground is, and none under shelter', () => {
    const { rain, update } = setup(1);
    for (let i = 0; i < 60; i++) update();
    // 600 a second, 0.35 s each: ~210 alive, capped by the 64-slot pool.
    expect(rain.stats().splashes).toBe(64);

    const dry = setup(0);
    for (let i = 0; i < 60; i++) dry.update();
    expect(dry.rain.stats().splashes).toBe(0);

    // A shelter over the whole splash disc: nothing lands.
    const covered = setup(1);
    covered.shelters.add({ min: [-20, -10, -20], max: [20, 5, 20] });
    for (let i = 0; i < 60; i++) covered.update();
    expect(covered.rain.stats().splashes).toBe(0);

    // Nothing below (off the world): nothing lands.
    const off = setup(1);
    for (let i = 0; i < 60; i++) off.update({ groundAt: () => null });
    expect(off.rain.stats().splashes).toBe(0);
  });

  it('asks where drops land from the top of its box, round the camera', () => {
    const { update } = setup(1);
    const asked: [number, number, number][] = [];
    for (let i = 0; i < 10; i++) {
      update({
        groundAt: (x, z, fromY) => {
          asked.push([x, z, fromY]);
          return 0;
        },
      });
    }
    expect(asked.length).toBeGreaterThan(20);
    for (const [x, z, fromY] of asked) {
      expect(Math.hypot(x, z)).toBeLessThanOrEqual(SETTINGS.splash.radiusM + 1e-9);
      expect(fromY).toBeCloseTo(1.6 + SETTINGS.boxM[1] / 2, 9);
    }
  });

  it('takes the tier’s counts up to its capacity, and thins drops by intensity', () => {
    const { rain } = setup(0.5);
    rain.setCounts(400, 32);
    expect(rain.drops.geometry).toMatchObject({ instanceCount: 400 });
    expect(rain.stats()).toMatchObject({ drops: 400, active: 200 });
    rain.setCounts(5000, 500);
    expect(rain.stats().drops).toBe(1000);
    expect(rain.splashes.geometry).toMatchObject({ instanceCount: 64 });
  });

  it('packs the shelters near the camera only', () => {
    const { rain, shelters, update } = setup(1);
    shelters.add({ min: [5, 0, 5], max: [9, 3, 9] });
    shelters.add({ min: [500, 0, 500], max: [504, 3, 504] });
    update();
    expect(rain.stats().shelters).toBe(1);
  });

  it('draws nothing while nothing falls, then again once it rains', () => {
    const { rain, update, falling } = setup(0);
    update();
    expect(rain.drops.geometry).toMatchObject({ instanceCount: 0 });
    expect(rain.splashes.geometry).toMatchObject({ instanceCount: 0 });
    falling.value = 1;
    update({ dtS: 0.1 });
    expect(rain.drops.geometry).toMatchObject({ instanceCount: 1000 });
    expect(rain.splashes.geometry).toMatchObject({ instanceCount: 64 });
    // It stops: the drops at once, the splashes when the last one's life is over.
    falling.value = 0;
    update({ dtS: 0.01 });
    expect(rain.drops.geometry).toMatchObject({ instanceCount: 0 });
    expect(rain.splashes.geometry).toMatchObject({ instanceCount: 64 });
    update({ dtS: 1 });
    expect(rain.splashes.geometry).toMatchObject({ instanceCount: 0 });
  });
});
