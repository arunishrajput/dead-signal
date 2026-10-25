/**
 * three.js loaders for built assets (ARCHITECTURE §18): GLTFLoader with the meshopt decoder and a
 * KTX2Loader whose transcoder targets what this renderer supports (`detectSupport`), plus the
 * disposal that frees their GPU resources.
 */

import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import type { AnimationClip, Material, Object3D, Texture } from 'three/webgpu';
import { EquirectangularReflectionMapping, LinearFilter, Mesh, WebGPURenderer } from 'three/webgpu';

export type LoadedModel = {
  /** Shared by every holder: place copies with {@link instantiateModel}. */
  readonly scene: Object3D;
  /** `LOD0…n` children in order, or `[scene]` when the model has no chain. */
  readonly lods: readonly Object3D[];
  readonly animations: readonly AnimationClip[];
};

/** A font registered with the document (canvas text can use `weight family`). */
export type LoadedFont = {
  readonly family: string;
  readonly weight: number;
  readonly faces: readonly FontFace[];
};

/** One face of a font to load: an absolute URL and its unicode-range. */
export type FontFaceSource = { readonly url: string; readonly unicodeRange: string };

export type AssetLoaders = {
  readonly texture: (url: string) => Promise<Texture>;
  /** An equirect environment, ready for PMREM (`scene.environment`). */
  readonly hdri: (url: string) => Promise<Texture>;
  readonly model: (url: string) => Promise<LoadedModel>;
  /** Raw bytes; the audio engine (P9) decodes them. */
  readonly audio: (url: string, signal: AbortSignal) => Promise<ArrayBuffer>;
  /** Loads every face and adds it to `document.fonts`. */
  readonly font: (
    family: string,
    weight: number,
    faces: readonly FontFaceSource[],
  ) => Promise<LoadedFont>;
  readonly dispose: () => void;
};

const LOD_NAME = /^LOD(\d+)$/;

/** The LOD levels the build wrote as `LOD0…n` scene children, in order. */
export function lodLevels(scene: Object3D): Object3D[] {
  const levels = scene.children
    .filter((c) => LOD_NAME.test(c.name))
    .sort((a, b) => Number(LOD_NAME.exec(a.name)?.[1]) - Number(LOD_NAME.exec(b.name)?.[1]));
  return levels.length > 0 ? levels : [scene];
}

/**
 * A bilinear-filtered copy of a loaded HDRI for `scene.background` (shares the image data; the
 * caller disposes it). The loaded texture itself stays nearest-filtered for `scene.environment`;
 * see the `hdri` loader.
 */
export function displayCopy(hdri: Texture): Texture {
  const copy = hdri.clone();
  copy.minFilter = LinearFilter;
  copy.magFilter = LinearFilter;
  copy.needsUpdate = true;
  return copy;
}

/** A placeable copy: its own transforms, sharing geometry, materials and textures. */
export function instantiateModel(model: LoadedModel): Object3D {
  return model.scene.clone(true);
}

/**
 * @param transcoderPath where `basis_transcoder.{js,wasm}` live. Leave it out to use the copy
 * three's KTX2Loader references with `new URL(…, import.meta.url)`, which Vite emits with a
 * content hash (cache-safe, always the matching three version).
 */
export function createThreeLoaders(renderer: unknown, transcoderPath?: string): AssetLoaders {
  if (!(renderer instanceof WebGPURenderer)) throw new Error('asset loaders need a WebGPURenderer');
  const ktx2 = new KTX2Loader().detectSupport(renderer);
  if (transcoderPath !== undefined) ktx2.setTranscoderPath(transcoderPath);
  const gltf = new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  return {
    texture: (url) => ktx2.loadAsync(url),
    hdri: async (url) => {
      const texture = await ktx2.loadAsync(url);
      texture.mapping = EquirectangularReflectionMapping;
      // Filtering stays as KTX2Loader sets it for float formats (nearest). In three r186 a
      // linear magFilter on this RGBA16F DataTexture breaks PMREM's equirect pass: environment
      // lighting comes out red-only on both backends (P3.8). To show it as a background, use
      // {@link displayCopy}.
      return texture;
    },
    model: async (url) => {
      const { scene, animations } = await gltf.loadAsync(url);
      return { scene, lods: lodLevels(scene), animations };
    },
    audio: async (url, signal) => {
      const res = await fetch(url, { signal });
      if (!res.ok) throw new Error(`GET ${url}: HTTP ${res.status}`);
      return res.arrayBuffer();
    },
    font: async (family, weight, faces) => {
      const loaded = await Promise.all(
        faces.map((f) =>
          new FontFace(family, `url(${f.url})`, {
            weight: String(weight),
            unicodeRange: f.unicodeRange,
          }).load(),
        ),
      );
      for (const face of loaded) document.fonts.add(face);
      return { family, weight, faces: loaded };
    },
    dispose: () => ktx2.dispose(),
  };
}

/** Removes a loaded font's faces from the document. */
export function disposeFont(font: LoadedFont): void {
  if (typeof document === 'undefined') return;
  for (const face of font.faces) document.fonts.delete(face);
}

function disposeMaterial(material: Material): void {
  // Every texture a material references sits in one of its own properties (map, normalMap, …).
  for (const value of Object.values(material)) {
    if (value !== null && typeof value === 'object' && 'isTexture' in value && value.isTexture) {
      (value as Texture).dispose(); // narrowed by isTexture
    }
  }
  material.dispose();
}

/** Frees a loaded model's geometries, materials and textures. */
export function disposeModel(model: LoadedModel): void {
  const materials = new Set<Material>();
  model.scene.traverse((o) => {
    if (o instanceof Mesh) {
      o.geometry.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m);
    }
  });
  for (const m of materials) disposeMaterial(m);
}
