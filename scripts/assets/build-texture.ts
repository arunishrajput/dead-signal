/**
 * Texture sets → `public/assets/textures/<name>/{albedo,normal,orm}.ktx2` (ASSETS §4, §6).
 * Inputs use the fetcher's neutral names: `albedo`, `normal`, and `arm` (packed AO/rough/metal)
 * or separate `ao`/`rough`/`metal`, which are packed here in glTF ORM order (R AO, G rough, B metal).
 */
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { TEXTURE_PRESETS } from './presets.ts';
import type { AssetEntry, TextureMap } from './schema.ts';
import { ktxCreate } from './tools.ts';

type TextureEntry = Extract<AssetEntry, { type: 'texture' }>;

const INPUT_EXTENSIONS = ['png', 'jpg', 'jpeg'] as const;

/** `<dir>/<name>.png|jpg|jpeg`, if present. */
export function findInput(dir: string, name: string): string | undefined {
  for (const ext of INPUT_EXTENSIONS) {
    const path = join(dir, `${name}.${ext}`);
    if (existsSync(path)) return path;
  }
  return undefined;
}

export type TextureOutput = {
  readonly map: TextureMap;
  /** Absolute path of the written KTX2 file. */
  readonly path: string;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly alpha: boolean;
};

type Resized = {
  readonly png: string;
  readonly width: number;
  readonly height: number;
  /** Colour with real transparency keeps its alpha channel (cutouts); everything else is RGB. */
  readonly alpha: boolean;
};

/** Downscales (never upscales) to fit `sizePx` and writes a lossless PNG for the encoder. */
async function resized(
  input: string,
  sizePx: number,
  out: string,
  kind: 'color' | 'data',
): Promise<Resized> {
  const alpha = kind === 'color' && !(await sharp(input).stats()).isOpaque;
  let img = sharp(input).resize({
    width: sizePx,
    height: sizePx,
    fit: 'inside',
    withoutEnlargement: true,
    kernel: 'lanczos3',
  });
  // Colour is filtered in linear light (sharp's default 2.2 gamma); data maps as stored.
  if (kind === 'color') img = img.gamma();
  if (!alpha) img = img.removeAlpha();
  const info = await img.toColourspace('srgb').png().toFile(out);
  return { png: out, width: info.width, height: info.height, alpha };
}

/** Packs separate AO/rough/metal into one RGB PNG; AO defaults to 1 and metal to 0. */
async function packOrm(dir: string, sizePx: number, out: string): Promise<Resized> {
  const rough = findInput(dir, 'rough');
  if (rough === undefined) throw new Error(`${dir}: needs arm.* or rough.*`);
  const meta = await sharp(rough).metadata();
  const scale = Math.min(1, sizePx / Math.max(meta.width ?? sizePx, meta.height ?? sizePx));
  const width = Math.round((meta.width ?? sizePx) * scale);
  const height = Math.round((meta.height ?? sizePx) * scale);
  const channel = async (path: string | undefined, fill: number): Promise<Buffer> => {
    if (path === undefined) return Buffer.alloc(width * height, fill);
    return sharp(path)
      .resize({ width, height, fit: 'fill', kernel: 'lanczos3' })
      .extractChannel(0)
      .raw()
      .toBuffer();
  };
  const [ao, r, m] = await Promise.all([
    channel(findInput(dir, 'ao'), 255),
    channel(rough, 0),
    channel(findInput(dir, 'metal'), 0),
  ]);
  const rgb = Buffer.alloc(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    rgb[i * 3] = ao[i] ?? 255;
    rgb[i * 3 + 1] = r[i] ?? 0;
    rgb[i * 3 + 2] = m[i] ?? 0;
  }
  await sharp(rgb, { raw: { width, height, channels: 3 } })
    .png()
    .toFile(out);
  return { png: out, width, height, alpha: false };
}

/**
 * Builds every map the entry asks for from `srcDir` into `outDir`, using `tmpDir` for the
 * intermediate PNGs.
 */
export async function buildTexture(
  e: TextureEntry,
  srcDir: string,
  outDir: string,
  tmpDir: string,
): Promise<TextureOutput[]> {
  const preset = TEXTURE_PRESETS[e.preset];
  mkdirSync(outDir, { recursive: true });
  const outputs: TextureOutput[] = [];
  const need = (name: string): string => {
    const path = findInput(srcDir, name);
    if (path === undefined) throw new Error(`${e.id}: missing ${name}.png/jpg in ${srcDir}`);
    return path;
  };

  for (const map of e.maps) {
    let src: Resized;
    if (map === 'albedo') {
      src = await resized(need('albedo'), preset.sizePx, join(tmpDir, 'albedo.png'), 'color');
    } else if (map === 'normal') {
      src = await resized(need('normal'), preset.normalSizePx, join(tmpDir, 'normal.png'), 'data');
    } else {
      const arm = findInput(srcDir, 'arm');
      src =
        arm === undefined
          ? await packOrm(srcDir, preset.sizePx, join(tmpDir, 'orm.png'))
          : await resized(arm, preset.sizePx, join(tmpDir, 'orm.png'), 'data');
    }
    const path = join(outDir, `${map}.ktx2`);
    ktxCreate({
      input: src.png,
      output: path,
      encoding: preset[map],
      format: map !== 'albedo' ? 'R8G8B8_UNORM' : src.alpha ? 'R8G8B8A8_SRGB' : 'R8G8B8_SRGB',
      transfer: map === 'albedo' ? 'srgb' : 'linear',
      mipmaps: true,
      normal: map === 'normal',
    });
    outputs.push({ map, path, widthPx: src.width, heightPx: src.height, alpha: src.alpha });
  }
  return outputs;
}
