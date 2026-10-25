/**
 * glTF → `public/assets/models/<category>/<name>.glb` (ASSETS §4): dedup, prune, resample, weld,
 * an optional LOD chain, KTX2 textures, then meshopt (EXT_meshopt_compression + quantization).
 *
 * LOD chain: one file whose scene holds sibling nodes `LOD0`, `LOD1`, … (meshopt simplify to each
 * preset ratio). Every level shares the same materials and textures, so a chain costs only its
 * extra geometry. The runtime turns the levels into a three.js `LOD`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Document, Mesh, Node, Scene } from '@gltf-transform/core';
import { Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRTextureBasisu } from '@gltf-transform/extensions';
import {
  compactPrimitive,
  dedup,
  getGLPrimitiveCount,
  getTextureColorSpace,
  listTextureSlots,
  meshopt,
  prune,
  resample,
  simplifyPrimitive,
  weld,
} from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { estimateGpuBytes } from './budgets.ts';
import type { ModelPreset } from './presets.ts';
import { MODEL_PRESETS } from './presets.ts';
import type { AssetEntry } from './schema.ts';
import { ktxCreate } from './tools.ts';

type ModelEntry = Extract<AssetEntry, { type: 'model' }>;

export type ModelOutput = {
  readonly glb: Uint8Array;
  /** Triangles per LOD level (one entry without a chain). */
  readonly lodTris: readonly number[];
  readonly bones: number;
  readonly textures: number;
  readonly gpuBytes: number;
};

export async function createIO(): Promise<NodeIO> {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
  return new NodeIO()
    .setLogger(new Logger(Logger.Verbosity.WARN))
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      'meshopt.encoder': MeshoptEncoder,
      'meshopt.decoder': MeshoptDecoder,
    });
}

/** The one `.gltf`/`.glb` at the top of a source folder. */
export function findModel(dir: string): string {
  const models = readdirSync(dir)
    .filter((f) => /\.(gltf|glb)$/i.test(f))
    .sort();
  if (models.length !== 1 || models[0] === undefined) {
    throw new Error(`${dir}: expected exactly one .gltf/.glb, found ${models.length}`);
  }
  return join(dir, models[0]);
}

const TRIANGLE_MODES = new Set([4, 5, 6]); // TRIANGLES, TRIANGLE_STRIP, TRIANGLE_FAN

export function trisUnder(nodes: readonly Node[]): number {
  let tris = 0;
  for (const root of nodes) {
    root.traverse((n) => {
      for (const prim of n.getMesh()?.listPrimitives() ?? []) {
        if (TRIANGLE_MODES.has(prim.getMode())) tris += getGLPrimitiveCount(prim);
      }
    });
  }
  return tris;
}

/**
 * Wraps each scene's roots in `LOD0` and adds `LOD1…n` as simplified copies of that tree. Returns
 * triangles per level of the first scene.
 */
export function buildLods(doc: Document, ratios: readonly number[], error: number): number[] {
  const scene: Scene | undefined = doc.getRoot().listScenes()[0];
  if (scene === undefined) throw new Error('model has no scene');
  if (ratios.length <= 1) return [trisUnder(scene.listChildren())];
  if (doc.getRoot().listSkins().length > 0) throw new Error('LOD chains need static meshes');

  const roots = scene.listChildren();
  const lod0 = doc.createNode('LOD0');
  for (const r of roots) {
    scene.removeChild(r);
    lod0.addChild(r);
  }
  scene.addChild(lod0);
  const levels = [lod0];

  for (const [i, ratio] of ratios.slice(1).entries()) {
    const meshes = new Map<Mesh, Mesh>();
    const lodMesh = (src: Mesh): Mesh => {
      let copy = meshes.get(src);
      if (copy === undefined) {
        copy = doc.createMesh(src.getName());
        for (const prim of src.listPrimitives()) {
          // clone() shares the accessors; simplifyPrimitive gives the copy its own indices and
          // compacts into new attributes, leaving the source primitive untouched.
          copy.addPrimitive(
            simplifyPrimitive(prim.clone(), { simplifier: MeshoptSimplifier, ratio, error }),
          );
        }
        meshes.set(src, copy);
      }
      return copy;
    };
    const cloneTree = (n: Node): Node => {
      const c = doc
        .createNode(n.getName())
        .setTranslation(n.getTranslation())
        .setRotation(n.getRotation())
        .setScale(n.getScale());
      const mesh = n.getMesh();
      if (mesh) c.setMesh(lodMesh(mesh));
      for (const child of n.listChildren()) c.addChild(cloneTree(child));
      return c;
    };
    const lod = doc.createNode(`LOD${i + 1}`);
    for (const r of roots) lod.addChild(cloneTree(r));
    scene.addChild(lod);
    levels.push(lod);
  }
  return levels.map((l) => trisUnder([l]));
}

/** Re-encodes every embedded image as KTX2: normals UASTC, colour/data by the preset. */
async function compressTextures(
  doc: Document,
  preset: ModelPreset,
  tmpDir: string,
): Promise<{ count: number; gpuBytes: number }> {
  const textures = doc.getRoot().listTextures();
  let gpuBytes = 0;
  for (const [i, tex] of textures.entries()) {
    const image = tex.getImage();
    if (image === null || tex.getMimeType() === 'image/ktx2') continue;
    const normal = listTextureSlots(tex).some((s) => /normal/i.test(s));
    const srgb = getTextureColorSpace(tex) === 'srgb';
    const alpha = srgb && !(await sharp(image).stats()).isOpaque;
    let img = sharp(image).resize({
      width: preset.textureSizePx,
      height: preset.textureSizePx,
      fit: 'inside',
      withoutEnlargement: true,
      kernel: 'lanczos3',
    });
    if (srgb) img = img.gamma();
    if (!alpha) img = img.removeAlpha();
    const png = join(tmpDir, `texture-${i}.png`);
    const info = await img.toColourspace('srgb').png().toFile(png);
    const ktx = join(tmpDir, `texture-${i}.ktx2`);
    ktxCreate({
      input: png,
      output: ktx,
      encoding: normal ? 'uastc' : preset.colorEncoding,
      format: !srgb ? 'R8G8B8_UNORM' : alpha ? 'R8G8B8A8_SRGB' : 'R8G8B8_SRGB',
      transfer: srgb ? 'srgb' : 'linear',
      mipmaps: true,
      normal,
    });
    tex
      .setImage(readFileSync(ktx))
      .setMimeType('image/ktx2')
      .setURI(`${tex.getName() || `texture-${i}`}.ktx2`);
    gpuBytes += estimateGpuBytes(info.width, info.height);
  }
  if (textures.length > 0) doc.createExtension(KHRTextureBasisu).setRequired(true);
  return { count: textures.length, gpuBytes };
}

/**
 * Simplifies every mesh in the first scene so the scene has at most `maxTris` triangles. Scans
 * have fragmented UV atlases, and the usual simplifier won't collapse an edge across a UV seam
 * (a boulder stopped at 54k of 124k), so this runs meshopt in `Permissive` mode (seams may move,
 * which a scan's noisy texture hides) with a loose error bound, then compacts the vertices.
 * Shared meshes are simplified once.
 */
export function capTriangles(doc: Document, maxTris: number): number {
  const scene: Scene | undefined = doc.getRoot().listScenes()[0];
  if (scene === undefined) throw new Error('model has no scene');
  const before = trisUnder(scene.listChildren());
  if (before <= maxTris) return before;
  const ratio = maxTris / before;
  const done = new Set<Mesh>();
  for (const root of scene.listChildren()) {
    root.traverse((n) => {
      const mesh = n.getMesh();
      if (!mesh || done.has(mesh)) return;
      done.add(mesh);
      for (const prim of mesh.listPrimitives()) {
        const position = prim.getAttribute('POSITION');
        const indices = prim.getIndices();
        if (!position || !indices) continue;
        const source = Uint32Array.from(indices.getArray() ?? []);
        const target = Math.max(3, Math.floor((source.length * ratio) / 3) * 3);
        const [simplified, _error] = MeshoptSimplifier.simplify(
          source,
          Float32Array.from(position.getArray() ?? []),
          3,
          target,
          1,
          ['Permissive'],
        );
        indices.setArray(simplified as Uint32Array<ArrayBuffer>);
        compactPrimitive(prim);
      }
    });
  }
  return trisUnder(scene.listChildren());
}

export async function buildModel(
  e: ModelEntry,
  srcDir: string,
  tmpDir: string,
  io: NodeIO,
): Promise<ModelOutput> {
  const preset = MODEL_PRESETS[e.preset];
  const doc = await io.read(findModel(srcDir));
  await doc.transform(dedup(), prune(), resample(), weld());
  if (e.maxTris !== undefined) capTriangles(doc, e.maxTris);
  const lodTris = buildLods(doc, preset.lods, preset.lodError);
  const { count, gpuBytes } = await compressTextures(doc, preset, tmpDir);
  await doc.transform(prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const bones = Math.max(
    0,
    ...doc
      .getRoot()
      .listSkins()
      .map((s) => s.listJoints().length),
  );
  return { glb: await io.writeBinary(doc), lodTris, bones, textures: count, gpuBytes };
}
