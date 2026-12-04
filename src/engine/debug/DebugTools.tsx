import { log } from '@engine/core/log';
import { PHASES } from '@engine/core/scheduler';
import { useScheduler } from '@engine/core/scheduler-react';
import { renderCounts } from '@engine/render/render-counts';
import { activeBackend } from '@engine/render/renderer';
import { useRenderer } from '@engine/render/useRenderer';
import { useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import { createDrawCensus } from './draw-census';
import { exposeDebug, exposeDebugState, isDebugHookEnabled } from './ds';
import { createFrameStats } from './frame-stats';
import { createHitchLog, formatHitch } from './hitches';
import { createDebugOverlay, formatOverlay, overlayLines } from './overlay';
import { createPerfRecorder } from './perf-recorder';

/** The overlay text refreshes at this rate: readable, and cheap enough to leave on. */
const OVERLAY_HZ = 4;
/** Exponential smoothing of `__DS__.gpuMs()` (≈ the last 20 frames). */
const GPU_SMOOTHING = 0.05;
/** PRD §6.1: no frame over 50 ms during normal traversal. */
const HITCH_MS = 50;
const MIB = 1024 * 1024;

const debugLog = log.logger('debug');

type CensusNamed = { name: string; type: string };
/** Three's `Renderer._renderObjectDirect(object, material, scene, camera, …)` (internal). */
type CensusHook = (
  object: CensusNamed & { isQuadMesh?: boolean },
  material: CensusNamed,
  scene: unknown,
  camera: CensusNamed,
  ...rest: unknown[]
) => unknown;

type DebugToolsProps = {
  /** `?debug`: profiling, stats-gl graphs and the text overlay. */
  readonly overlay: boolean;
};

/**
 * Debug tooling inside the Canvas (ARCHITECTURE §19). With the debug hook on (dev, test,
 * `?debug`) it feeds `__DS__.perf()`, `perfRecord`, `renderer()` and `state().sim`; with `overlay` it
 * also turns on scheduler profiling and lazy-loads stats-gl.
 */
/** Three's compiled fragment programs (its pipeline cache is internal: read as is, debug only). */
function fragmentPrograms(renderer: unknown): { name: string; code: string }[] {
  const pipelines = (
    renderer as {
      _pipelines?: { programs: { fragment: Map<string, { name: string; code: string }> } };
    }
  )._pipelines;
  return [...(pipelines?.programs.fragment.values() ?? [])];
}

export function DebugTools({ overlay }: DebugToolsProps): null {
  const scheduler = useScheduler();
  const renderer = useRenderer();
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const [stats] = useState(createFrameStats);
  const [recorder] = useState(() =>
    createPerfRecorder({ phases: PHASES, renderPhase: 'render', hitchMs: HITCH_MS }),
  );

  useEffect(() => {
    if (!isDebugHookEnabled()) return;
    let last = performance.now();
    let drawCalls = 0;
    let triangles = 0;
    // Render phase, after the post pipeline: renderer.info then holds exactly this frame's counts
    // (three resets it at the start of every animation frame); the scene pass's share is counted
    // apart (P8.1), the rest are post quads.
    const unregister = scheduler.register({
      id: 'debug.frameStats',
      phase: 'render',
      order: 1000,
      enabled: true,
      update: () => {
        const now = performance.now();
        stats.record(now - last);
        last = now;
        const info = renderer.info.render;
        drawCalls = renderCounts.counted ? renderCounts.sceneDrawCalls : info.drawCalls;
        triangles = renderCounts.counted ? renderCounts.sceneTriangles : info.triangles;
        stats.setRenderInfo(drawCalls, triangles, info.drawCalls - drawCalls);
      },
    });
    // The perf recorder takes the previous frame first thing in the next one, when all its phases
    // (render included) are timed. Frame times come from the frames' begin times (the document
    // timeline's time, requestAnimationFrame's timestamp), so work done earlier in the same frame
    // doesn't shift them. The first frame after `start` only sets the clock: the frame before it
    // wasn't profiled.
    let recordedAt = 0;
    let first = true;
    let profiledBefore = false;
    const recordSystem = {
      id: 'debug.perfRecord',
      phase: 'input' as const,
      order: -1000,
      enabled: false,
      update: () => {
        const begin = document.timeline.currentTime;
        const now = typeof begin === 'number' ? begin : performance.now();
        if (!first) {
          recorder.record(now - recordedAt, scheduler.phaseLastMs, drawCalls, triangles);
        }
        first = false;
        recordedAt = now;
      },
    };
    const removers = [
      scheduler.register(recordSystem),
      exposeDebug('perf', () => stats.snapshot()),
      // Starts a fresh window, e.g. after load-time shader compiles.
      exposeDebug('perfReset', () => stats.reset()),
      // Every frame of a perf run (the perf route), with the scheduler's phases timed meanwhile.
      exposeDebug('perfRecord', {
        start: (capacity?: number) => {
          profiledBefore = scheduler.profile;
          scheduler.profile = true;
          recorder.start(capacity);
          first = true;
          recordSystem.enabled = true;
        },
        stop: (seriesPhases?: readonly string[]) => {
          recordSystem.enabled = false;
          scheduler.profile = profiledBefore;
          return recorder.stop(seriesPhases);
        },
      }),
      // The live scene graph, for poking at objects from the console or a script.
      exposeDebug('scene', () => scene),
      exposeDebug('renderer', () => ({
        backend: activeBackend(renderer),
        pixelRatio: renderer.getPixelRatio(),
        width: renderer.domElement.width,
        height: renderer.domElement.height,
        // The fragment programs compiled so far: material name and source length (P16.8: which
        // first use compiled during a hitch); `programSource` returns one's source.
        programs: fragmentPrograms(renderer).map((p) => `${p.name}#${p.code.length}`),
      })),
      // GPU memory three tracks (counts and MiB) and the JS heap (Chromium only), for the POI
      // sweep's budgets and the memory soak (P18.1, P18.2).
      exposeDebug('memory', () => {
        const m = renderer.info.memory;
        const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
        return {
          geometries: m.geometries,
          textures: m.textures,
          programs: m.programs,
          renderTargets: m.renderTargets,
          texturesMb: m.texturesSize / MIB,
          attributesMb: (m.attributesSize + m.indexAttributesSize) / MIB,
          totalMb: m.total / MIB,
          heapMb: heap ? heap.usedJSHeapSize / MIB : null,
        };
      }),
      // Which objects make the draw count (P18.1): every draw over `frames` frames by pass, object
      // and material, averaged a frame. Wraps three's internal per-draw hook meanwhile.
      exposeDebug(
        'drawCensus',
        (frames = 10) =>
          new Promise((resolve) => {
            const r = renderer as unknown as { _renderObjectDirect: CensusHook };
            const original = r._renderObjectDirect;
            const census = createDrawCensus(camera);
            r._renderObjectDirect = function (this: unknown, ...args) {
              const [object, material, , cam] = args;
              census.add(object, material, cam, object.isQuadMesh === true);
              return original.apply(this, args);
            };
            let seen = 0;
            // Render phase, after the post pipeline: each call is one whole frame drawn.
            const unregisterCensus = scheduler.register({
              id: 'debug.drawCensus',
              phase: 'render',
              order: 999,
              enabled: true,
              update: () => {
                if (++seen < frames) return;
                r._renderObjectDirect = original;
                unregisterCensus();
                resolve(census.result(frames));
              },
            });
          }),
      ),
      exposeDebug(
        'programSource',
        (id: string) =>
          fragmentPrograms(renderer).find((p) => `${p.name}#${p.code.length}` === id)?.code ?? null,
      ),
      exposeDebugState('sim', () => ({
        frame: scheduler.ctx.frame,
        elapsedS: scheduler.ctx.elapsedS,
        droppedS: scheduler.droppedS,
        paused: scheduler.paused,
      })),
      // Each system's smoothed cost (ms a frame; 0 without `?debug` profiling): budgets per area
      // (P9: audio ≤ 0.5 ms, PRD §6).
      exposeDebug('systems', () =>
        scheduler.systems().map((s) => ({ id: s.id, ms: s.ms, enabled: s.enabled })),
      ),
    ];
    return () => {
      for (const remove of removers) remove();
      unregister();
    };
  }, [scheduler, renderer, scene, camera, stats, recorder]);

  useEffect(() => {
    if (!overlay) return;
    scheduler.profile = true;
    const view = createDebugOverlay();
    // Hitch detector (P8.5): every frame over the PRD's 50 ms, logged with what was going on.
    const hitches = createHitchLog(scheduler, HITCH_MS);
    let lastFrameAt = 0;
    const unregisterHitches = scheduler.register({
      id: 'debug.hitches',
      phase: 'render',
      order: 1002,
      enabled: true,
      update: () => {
        const now = performance.now();
        const frameMs = lastFrameAt > 0 ? now - lastFrameAt : 0;
        lastFrameAt = now;
        const info = renderer.info;
        const drawCalls = renderCounts.counted
          ? renderCounts.sceneDrawCalls
          : info.render.drawCalls;
        const hitch = hitches.record(
          frameMs,
          {
            programs: info.memory.programs,
            drawCalls,
            postDrawCalls: info.render.drawCalls - drawCalls,
          },
          overlayLines,
        );
        if (hitch) debugLog.warn(formatHitch(hitch));
      },
    });
    const unexposeHitches = exposeDebug('hitches', () => hitches.list());
    const unregisterText = scheduler.register({
      id: 'debug.overlay',
      phase: 'lateUpdate',
      tickHz: OVERLAY_HZ,
      enabled: true,
      update: () => {
        view.setText(formatOverlay(scheduler, stats.snapshot()));
        // Time graphs follow the simulation: a paused world draws a flat line otherwise.
        if (!scheduler.paused) view.drawGraphs();
      },
    });
    let unregisterStats = (): void => {};
    let disposed = false;
    // stats-gl only loads with ?debug, so it stays out of the main bundle.
    import('stats-gl').then(
      ({ default: Stats }) => {
        if (disposed) return;
        const graphs = new Stats({ trackGPU: true, horizontal: true });
        void graphs.init(renderer);
        view.mountStats(graphs.dom);
        // Smoothed GPU ms per frame (for perf scripts): `__DS__.gpuMs()`.
        let gpuMs = 0;
        const unexposeGpu = exposeDebug('gpuMs', () => gpuMs);
        const unregisterGraphs = scheduler.register({
          id: 'debug.statsGl',
          phase: 'render',
          order: 1001,
          enabled: true,
          update: () => {
            // three fills info.render.timestamp (stats-gl's GPU graph) only when asked to resolve.
            void renderer.resolveTimestampsAsync('render');
            graphs.update();
            const last = renderer.info.render.timestamp;
            if (last > 0) gpuMs += (last - gpuMs) * GPU_SMOOTHING;
          },
        });
        unregisterStats = () => {
          unregisterGraphs();
          unexposeGpu();
        };
      },
      (error: unknown) => debugLog.warn('stats-gl failed to load', error),
    );
    return () => {
      disposed = true;
      unexposeHitches();
      unregisterHitches();
      unregisterStats();
      unregisterText();
      view.dispose();
      scheduler.profile = false;
    };
  }, [overlay, scheduler, renderer, stats]);

  return null;
}
