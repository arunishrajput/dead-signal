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
      if (e.flatten) {
        await flattenAlbedo(
          src.png,
          src.width,
          src.height,
          e.flatten.sigma,
          join(tmpDir, 'flat.png'),
        );
        src = { ...src, png: join(tmpDir, 'flat.png') };
      }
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

/** Side of the small copy the low frequencies are estimated on (sigma is relative, so this is
 * plenty for sigma ≥ ~0.03 and keeps the blur cheap). */
const FLATTEN_GRID = 64;

const srgbToLinear = (v: number): number => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const linearToSrgb = (c: number): number => {
  const v = c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.round(Math.min(1, Math.max(0, v)) * 255);
};

/**
 * Frequency separation for tiling terrain albedos, in linear light: the image's low frequencies
 * (a Gaussian of `sigma` × the width, wrapping around the edges so the result still tiles) are
 * divided out and replaced by the mean colour. Estimated on a `FLATTEN_GRID`² copy and upsampled
 * bilinearly (wrapping). Deterministic plain JS, so builds stay byte-identical.
 */
export async function flattenAlbedo(
  input: string,
  width: number,
  height: number,
  sigma: number,
  out: string,
): Promise<void> {
  const raw = await sharp(input).removeAlpha().raw().toBuffer();
  const lut = Float64Array.from({ length: 256 }, (_, v) => srgbToLinear(v));
  const n = FLATTEN_GRID;
  // Box-downsample to n × n (linear light) and take the mean.
  const small = new Float64Array(n * n * 3);
  const counts = new Float64Array(n * n);
  const mean = [0, 0, 0];
  for (let y = 0; y < height; y++) {
    const sy = Math.min(n - 1, Math.floor((y * n) / height));
    for (let x = 0; x < width; x++) {
      const sx = Math.min(n - 1, Math.floor((x * n) / width));
      const cell = sy * n + sx;
      counts[cell] = (counts[cell] ?? 0) + 1;
      for (let c = 0; c < 3; c++) {
        const v = lut[raw[(y * width + x) * 3 + c] ?? 0] ?? 0;
        small[cell * 3 + c] = (small[cell * 3 + c] ?? 0) + v;
        mean[c] = (mean[c] ?? 0) + v;
      }
    }
  }
  for (let cell = 0; cell < n * n; cell++) {
    for (let c = 0; c < 3; c++)
      small[cell * 3 + c] = (small[cell * 3 + c] ?? 0) / (counts[cell] ?? 1);
  }
  for (let c = 0; c < 3; c++) mean[c] = (mean[c] ?? 0) / (width * height);

  // Separable Gaussian with wrap-around.
  const s = sigma * n;
  const reach = Math.ceil(3 * s);
  const kernel = Array.from({ length: 2 * reach + 1 }, (_, i) =>
    Math.exp(-((i - reach) ** 2) / (2 * s * s)),
  );
  const norm = kernel.reduce((a, b) => a + b, 0);
  const pass = (src: Float64Array, horizontal: boolean): Float64Array => {
    const dst = new Float64Array(src.length);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        for (let c = 0; c < 3; c++) {
          let sum = 0;
          for (let k = -reach; k <= reach; k++) {
            const xx = horizontal ? (((x + k) % n) + n) % n : x;
            const yy = horizontal ? y : (((y + k) % n) + n) % n;
            sum += (kernel[k + reach] ?? 0) * (src[(yy * n + xx) * 3 + c] ?? 0);
          }
          dst[(y * n + x) * 3 + c] = sum / norm;
        }
      }
    }
    return dst;
  };
  const low = pass(pass(small, true), false);

  // Divide the (wrapped, bilinear) low-pass out and put the mean back.
  const rgb = Buffer.alloc(width * height * 3);
  const at = (x: number, y: number, c: number): number =>
    low[((((y % n) + n) % n) * n + (((x % n) + n) % n)) * 3 + c] ?? 0;
  for (let y = 0; y < height; y++) {
    const fy = ((y + 0.5) * n) / height - 0.5;
    const y0 = Math.floor(fy);
    const ty = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = ((x + 0.5) * n) / width - 0.5;
      const x0 = Math.floor(fx);
      const tx = fx - x0;
      for (let c = 0; c < 3; c++) {
        const l =
          (at(x0, y0, c) * (1 - tx) + at(x0 + 1, y0, c) * tx) * (1 - ty) +
          (at(x0, y0 + 1, c) * (1 - tx) + at(x0 + 1, y0 + 1, c) * tx) * ty;
        const i = (y * width + x) * 3 + c;
        const v = lut[raw[i] ?? 0] ?? 0;
        rgb[i] = linearToSrgb((v * (mean[c] ?? 0)) / Math.max(l, 1e-4));
      }
    }
  }
  await sharp(rgb, { raw: { width, height, channels: 3 } })
    .png()
    .toFile(out);
}
