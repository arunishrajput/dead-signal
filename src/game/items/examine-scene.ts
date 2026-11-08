import type { ItemDef, ItemDetail } from '@content/schemas/item.schema';
import { EXAMINE_TUNING } from '@content/tuning/examine';
import type { LoadedFont } from '@engine/assets';
import type { AssetId } from '@generated/assets';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { positionGeometry, vec4 } from 'three/tsl';
import type { Renderer, Texture } from 'three/webgpu';
import {
  AmbientLight,
  Box3,
  CanvasTexture,
  Color,
  DirectionalLight,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Quaternion,
  Scene,
  Sphere,
  SRGBColorSpace,
  Vector3,
} from 'three/webgpu';
import type { ExamineView } from './examine-view';
import { frameDistance, START_VIEW } from './examine-view';
import type { ItemModel, ItemModelAssets } from './item-models';
import { createItemModel } from './item-models';

/** The engravings' face (Devanagari and Latin; scratched-in hand lettering). */
const ENGRAVING_FONT: AssetId = 'font/kalam-bold-01';
/** Canvas pixels per metre of engraving plate. */
const ENGRAVING_PX_PER_M = 24_000;
const _box = new Box3();
const _sphere = new Sphere();
const _q = new Quaternion();
const _z = new Vector3(0, 0, 1);
const _n = new Vector3();

export type ExamineAssets = ItemModelAssets & {
  acquireFont(id: AssetId): Promise<LoadedFont>;
};

/**
 * The examine view's own little scene (P11.5): the item turned before a fixed camera, lit by a
 * warm key, a cool fill and a rim with a soft room environment (metal reads as metal), drawn over
 * a dimmed frame of the paused world (`render`, after the post pipeline: depth cleared, colour
 * kept). Engraved details are drawn on plates of canvas text.
 */
export type ExamineScene = {
  /** Shows `def` (loads its model); resolves when it's in. A later call wins. */
  show(def: ItemDef): Promise<void>;
  hide(): void;
  readonly shown: ItemDef | null;
  setView(view: ExamineView): void;
  setAspect(aspect: number): void;
  /** Where the camera stands at zoom 1 and its field of view (for `detailInView`). */
  readonly frame: { readonly distanceM: number; readonly fovRad: number };
  /** The model-space point the item turns about. */
  readonly centre: Vector3;
  render(): void;
  dispose(): void;
};

export function createExamineScene(renderer: Renderer, assets: ExamineAssets): ExamineScene {
  const T = EXAMINE_TUNING;
  const scene = new Scene();
  scene.name = 'examine';
  const fovRad = (T.fovDeg * Math.PI) / 180;
  const camera = new PerspectiveCamera(T.fovDeg, 1, 0.001, 10);

  // A soft room for reflections (built once, on the first look).
  let environment: Texture | null = null;
  const pmrem = new PMREMGenerator(renderer);

  const key = new DirectionalLight(new Color('#ffd9a8'), T.light.key);
  key.position.set(-1, 1.4, 1.2);
  const fill = new DirectionalLight(new Color('#a9b8d6'), T.light.fill);
  fill.position.set(1.2, 0.2, 0.8);
  const rim = new DirectionalLight(new Color('#ffe6c4'), T.light.rim);
  rim.position.set(0.3, 0.8, -1.4);
  scene.add(key, fill, rim, new AmbientLight(0xffffff, T.light.ambient));

  // The world behind, dimmed: a full-screen quad in clip space, drawn first.
  const dimMaterial = new MeshBasicNodeMaterial();
  dimMaterial.vertexNode = vec4(positionGeometry.xy, 0, 1);
  dimMaterial.color = new Color(0, 0, 0);
  dimMaterial.transparent = true;
  dimMaterial.opacity = T.dim;
  dimMaterial.depthTest = false;
  dimMaterial.depthWrite = false;
  const dimGeometry = new PlaneGeometry(2, 2);
  const dim = new Mesh(dimGeometry, dimMaterial);
  dim.frustumCulled = false;
  dim.renderOrder = -1;
  scene.add(dim);

  const pivot = new Group();
  scene.add(pivot);
  const centre = new Vector3();
  const frame = { distanceM: 1, fovRad };
  let view: ExamineView = START_VIEW;
  let shown: ItemDef | null = null;
  let model: ItemModel | null = null;
  let token = 0;
  const plates: { mesh: Mesh; texture: Texture; material: MeshStandardNodeMaterial }[] = [];
  let font: LoadedFont | null = null;
  let fontHeld = false;

  const place = (): void => {
    pivot.rotation.set(view.pitchRad, view.yawRad, 0, 'XYZ');
    camera.position.set(0, 0, frame.distanceM / view.zoom);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
  };

  const engrave = (detail: ItemDetail, parent: Group): void => {
    const e = detail.engraving;
    if (!e) return;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(64, Math.round(e.sizeM[0] * ENGRAVING_PX_PER_M));
    canvas.height = Math.max(16, Math.round(e.sizeM[1] * ENGRAVING_PX_PER_M));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const family = font?.family ?? 'serif';
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = e.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(canvas.height * 0.72)}px "${family}"`;
    ctx.fillText(e.text, canvas.width / 2, canvas.height * 0.55, canvas.width * 0.96);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    const material = new MeshStandardNodeMaterial();
    material.map = texture;
    material.transparent = true;
    material.depthWrite = false;
    material.metalness = 0.4;
    material.roughness = 0.7;
    material.polygonOffset = true;
    material.polygonOffsetFactor = -2;
    const mesh = new Mesh(new PlaneGeometry(e.sizeM[0], e.sizeM[1]), material);
    mesh.position.set(detail.at[0], detail.at[1], detail.at[2]);
    _n.set(detail.normal[0], detail.normal[1], detail.normal[2]).normalize();
    mesh.quaternion.copy(_q.setFromUnitVectors(_z, _n));
    parent.add(mesh);
    plates.push({ mesh, texture, material });
  };

  const clear = (): void => {
    for (const p of plates) {
      p.mesh.removeFromParent();
      p.mesh.geometry.dispose();
      p.material.dispose();
      p.texture.dispose();
    }
    plates.length = 0;
    model?.dispose();
    model = null;
  };

  return {
    async show(def) {
      const mine = ++token;
      clear();
      shown = def;
      view = START_VIEW;
      if (!environment) {
        const room = new RoomEnvironment();
        environment = pmrem.fromScene(room, 0.04).texture;
        room.dispose();
        scene.environment = environment;
      }
      if (def.details.some((d) => d.engraving) && !fontHeld) {
        font = await assets.acquireFont(ENGRAVING_FONT);
        fontHeld = true;
        await document.fonts.load(`700 16px "${font.family}"`, 'मुन्नी 1985');
      }
      const loaded = await createItemModel(def, assets);
      if (mine !== token) {
        loaded.dispose();
        return;
      }
      model = loaded;
      const holder = new Group();
      holder.add(loaded.object);
      for (const d of def.details) engrave(d, holder);
      // Turn about the model's middle; frame its bounding sphere.
      _box.setFromObject(loaded.object).getBoundingSphere(_sphere);
      centre.copy(_box.getCenter(_sphere.center));
      holder.position.set(-centre.x, -centre.y, -centre.z);
      frame.distanceM = frameDistance(Math.max(_sphere.radius, 0.005), fovRad, T.fill);
      pivot.clear();
      pivot.add(holder);
      place();
    },
    hide() {
      token++;
      clear();
      pivot.clear();
      shown = null;
    },
    get shown() {
      return shown;
    },
    setView(next) {
      view = next;
      place();
    },
    setAspect(aspect) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    },
    frame,
    centre,
    render() {
      if (!shown || !model) return;
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(scene, camera);
      renderer.autoClear = autoClear;
    },
    dispose() {
      clear();
      dimGeometry.dispose();
      dimMaterial.dispose();
      environment?.dispose();
      pmrem.dispose();
      if (fontHeld) assets.release(ENGRAVING_FONT);
    },
  };
}
