import { ITEMS } from '@content/items/items';
import type { ItemDef, ItemId } from '@content/schemas/item.schema';
import { log } from '@engine/core/log';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { activeBackend } from '@engine/render/renderer';
import { useRenderer } from '@engine/render/useRenderer';
import { useAssets } from '@game/assets/AssetProvider';
import type { ItemIconsStore } from '@game/stores/item-icons.store';
import { useEffect } from 'react';
import {
  color,
  dot,
  float,
  max,
  mix,
  normalize,
  normalWorld,
  positionGeometry,
  pow,
  renderOutput,
  smoothstep,
  texture,
  toneMapping,
  vec3,
  vec4,
} from 'three/tsl';
import type { Node, NodeBuilder, Renderer } from 'three/webgpu';
import {
  AgXToneMapping,
  AmbientLight,
  Box3,
  BufferGeometry,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  Group,
  HalfFloatType,
  Mesh,
  NoBlending,
  NodeMaterial,
  NoToneMapping,
  OrthographicCamera,
  PerspectiveCamera,
  RenderTarget,
  Scene,
  SRGBColorSpace,
  TempNode,
  UnsignedByteType,
  Vector3,
} from 'three/webgpu';
import { frameDistance, ICON, iconPitchRad, toImageRows, viewDirection } from './item-icons';
import type { ItemModel } from './item-models';
import { createItemModel } from './item-models';

const iconLog = log.logger('items');
/** The loading warm-up's system (`engine/render/Warmup.tsx`), registered while it runs. */
const WARMUP_SYSTEM = 'render.warmup';
/**
 * How often to look for it while loading (`systems()` lists every system). It lives at least 7
 * frames (6 smooth ones in a row) and about 8–11 (measured), so every other frame never misses it.
 */
const WARMUP_POLL_FRAMES = 2;
const DEG = Math.PI / 180;
const _box = new Box3();
const _size = new Vector3();
const _centre = new Vector3();
const _dir = new Vector3();
const _clear = new Color();

type EnvironmentContext = {
  getUV?: (node: Node, builder: NodeBuilder) => Node<'vec3'>;
  getTextureLevel?: (node: Node) => Node<'float'>;
};

/**
 * The studio's light for reflections (`scene.environmentNode`), so metal (the torch, the key, the
 * payal) reads as metal. three's `EnvironmentNode` asks for it under a context giving a world
 * direction (the reflection; the normal for diffuse) and a roughness, as it would a PMREM (the
 * sky does the same, `engine/render/tsl/sky.ts`); this answers analytically: a dark floor rising
 * to a warm wall, and a soft box over the key's shoulder whose edge is as sharp as the surface is
 * smooth. No PMREM: rendering one compiles its pipelines synchronously, which stalled a frame
 * early in play by ~0.5 s on WebGPU and ~0.1 s on WebGL (measured).
 */
class StudioEnvironmentNode extends TempNode<'vec3'> {
  constructor() {
    super('vec3');
  }

  override setup(builder: NodeBuilder): Node<'vec3'> {
    const S = ICON.studio;
    const context = builder.context as EnvironmentContext;
    const dir = normalize(context.getUV?.(this, builder) ?? normalWorld);
    const roughness = context.getTextureLevel?.(this) ?? float(1);
    const k = ICON.light.key.position;
    const toBox = normalize(vec3(k[0], k[1], k[2]));
    const room = mix(color(S.floor), color(S.wall), smoothstep(-0.35, 0.45, dir.y));
    const lobe = pow(max(dot(dir, toBox), 0), mix(S.boxSharpness, 1.5, roughness));
    return room.add(
      color(S.box)
        .mul(lobe)
        .mul(mix(S.boxStrength, S.boxStrength * 0.3, roughness)),
    );
  }
}

export type ItemIconsProps = {
  /** Where each item's picture goes. */
  readonly store: ItemIconsStore;
};

/**
 * The icons' little studio: the item alone under a warm key, a cool fill and a rim with a soft
 * studio for reflections, seen 3/4 from above; drawn into a half-float target (linear light, MSAA,
 * a clear background), then through AgX and sRGB (the game's output, `engine/render/post`) into
 * an 8-bit target that is read back. Straight alpha: the edges' colour is divided by their
 * coverage, so the picture sits on the cloth without a dark fringe.
 */
type IconStudio = {
  /** Poses the model in the studio, framed to fill the picture. */
  stage(model: ItemModel): void;
  /** Compiles what the staged model needs (render phase: the renderer's target is swapped). */
  compile(): Promise<void>;
  /** Draws the staged model and reads it back as top-down RGBA rows (render phase). */
  draw(): Promise<Uint8ClampedArray>;
  dispose(): void;
};

function createIconStudio(renderer: Renderer): IconStudio {
  const size = ICON.sizePx;
  const scene = new Scene();
  scene.name = 'item-icons';
  const camera = new PerspectiveCamera(ICON.fovDeg, 1, 0.001, 20);
  const L = ICON.light;
  for (const l of [L.key, L.fill, L.rim]) {
    const light = new DirectionalLight(new Color(l.color), l.intensity);
    light.position.set(l.position[0], l.position[1], l.position[2]);
    scene.add(light);
  }
  scene.add(new AmbientLight(0xffffff, L.ambient));
  scene.environmentNode = new StudioEnvironmentNode();
  const holder = new Group();
  scene.add(holder);

  const linear = new RenderTarget(size, size, { type: HalfFloatType, samples: 4 });
  const display = new RenderTarget(size, size, { type: UnsignedByteType, depthBuffer: false });
  const sampled = texture(linear.texture);
  const straight = sampled.rgb.div(max(sampled.a, 1e-4));
  const toDisplay = new NodeMaterial();
  toDisplay.name = 'item-icon-output';
  toDisplay.fragmentNode = vec4(
    renderOutput(
      toneMapping(AgXToneMapping, ICON.exposure, vec4(straight, 1)),
      NoToneMapping,
      SRGBColorSpace,
    ).rgb,
    sampled.a,
  );
  // Written as is: no blending (it would multiply the alpha in again), no depth.
  toDisplay.blending = NoBlending;
  toDisplay.depthTest = false;
  toDisplay.depthWrite = false;
  // A screen-covering triangle in clip space, drawn as an ordinary mesh so `compileAsync` builds
  // exactly what `render` draws (three's QuadMesh swaps its vertex node in only while it renders,
  // so a compile of it misses: a 0.15 s first draw on WebGL). Its UVs are QuadMesh's (v grows
  // downward), which is how three samples a render target on both backends.
  toDisplay.vertexNode = vec4(positionGeometry.xy, 0, 1);
  const quadGeometry = new BufferGeometry();
  quadGeometry.setAttribute(
    'position',
    new Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3),
  );
  quadGeometry.setAttribute('uv', new Float32BufferAttribute([0, -1, 0, 1, 2, 1], 2));
  const quad = new Mesh(quadGeometry, toDisplay);
  quad.frustumCulled = false;
  const quadCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  // WebGL reads rows from the bottom up; WebGPU from the top.
  const bottomUp = activeBackend(renderer) === 'webgl';
  const pixels = new Uint8ClampedArray(size * size * 4);

  /** Runs `fn` with the renderer drawing into `target` on a clear background, then restores. */
  const into = <T,>(target: RenderTarget, fn: () => T): T => {
    const previous = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    renderer.getClearColor(_clear);
    const alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = true;
    try {
      return fn();
    } finally {
      renderer.setRenderTarget(previous);
      renderer.setClearColor(_clear, alpha);
      renderer.autoClear = autoClear;
    }
  };

  return {
    stage(model) {
      holder.clear();
      holder.add(model.object);
      holder.updateMatrixWorld(true);
      _box.setFromObject(model.object);
      _box.getSize(_size);
      _box.getCenter(_centre);
      viewDirection(ICON.yawDeg * DEG, iconPitchRad(_size), _dir);
      const distance = frameDistance(_box.min, _box.max, _dir, ICON.fovDeg * DEG, ICON.fill);
      camera.position.copy(_centre).addScaledVector(_dir, distance);
      camera.near = Math.max(0.001, distance * 0.05);
      camera.far = distance * 4;
      camera.updateProjectionMatrix();
      camera.lookAt(_centre);
      camera.updateMatrixWorld();
    },
    compile: () =>
      Promise.all([
        into(linear, () => renderer.compileAsync(scene, camera)),
        into(display, () => renderer.compileAsync(quad, quadCamera)),
      ]).then(() => undefined),
    draw() {
      into(linear, () => renderer.render(scene, camera));
      into(display, () => renderer.render(quad, quadCamera));
      return renderer
        .readRenderTargetPixelsAsync(display, 0, 0, size, size)
        .then((data) => toImageRows(data as ArrayLike<number>, size, size, bottomUp, pixels));
    },
    dispose() {
      holder.clear();
      linear.dispose();
      display.dispose();
      toDisplay.dispose();
      quadGeometry.dispose();
    },
  };
}

/** A picture's pixels as a PNG data URL (encoded off the main thread by `toBlob`). */
function encode(rows: Uint8ClampedArray, size: number): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('no 2D canvas for the item icons'));
  ctx.putImageData(new ImageData(new Uint8ClampedArray(rows), size, size), 0, 0);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('the icon canvas made no PNG'));
        return;
      }
      const reader = new FileReader();
      reader.onload = () =>
        typeof reader.result === 'string'
          ? resolve(reader.result)
          : reject(new Error('the icon PNG read as no URL'));
      reader.onerror = () => reject(reader.error ?? new Error('reading the icon PNG failed'));
      reader.readAsDataURL(blob);
    }, 'image/png');
  });
}

/**
 * Renders every item's model to a small picture for the jhola (P11.4, GDD §11; inside the Canvas
 * and the asset provider). Starts when the loading warm-up is over (while the game waits on Click
 * to begin) or when play starts, then draws one item at a time in the render phase, each
 * compiled asynchronously first, and writes a PNG data URL per item to `store`. WebGPU draws them
 * without a slow frame; on WebGL the drivers' shader compiles still cost a few 50 ms frames
 * (measured), hence the start before play. Data URLs outlive this game (nothing to revoke): an
 * item already in the store isn't drawn again.
 * Debug: `__DS__.state().icons` (`{ drawn, failed, pending, done }`), `__DS__.icons.urls()`.
 */
export function ItemIcons({ store }: ItemIconsProps): null {
  const scheduler = useScheduler();
  const renderer = useRenderer();
  const assets = useAssets();

  useEffect(() => {
    let cancelled = false;
    let started = false;
    let onStart: () => void = () => {};
    const start = new Promise<void>((resolve) => {
      onStart = resolve;
    });
    // One job at a time runs in the render phase (the renderer's target is ours for it).
    let job: { run: () => Promise<unknown>; done: (p: Promise<unknown>) => void } | null = null;
    const inRenderPhase = <T,>(run: () => Promise<T>): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        job = { run, done: (p) => (p as Promise<T>).then(resolve, reject) };
      });
    // `done`: nothing more to draw (and no asset held for it) in this game.
    const stats = { drawn: 0, failed: [] as ItemId[], pending: 0, done: false };
    // Start once the loading warm-up has finished (its system came and went: the game waits on
    // Click to begin, so the first draws' shader compiles cost nobody a frame), or once play has
    // begun (the simulation has stepped) whichever comes first.
    let warming = false;
    const readyToStart = (ctx: { readonly elapsedS: number; readonly frame: number }): boolean => {
      if (ctx.elapsedS > 0) return true;
      if (ctx.frame % WARMUP_POLL_FRAMES !== 0) return false;
      const now = scheduler.systems().some((s) => s.id === WARMUP_SYSTEM);
      const done = warming && !now;
      warming = now;
      return done;
    };
    let studio: IconStudio | null = null;
    let model: ItemModel | null = null;

    const drawOne = async (def: ItemDef): Promise<void> => {
      model = await createItemModel(def, assets);
      if (cancelled || !studio) return;
      const s = studio;
      s.stage(model);
      await inRenderPhase(() => s.compile());
      if (cancelled) return;
      // Boxed, so this waits for the draw's submission only, not its readback: the model (and a
      // prop's asset ref) goes as soon as the GPU has its commands.
      const drawn = await inRenderPhase(async () => ({ rows: s.draw() }));
      model.dispose();
      model = null;
      const rows = await drawn.rows;
      if (cancelled) return;
      const url = await encode(rows, ICON.sizePx);
      if (cancelled) return;
      store.setState({ [def.id]: url });
      stats.drawn += 1;
    };

    const run = async (): Promise<void> => {
      await start;
      if (cancelled) return;
      // Props' models first: they hold an asset ref while drawn, so they're done soonest.
      const todo = [...ITEMS.values()]
        .filter((d) => store.getState()[d.id] === undefined)
        .sort((a, b) => Number('procedural' in a.model) - Number('procedural' in b.model));
      stats.pending = todo.length;
      if (todo.length === 0) {
        stats.done = true;
        return;
      }
      studio = await inRenderPhase(async () => createIconStudio(renderer));
      for (const def of todo) {
        if (cancelled) return;
        try {
          await drawOne(def);
        } catch (error) {
          stats.failed.push(def.id);
          iconLog.warn(`the jhola's picture of ${def.id} failed`, error);
          model?.dispose();
          model = null;
        }
        stats.pending -= 1;
      }
      studio?.dispose();
      studio = null;
      stats.done = true;
    };
    run().catch((error: unknown) => iconLog.warn("the jhola's pictures failed", error));

    const removers = [
      scheduler.register({
        id: 'render.itemIcons',
        phase: 'render',
        // After the post pipeline (0) and examine (100), before the debug frame stats (1000).
        order: 110,
        enabled: true,
        update: (ctx) => {
          if (!started && readyToStart(ctx)) {
            started = true;
            onStart();
          }
          const next = job;
          if (!next) return;
          job = null;
          let result: Promise<unknown>;
          try {
            result = next.run();
          } catch (error) {
            // An icon's failure is the icon's (a warning), never a system error (fatal).
            result = Promise.reject(error);
          }
          next.done(result);
        },
      }),
      exposeDebugState('icons', () => ({
        drawn: stats.drawn,
        failed: [...stats.failed],
        pending: stats.pending,
        done: stats.done,
      })),
      exposeDebug('icons', { urls: () => store.getState() }),
    ];
    return () => {
      cancelled = true;
      for (const remove of removers) remove();
      model?.dispose();
      studio?.dispose();
    };
  }, [scheduler, renderer, assets, store]);

  return null;
}
