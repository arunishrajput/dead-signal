import type { Page } from '@playwright/test';
import { test as base, expect } from '@playwright/test';
import type { PerfRecording } from '../../src/engine/debug/perf-recorder.ts';
import type { RendererOption, TestOptions } from './options.ts';

export type { PerfRecording, RendererOption, TestOptions };

type Fixtures = {
  /** Console errors and page errors collected during the test. */
  readonly consoleErrors: string[];
};

/** `__DS__.state().player` (game/player/player-sim.ts). */
export type PlayerState = {
  feet: [number, number, number];
  speedMps: number;
  vy: number;
  grounded: boolean;
  stance: 'standing' | 'crouching';
  wantsCrouch: boolean;
  sprinting: boolean;
  stamina: number;
  exhausted: boolean;
  surface: string;
  noiseRadiusM: number;
  yawDeg: number;
  pitchDeg: number;
  /** Held still: no collider under the feet yet (streamed terrain). */
  held: boolean;
};

/** `__DS__.state().streaming` (game/world/WorldTerrain.tsx). */
export type StreamingState = {
  chunks: Record<'unloaded' | 'requested' | 'generating' | 'generated' | 'active', number>;
  lods: number[];
  colliders: number;
  physicsColliders: number;
  /** Heightfield colliders ever created (live + parked, ARCHITECTURE §12). */
  pooledColliders: number;
  meshes: number;
  triangles: number;
  inFlight: number;
  buildMsLastUpdate: number;
  buildMsMax: number;
  built: number;
  cancelled: number;
  failed: number;
};

/** The parts of `window.__DS__` (ARCHITECTURE §19) the specs use. Test builds always have it. */
export type DebugHook = {
  readonly ready: boolean;
  readonly version: string;
  renderer(): { backend: RendererOption; pixelRatio: number; width: number; height: number };
  perf(): {
    fps: number;
    frameMs: number;
    p95Ms: number;
    maxMs: number;
    /** The scene pass's (shadow maps included); the full-screen post passes are apart (P8.1). */
    drawCalls: number;
    triangles: number;
    postDrawCalls: number;
    samples: number;
  };
  /** Empties the perf window (to measure after warm-up). */
  perfReset(): void;
  /** The quality tier in use, and the setting (app/useRenderSetup.ts; a `?quality` flag wins). */
  quality: { tier(): string; set(tier: string): void };
  /** Records every frame of a perf run (engine/debug/perf-recorder.ts). */
  perfRecord: {
    start(capacity?: number): void;
    stop(seriesPhases?: readonly string[]): PerfRecording;
  };
  state(): {
    flow?: string;
    sim?: { frame: number; elapsedS: number; droppedS: number; paused: boolean };
    physics?: { steps: number; simulatedS: number; colliders: number };
    input?: { held: string[]; look: { x: number; y: number } };
    player?: PlayerState;
    /** `game/ai/habits.system.ts` (P13.3). */
    ai?: { habits: { hidesUsed: Record<string, number>; hidesFooled: Record<string, number> } };
    flashlight?: {
      on: boolean;
      charge: number;
      focused: boolean;
      boostS: number;
      cooldownS: number;
      level: number;
      intensityCd: number;
      coneDeg: number;
    };
    viewer?: { focus: string | null; environment: string | null; orbit: boolean };
    streaming?: StreamingState;
    /** `game/world/WorldTrees.tsx`. */
    trees?: {
      lod0: number;
      lod1: number;
      impostors: number;
      chunks: number;
      colliders: number;
      pooledColliders: number;
    };
    /** `game/world/WorldUndergrowth.tsx`. */
    props?: {
      lod0: number;
      lod1: number;
      chunks: number;
      kinds: number;
      colliders: number;
      pooledColliders: number;
    };
    /** `game/world/WorldRoadside.tsx`. */
    roadside?: {
      poles: number;
      spans: number;
      barrierM: number;
      signs: number;
      plaques: number;
      vehicles: number;
      colliders: number;
    };
    /** `game/world/WorldGrass.tsx`. */
    grass?: {
      patches: number;
      blades: number;
      radiusM: number;
      tierRadiusM: number;
      density: number;
      pending: number;
    };
    /** `game/world/WorldRoads.tsx`. */
    roads?: { shown: number; made: number; milestones: number; kerbs: number; textured: boolean };
    bounds?: {
      edge: number;
      insideM: number;
      /** Haze the edge adds to the weather's (P7.2). */
      edgeHaze: number;
      lastSafe: [number, number, number];
      recoveries: number;
    };
    assets?: {
      entries: number;
      loading: number;
      refs: number;
      idle: number;
      loaded: string[];
      gpuBytes: number;
    };
    /** `game/atmosphere/time.ts`. */
    time?: {
      hhmm: string;
      minutes: number;
      day: number;
      night: number;
      isNight: boolean;
      scale: number;
      holding: string | null;
      locked: boolean;
    };
    /** `game/atmosphere/weather.ts`. */
    weather?: {
      target: string;
      progress: number;
      overridden: boolean;
      scheduled: string;
      wetness: number;
      values: Record<string, number>;
    };
    /** `game/atmosphere/WorldAtmosphere.tsx` (open world). */
    atmosphere?: {
      sunElevationDeg: number;
      moonElevationDeg: number;
      moonPhase: number;
      moonIllumination: number;
      dayness: number;
      keyIsSun: boolean;
      exposure: number;
      cloudCover: number;
      fog?: {
        on: boolean;
        haze: number;
        hazeExtra: number;
        layer: number;
        layerHeightM: number;
        color: [number, number, number];
      };
    };
    /** `game/render/post.ts`: lights packed into the volume last frame, and the medium. */
    volumetric?: { lights: number; density: number; layer: number; inside: number };
    /** The fear- and radio-reactive screen (P8.2, game/render/screen-fx.ts). */
    screenFx?: { fear: number; bpm: number; pulse: number; static: number; other: number };
    /** `game/atmosphere/WeatherRain.tsx`. */
    rain?: {
      drops: number;
      active: number;
      splashes: number;
      shelters: number;
      intensity: number;
      sheltered: boolean;
      visible: boolean;
    };
    /** `game/atmosphere/AmbientParticles.tsx`. */
    particles?: {
      fireflies: number;
      firefliesOut: number;
      dust: number;
      drips: number;
      dripping: number;
      mist: number | null;
    };
    /** The Atmospheric Walk (P8.6, `?level=slice`): `game/level/atmospheric-walk.ts`. */
    slice?: { alongM: number; furthestM: number; stage: number; figure: boolean };
    /** `game/world/WorldStreetlights.tsx`. */
    streetlights?: { lamps: number; lit: number; dead: number; pending: number };
    /** `game/atmosphere/lightning.ts`. */
    lightning?: {
      flash: number;
      strikes: number;
      pendingThunder: number;
      thunders: number;
      suppressed: boolean;
      current: {
        bearingDeg: number;
        distanceM: number;
        intensity: number;
        gentle: boolean;
        strokes: number;
        durationS: number;
        /** The flash's peak, computed from the strike (P8.8). */
        peak: number;
      };
    };
    /** `game/world/WorldWind.tsx` (open world). */
    wind?: { directionDeg: number; strength: number; timeS: number; atPlayer: number };
    /** The sun/moon light (`game/atmosphere/key-light.ts`); null until it exists. */
    keyLight?: {
      intensity: number;
      color: [number, number, number];
      direction: [number, number, number];
      mapSize: number;
      cascades: number;
      /** Per cascade: distance of its centre from a whole shadow texel (0 = snapped). */
      texelError: number[];
      /** Per cascade: whether vegetation casts into it. */
      vegetation: boolean[];
    } | null;
    camera?: {
      position: [number, number, number];
      rollDeg: number;
      eyeM: number;
      bobY: number;
      dipM: number;
      lean: number;
      fovDeg: number;
    };
    /** `game/audio/game-audio.ts` (P9.1). */
    audio?: {
      context: string;
      active: boolean;
      unlocked: boolean;
      voices: number;
      stats: { played: number; stolen: number; refused: number };
      sampleRateHz: number;
      tone: boolean;
    };
    /** `game/audio/AudioScene.tsx` (P9.3): the procedural layers. */
    procedural?: {
      loaded: boolean;
      rain: number;
      wind: number;
      heart: number;
      static: number;
      drone: boolean;
    };
    /** `game/audio/scene-layers.ts` (P9.8); null until the worklets load. */
    music?: {
      state: string;
      pinned: string | null;
      stingers: number;
      /** The music and ambience duck gains now (1: not ducked). */
      ducks: { music: number; ambience: number };
    } | null;
    /** `game/audio/scene-layers.ts` (P9.7). */
    voice?: { active: { lineId: string; radio: boolean }[] };
    radio?: {
      on: boolean;
      switchedOn: boolean;
      signal: number;
      detuneKhz: number;
      interference: number;
    } | null;
    /** `game/audio/scene-layers.ts` (P9.6). */
    reverb?: {
      space: string;
      pinned: string | null;
      levels: Record<string, number>;
      ready: Record<string, boolean>;
    };
    /** `game/audio/scene-layers.ts` (P9.5). */
    footsteps?: {
      ready: boolean;
      played: number;
      last: { surface: string; foot: string; layers: string[]; gain: number } | null;
      sounds: { loaded: number; failed: number };
    };
    /** `game/audio/scene-layers.ts` (P9.4); null until the worklets load. */
    ambience?: {
      ready: boolean;
      night: number;
      weights: Record<string, number>;
      beds: Record<string, number>;
      fired: Record<string, number>;
      thunders: number;
    } | null;
    /** `game/audio/AudioScene.tsx` (P9.2). */
    spatial?: {
      emitters: number;
      rays: number;
      listener: [number, number, number];
      test: { occlusion: number; cutoffHz: number; audibility: number; distanceM: number } | null;
    };
  };
  flashlight: { setCharge(charge: number): void };
  /** Spawns a creature (P13.6) at `at` (snapped to the navmesh) or out of sight; its id or null. */
  spawn(kind?: string, at?: [number, number, number]): string | null;
  /** The creatures in play (`game/ai/Creatures.tsx`). */
  creatures: {
    list(): unknown[];
    despawn(id: string): void;
    repel(id: string): void;
    awareness(id: string, value: number): void;
    /** A noise of `radiusM` at the player's feet. */
    noise(radiusM: number): void;
    /** Pins every roll of the creatures' dice (null: random again). */
    fixRoll(value: number | null): void;
    /** Recent brain transitions, `from>to`, oldest first. */
    log(): string[];
    /** The AI debug overlay: paths, cones, sight lines (P13.9). */
    show(on: boolean): void;
  };
  /** Hide spots (P13.7). */
  hiding: { enter(id: string): boolean; leave(): void; list(): unknown[] };
  /** The navmesh (P13.1, `game/ai/nav/LevelNav.tsx`; `nav.spec.ts` types the rest). */
  nav: { ready(x: number, z: number): boolean; show(on: boolean): void; want(on: boolean): void };
  /** Sets the time of day on the current game day. */
  setTime(hhmm: string): void;
  time: {
    set(target: { day?: number; hhmm?: string }): void;
    /** Night `n`'s evening (or the morning after) at `hhmm`. */
    night(n: number, hhmm?: string): void;
    /** Game seconds per real second (0 stops the clock). */
    scale(gameSecondsPerSecond: number): void;
    release(id: string): void;
  };
  /** Holds a weather state (blending over `blendS`, default 0: at once). */
  setWeather(id: string, blendS?: number): void;
  weather: {
    override(id: string, blendS?: number): void;
    release(blendS?: number): void;
    /** Pins the surfaces' wetness (null: follow the weather). */
    wetness(value: number | null): void;
  };
  /** `game/atmosphere/lightning.ts` (the Director's API). */
  lightning: {
    strike(options?: { bearingDeg?: number; distanceM?: number; intensity?: number }): void;
    suppress(on: boolean): void;
    /** Holds the flash at `value` toward `bearingDeg` (null: release). */
    pin(value: number | null, bearingDeg?: number): void;
    /** Drops the thunders still on their way; returns how many. */
    dropThunder(): number;
  };
  /** The open world's sky. */
  sky: { visible(on: boolean): void; redraw(on: boolean): void };
  /** The open world's terrain (`?level=world`). */
  terrain: {
    heightAt(x: number, z: number): number;
    /** A road's centerline as [x, z] points about `stepM` apart; null for an unknown id. */
    road(id: string, stepM?: number): [number, number][] | null;
    resetMax(): void;
    /** Pauses (false) or resumes streaming. */
    streaming(on: boolean): void;
  };
  /** The open world's trees (`?level=world`). */
  trees: {
    /** The tree nearest (x, z): [x, y, z, trunk radius], or null. */
    nearest(x: number, z: number): [number, number, number, number] | null;
    /** Every drawn tree within `radiusM`: [x, y, z, trunk radius] each. */
    near(x: number, z: number, radiusM: number): [number, number, number, number][];
  };
  /** Roadside furniture (`?level=world`). */
  roadside: {
    /** Signs as [id, x, y, z, yaw]. */
    signs(): [string, number, number, number, number][];
    /** Vehicles as [id, x, y, z, yaw]. */
    vehicles(): [string, number, number, number, number][];
  };
  /** Grass (`?level=world`). */
  grass: {
    /** The ring field's [height, grass weight] at integer metre (ix, iz). */
    field(ix: number, iz: number): [number, number];
    /** What the field's sampler computes at (ix, iz). */
    sample(ix: number, iz: number): [number, number];
  };
  /** Undergrowth and props (`?level=world`). */
  props: {
    /** The nearest instance of a scatter variant to (x, z): [x, y, z, scale], or null. */
    nearest(id: string, x: number, z: number): [number, number, number, number] | null;
    /** Every drawn instance (of kind `id`, or any) within `radiusM`: [x, y, z, scale] each. */
    near(x: number, z: number, radiusM: number, id?: string): [number, number, number, number][];
  };
  assets: { ids(): string[] };
  viewer: {
    environments(): string[];
    environment(id: string | null): void;
    focus(id: string): void;
    orbit(on: boolean): void;
  };
  post: { draw(on: boolean): void; active(): string[]; toggle(id: string, on: boolean): void };
  /** P8.6: a spot `m` along the slice's highway, [x, y, z, yawDeg]; the reveal, now. */
  slice: { at(m: number): [number, number, number, number]; reveal(): void };
  /** P14.1: the heart (`pin` holds a BPM, null lets it go; `panic` forces a panic). */
  fear: {
    state(): Record<string, number>;
    impulse(bpm: number): void;
    pin(bpm: number | null): void;
    panic(options?: { toward?: { x: number; z: number }; dropTorch?: boolean }): void;
  };
  /** P8.2: the radio static and Other Kalaghat targets (0–1); the fear is the fear system's (P14.1). */
  screenFx: { set(patch: { fear?: number; static?: number; other?: number }): void };
  rain: { visible(on: boolean): void };
  /** P9.1: the audio engine's Web Audio graph, a test tone and meters (dBFS). */
  audio: {
    engine: { context: AudioContext; output: AudioNode; buses: Record<string, GainNode> };
    tone(on: boolean): void;
    meter(target: string): { rmsDb: number; peakDb: number };
    /** P9.7: a bus's mean level (dB) between two frequencies now. */
    spectrum(bus: string, fromHz: number, toHz: number): number;
  };
  /** P9.7: voice lines and the player's radio. */
  voice: {
    play(
      lineId: string,
      options?: { radio?: boolean; position?: [number, number, number] },
    ): number | null;
    stop(handle: number): void;
  };
  radio: { on(on: boolean): void; signal(v: number): void; detune(khz: number): void };
  /** P9.8: the music's state, stingers and a test scare (emits `scare:triggered`). */
  music: {
    pin(state: string | null): void;
    stinger(id: string): boolean;
    scare(scareId: string): void;
  };
  /** P9.4: fires an ambience one-shot now (false while it has no render yet). */
  ambience: { fire(id: string): boolean };
  /** P9.2: a looped pink-noise test emitter; the sfx bus's mean level in a band (dB). */
  spatial: {
    testEmitter(at: [number, number, number] | null): void;
    spectrum(fromHz: number, toHz: number): number;
  };
  particles: { visible(on: boolean): void };
  settings: {
    get(): { accessibility: { reduceMotion: boolean } };
    update(patch: Record<string, unknown>): void;
  };
  /** Moves the player to a level marker or position, optionally setting the view. */
  teleport(
    target: string | [number, number, number],
    view?: { yawDeg?: number; pitchDeg?: number },
  ): void;
  crash(kind: 'render' | 'system' | 'async'): void;
  /** Debug frame limiter: run the game loop at `fps` (null = every display frame). */
  frameLimit(fps: number | null): void;
  input: {
    press(action: string): void;
    hold(action: string): void;
    release(action: string): void;
    releaseAll(): void;
    look(xRad: number, yRad: number): void;
  };
  level: {
    id: string;
    markers: Record<string, [number, number, number]>;
    castDown(x: number, z: number): { y: number; surface: string | null } | null;
  };
};

declare global {
  interface Window {
    __DS__?: DebugHook;
  }
}

export const test = base.extend<TestOptions & Fixtures>({
  renderer: ['webgl', { option: true }],
  consoleErrors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));
    await use(errors);
  },
});

export { expect };

/**
 * Opens the game on the project's backend; skips WebGPU runs where no adapter exists. CI runners
 * draw with SwiftShader (no GPU), where the auto tier (Medium: torch shadows) runs below 1 FPS,
 * so CI pins Low.
 */
export async function openGame(
  page: Page,
  renderer: RendererOption,
  /** Extra URL flags, e.g. `level=assets`. */
  query = '',
): Promise<void> {
  test.skip(
    renderer === 'webgpu' && !!process.env.CI,
    'WebGPU E2E runs locally only (no GPU adapter on CI runners)',
  );
  // Against a deployed release build (P19.5), `__DS__` and the debug-only flags need ?debug.
  const deployed = process.env.DEPLOYED_URL ? '&debug' : '';
  const extra = `${process.env.CI ? '&quality=low' : ''}${deployed}${query ? `&${query}` : ''}`;
  await page.goto(`/?renderer=${renderer}${extra}`);
  if (renderer === 'webgpu') {
    // Probe on the app's origin: about:blank isn't a secure context, so navigator.gpu is absent there.
    const hasAdapter = await page.evaluate(
      async () => (await navigator.gpu?.requestAdapter()) != null,
    );
    test.skip(!hasAdapter, 'no WebGPU adapter in this browser');
  }
}

export const flowState = (page: Page): Promise<string | undefined> =>
  page.evaluate(() => window.__DS__?.state().flow);

/**
 * On CI, how long the page may take to answer once play starts: SwiftShader draws the textured
 * open world at one frame per ~1.7 s, and a `page.evaluate` can wait several frames for its turn
 * (P4.7's CI run timed out at the default 5 s; 30 s ran out for the dhaba's interiors in P10–P12).
 */
const PLAYING_TIMEOUT_MS = process.env.CI ? 90_000 : 5_000;

/**
 * How long loading may take before Click to begin, and then the click itself. On CI the software
 * renderer compiles and draws the open world slowly: loading took ~22 s on the runner in P6, and
 * the page then draws a frame every few seconds, so the click (which waits for the page to take
 * the input) gets its own budget instead of what a shared 30 s left of it. Locally, a first load
 * after shader changes compiles cold for 15–30 s, longer with workers in parallel.
 */
export const LOAD_TIMEOUT_MS = process.env.CI ? 120_000 : 60_000;
const CLICK_TIMEOUT_MS = process.env.CI ? 60_000 : 10_000;

/** Boot screen → Continue → the title's New Game: loading starts. */
export async function newGame(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: /New Game/ }).click();
}

/** Boot screen → Continue → the title's New Game → loading → Click to begin → playing. */
export async function startGame(page: Page): Promise<void> {
  await newGame(page);
  const begin = page.getByRole('button', { name: /Click to begin/ });
  await begin.waitFor({ timeout: LOAD_TIMEOUT_MS });
  await begin.click({ timeout: CLICK_TIMEOUT_MS });
  await expect.poll(() => flowState(page), { timeout: PLAYING_TIMEOUT_MS }).toBe('playing');
}

/**
 * For specs that assert on simulation state, not pixels. CI runners have no GPU: SwiftShader
 * draws a few FPS there even on Low, which slows the simulation (below ~16 FPS the substep cap
 * drops time) and starves frame-rate tests. On CI, drawing stops and the loop runs
 * at the display rate; locally these specs keep drawing on both backends.
 */
export async function simulateOnlyOnCI(page: Page): Promise<void> {
  if (!process.env.CI) return;
  await page.evaluate(() => window.__DS__?.post.draw(false));
  test.info().annotations.push({ type: 'ci', description: 'drawing off (software GL)' });
}

/**
 * Taps an action `times` times, `framesApart` animation frames apart, inside the page: no
 * Playwright round trip between taps, so a slow (software-GL) page can't stretch a rapid sequence
 * past a sim-time window. Injected taps last two input polls; 3 frames apart keeps them distinct.
 */
export async function tapRapidly(
  page: Page,
  action: string,
  times: number,
  framesApart = 3,
): Promise<void> {
  await page.evaluate(
    async ([a, n, gap]) => {
      const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()));
      for (let i = 0; i < n; i++) {
        window.__DS__?.input.press(a);
        for (let f = 0; f < gap; f++) await frame();
      }
    },
    [action, times, framesApart] as const,
  );
}

export const playerState = (page: Page): Promise<PlayerState | undefined> =>
  page.evaluate(() => window.__DS__?.state().player);

/**
 * After a jump of the clock: the story has started the chapter the clock is now in, and that
 * chapter's card (if it showed one) has gone (P18.8). Whether a jump shows a card depends on
 * whether the story had started a chapter before it (a test build's first one shows none), so a
 * spec that shoots pixels after a jump waits for both. The card clears in real time (~5 s).
 */
export async function expectChapterSettled(page: Page, timeout = 30_000): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const c = (
            window.__DS__?.state() as
              | { chapter?: { id: string; started: string | null; card: unknown } }
              | undefined
          )?.chapter;
          return c ? c.started === c.id && c.card === null : true;
        }),
      { timeout },
    )
    .toBe(true);
}

/** Waits until `predicate` holds for the player state (polls; fails after `timeout`). */
export async function expectPlayer(
  page: Page,
  predicate: (p: PlayerState) => boolean,
  timeout = 10_000,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const p = await playerState(page);
        return p ? predicate(p) : false;
      },
      { timeout },
    )
    .toBe(true);
}
