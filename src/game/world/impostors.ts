import type { BufferGeometry, Material, Renderer } from 'three/webgpu';
import {
  Box3,
  Color,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  OrthographicCamera,
  RenderTarget,
  Scene,
  UnsignedByteType,
} from 'three/webgpu';
import type { ImpostorAtlas } from './tree-materials';

/** One part of the tree to bake, with its material for each pass. */
export type ImpostorPart = {
  readonly geometry: BufferGeometry;
  readonly albedo: Material;
  readonly normal: Material;
};

export type BakedImpostor = ImpostorAtlas & { dispose(): void };

/** Margin round the tree inside each view, m. */
const MARGIN_M = 0.3;

/**
 * Bakes a species' tree models into impostor atlases (P5.3): one row per model, each `views`
 * orthographic views round the tree (view i from bearing i/views of a turn, measured from +z
 * towards +x in the tree's frame), side by side; once as unlit colour with coverage in alpha
 * (half float: dark foliage would band in 8 bits) and once as view-space normals. All rows share
 * one frame (the models' union). Runs on the game's renderer between frames; restores what it
 * touches.
 */
export function bakeImpostors(
  renderer: Renderer,
  models: readonly (readonly ImpostorPart[])[],
  options: { readonly views: number; readonly widthPx: number; readonly heightPx: number },
): BakedImpostor {
  const { views, widthPx, heightPx } = options;
  const rows = models.length;
  const box = new Box3();
  for (const part of models.flat()) {
    part.geometry.computeBoundingBox();
    if (part.geometry.boundingBox) box.union(part.geometry.boundingBox);
  }
  const reach = Math.max(
    Math.abs(box.min.x),
    Math.abs(box.max.x),
    Math.abs(box.min.z),
    Math.abs(box.max.z),
  );
  const halfW = reach + MARGIN_M;
  const bottom = Math.max(box.min.y, -0.5);
  const height = box.max.y - bottom + MARGIN_M;
  // Keep the texels square-ish: the frame's aspect follows the tile's.
  const widthM = Math.max(2 * halfW, (height * widthPx) / heightPx);
  const heightM = Math.max(height, (widthM * heightPx) / widthPx);

  const scene = new Scene();
  const camera = new OrthographicCamera(-widthM / 2, widthM / 2, heightM, 0, 0.1, reach * 4 + 10);
  const distance = reach * 2 + 5;

  const target = (type: typeof HalfFloatType | typeof UnsignedByteType): RenderTarget => {
    const rt = new RenderTarget(widthPx * views, heightPx * rows, {
      type,
      depthBuffer: true,
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
    });
    rt.scissorTest = true;
    return rt;
  };
  const albedo = target(HalfFloatType);
  const normal = target(UnsignedByteType);

  const previous = {
    target: renderer.getRenderTarget(),
    autoClear: renderer.autoClear,
    clearColor: renderer.getClearColor(new Color()),
    clearAlpha: renderer.getClearAlpha(),
  };
  renderer.autoClear = false;
  for (const [rt, pass] of [
    [albedo, 'albedo'],
    [normal, 'normal'],
  ] as const) {
    // Normals clear to "facing the camera", so filtered edges don't turn away and catch a rim.
    renderer.setClearColor(pass === 'normal' ? new Color(0.5, 0.5, 1) : new Color(0, 0, 0), 0);
    renderer.setRenderTarget(rt);
    rt.viewport.set(0, 0, widthPx * views, heightPx * rows);
    rt.scissor.set(0, 0, widthPx * views, heightPx * rows);
    renderer.clear();
    models.forEach((parts, row) => {
      scene.clear();
      for (const part of parts) {
        const mesh = new Mesh(part.geometry, pass === 'albedo' ? part.albedo : part.normal);
        mesh.frustumCulled = false;
        scene.add(mesh);
      }
      for (let v = 0; v < views; v++) {
        const bearing = (v / views) * Math.PI * 2;
        camera.position.set(Math.sin(bearing) * distance, bottom, Math.cos(bearing) * distance);
        camera.lookAt(0, bottom, 0);
        camera.updateMatrixWorld();
        rt.viewport.set(v * widthPx, row * heightPx, widthPx, heightPx);
        rt.scissor.set(v * widthPx, row * heightPx, widthPx, heightPx);
        renderer.render(scene, camera);
      }
    });
  }
  renderer.setRenderTarget(previous.target);
  renderer.autoClear = previous.autoClear;
  renderer.setClearColor(previous.clearColor, previous.clearAlpha);
  scene.clear();

  return {
    albedo: albedo.texture,
    normal: normal.texture,
    views,
    rows,
    widthM,
    heightM,
    bottomM: bottom,
    dispose() {
      albedo.dispose();
      normal.dispose();
    },
  };
}
