import { Document } from '@gltf-transform/core';
import { MeshoptSimplifier } from 'meshoptimizer';
import { beforeAll, describe, expect, it } from 'vitest';
import type { BuildRecord, OutputFile } from './budgets.ts';
import { checkBudgets, estimateGpuBytes, formatReport } from './budgets.ts';
import { buildLods, trisUnder } from './build-model.ts';
import { outputPaths, renderCredits, renderRegistry, versionedUrl } from './outputs.ts';
import { AUDIO_PRESETS } from './presets.ts';
import { assetEntrySchema, parseManifest } from './schema.ts';
import {
  encodeAudioArgs,
  ktxArgs,
  ktxInfo,
  loudnessArgs,
  parseLoudness,
  shortSoundGainDb,
  trimAudioArgs,
  ungated,
} from './tools.ts';

const MB = 1024 * 1024;
const SHA = '0123456789abcdef'.repeat(4);
const file = (path: string, bytes: number, sha256 = SHA): OutputFile => ({ path, bytes, sha256 });
const model = (
  lodTris: number[],
  category: 'trees' | 'props' | 'creatures',
  bones = 0,
): BuildRecord => ({
  id: `mdl/${category}-01`,
  type: 'model',
  group: 'world-core',
  category,
  files: [file(`assets/models/${category}/x.glb`, 1000)],
  gpuBytes: 0,
  url: `assets/models/${category}/x.glb`,
  lodTris,
  bones,
});

describe('ktx arguments', () => {
  const base = { input: 'in.png', output: 'out.ktx2', mipmaps: true } as const;

  it('encodes albedo as sRGB ETC1S with mipmaps', () => {
    expect(
      ktxArgs({ ...base, encoding: 'etc1s', format: 'R8G8B8_SRGB', transfer: 'srgb' }),
    ).toEqual([
      'create',
      '--format',
      'R8G8B8_SRGB',
      '--assign-tf',
      'srgb',
      '--encode',
      'basis-lz',
      '--clevel',
      '2',
      '--qlevel',
      '128',
      '--generate-mipmap',
      'in.png',
      'out.ktx2',
    ]);
  });

  it('keeps normals linear, normalized, UASTC + zstd without RDO', () => {
    const args = ktxArgs({
      ...base,
      encoding: 'uastc',
      format: 'R8G8B8_UNORM',
      transfer: 'linear',
      normal: true,
    });
    expect(args).toContain('--normalize');
    expect(args).toContain('--zstd');
    expect(args).not.toContain('--uastc-rdo');
    expect(args.slice(3, 5)).toEqual(['--assign-tf', 'linear']);
  });

  it('gives UASTC colour a mild RDO pass', () => {
    const args = ktxArgs({ ...base, encoding: 'uastc', format: 'R8G8B8_SRGB', transfer: 'srgb' });
    expect(args.join(' ')).toContain('--uastc-rdo --uastc-rdo-l 1 --zstd 18');
  });

  it('stores HDR uncompressed with zstd, optionally rescaled, without mips', () => {
    const args = ktxArgs({
      input: 'hdri.exr',
      output: 'h.ktx2',
      encoding: 'none',
      format: 'R16G16B16A16_SFLOAT',
      transfer: 'linear',
      mipmaps: false,
      scale: 0.5,
    });
    expect(args.join(' ')).toBe(
      'create --format R16G16B16A16_SFLOAT --assign-tf linear --zstd 19 --scale 0.5 hdri.exr h.ktx2',
    );
  });

  it('reads the KTX2 header size and level count', () => {
    const header = new Uint8Array(80);
    const view = new DataView(header.buffer);
    view.setUint32(20, 1024, true);
    view.setUint32(24, 512, true);
    view.setUint32(40, 11, true);
    expect(ktxInfo(header)).toEqual({ width: 1024, height: 512, levels: 11 });
    expect(() => ktxInfo(new Uint8Array(10))).toThrow(/not a KTX2/);
  });
});

describe('audio arguments', () => {
  it('cuts a trim to WAV with input seeking, and the schema wants an ordered trim', () => {
    const args = trimAudioArgs('s.ogg', 's.wav', 1.82, 2.75).join(' ');
    expect(args).toContain('-ss 1.820 -to 2.750 -i s.ogg');
    expect(args).toContain('-c:a pcm_s16le');
    const entry = {
      id: 'sfx/scream-01',
      type: 'audio',
      title: 'scream',
      source: 'url',
      url: 'https://example.com/s.ogg',
      sourceUrl: 'https://example.com/s',
      license: 'CC0',
      author: 'x',
      attribution: 'x',
      preset: 'sfx',
      group: 'world-core',
    };
    expect(assetEntrySchema.safeParse({ ...entry, trim: { fromS: 1, toS: 2 } }).success).toBe(true);
    expect(assetEntrySchema.safeParse({ ...entry, trim: { fromS: 2, toS: 1 } }).success).toBe(
      false,
    );
  });

  const stderr = `[Parsed_loudnorm_0 @ 0x1]
{
	"input_i" : "-27.43",
	"input_tp" : "-9.12",
	"input_lra" : "1.20",
	"input_thresh" : "-37.66",
	"output_i" : "-18.02",
	"target_offset" : "0.02"
}`;

  it('measures first, then normalizes linearly with the measured values', () => {
    expect(loudnessArgs('a.wav', AUDIO_PRESETS.sfx).join(' ')).toContain(
      'loudnorm=I=-18:TP=-1.5:LRA=11:print_format=json',
    );
    const m = parseLoudness(stderr);
    expect(m.input_i).toBe('-27.43');
    const args = encodeAudioArgs('a.wav', 'a.webm', AUDIO_PRESETS.sfx, 'opus-webm', m).join(' ');
    expect(args).toContain('measured_I=-27.43:measured_TP=-9.12:measured_LRA=1.20');
    expect(args).toContain('offset=0.02:linear=true');
    expect(args).toContain('-ar 48000 -ac 1 -c:a libopus -b:a 96k -f webm');
    expect(args).toContain('-map_metadata -1 -fflags +bitexact -flags:a +bitexact');
  });

  it('switches to AAC in .m4a and keeps ambience stereo', () => {
    const m = parseLoudness(stderr);
    const args = encodeAudioArgs('a.wav', 'a.m4a', AUDIO_PRESETS.ambience, 'aac-m4a', m).join(' ');
    expect(args).toContain('loudnorm=I=-23');
    expect(args).toContain('-ac 2 -c:a aac -b:a 128k -movflags +faststart -f mp4');
  });

  it('measures a sound too short to gate looped, then gains it under the peak limit', () => {
    const short = parseLoudness(stderr.replace('"-27.43"', '"-inf"'));
    expect(ungated(short)).toBe(true);
    expect(ungated(parseLoudness(stderr))).toBe(false);
    expect(loudnessArgs('step.wav', AUDIO_PRESETS.sfx, 15).join(' ')).toContain(
      '-stream_loop 15 -i step.wav',
    );
    // Looped: −27.43 LUFS, true peak −9.12: +9.43 dB reaches −18, +7.62 dB the −1.5 peak limit.
    const looped = parseLoudness(stderr);
    expect(shortSoundGainDb(looped, AUDIO_PRESETS.sfx)).toBeCloseTo(7.62);
    const args = encodeAudioArgs('step.wav', 's.webm', AUDIO_PRESETS.sfx, 'opus-webm', {
      gainDb: 7.62,
    }).join(' ');
    expect(args).toContain('-af volume=7.62dB -ar 48000');
    expect(args).not.toContain('loudnorm');
    expect(() => shortSoundGainDb(short, AUDIO_PRESETS.sfx)).toThrow(/silent/);
  });

  it('fails clearly without a measurement', () => {
    expect(() => parseLoudness('no json here')).toThrow(/no measurement/);
    expect(() => parseLoudness('{"input_i": "-1"}')).toThrow(/lacks input_tp/);
  });
});

describe('budgets', () => {
  it('checks triangles per LOD level by category', () => {
    expect(checkBudgets([model([2999], 'props')]).errors).toEqual([]);
    expect(checkBudgets([model([3001], 'props')]).errors).toEqual([
      'mdl/props-01: LOD0 has 3001 tris (props budget 3000)',
    ]);
    // Trees: 8k at LOD0, 2k from LOD1 on.
    expect(checkBudgets([model([8000, 2000, 2001], 'trees')]).errors).toEqual([
      'mdl/trees-01: LOD2 has 2001 tris (trees budget 2000)',
    ]);
  });

  it('caps creature bones', () => {
    expect(checkBudgets([model([1000], 'creatures', 61)]).errors).toEqual([
      'mdl/creatures-01: 61 bones (creature budget 60)',
    ]);
  });

  it('fails a file over 50 MB and an initial download over 60 MB', () => {
    const big: BuildRecord = {
      id: 'tex/big-01',
      type: 'texture',
      group: 'world-core',
      files: [file('assets/textures/big-01/albedo.ktx2', 51 * MB), file('b', 10 * MB)],
      gpuBytes: 0,
      maps: {},
      widthPx: 1,
      heightPx: 1,
    };
    const { errors } = checkBudgets([big]);
    expect(errors[0]).toMatch(/albedo\.ktx2: 51\.0 MB/);
    expect(errors[1]).toMatch(/initial download 61\.0 MB/);
    // A dev-only group doesn't count towards the initial download.
    expect(checkBudgets([{ ...big, group: 'dev' }]).errors).toHaveLength(1);
  });

  it('warns past Low-tier texture memory and fails past High', () => {
    const tex = (gpuBytes: number): BuildRecord => ({
      id: 'tex/a-01',
      type: 'texture',
      group: 'boot',
      files: [],
      gpuBytes,
      maps: {},
      widthPx: 1,
      heightPx: 1,
    });
    expect(checkBudgets([tex(300 * MB)]).warnings).toHaveLength(1);
    expect(checkBudgets([tex(800 * MB)]).errors).toHaveLength(1);
  });

  it('estimates GPU memory with a third extra for mips', () => {
    expect(estimateGpuBytes(1024, 1024)).toBe(1398101);
    expect(estimateGpuBytes(1024, 512, 8, false)).toBe(4 * MB);
  });

  it('prints one row per asset and the totals', () => {
    const report = formatReport(
      [model([1473], 'props')],
      [file('basis/basis_transcoder.wasm', MB)],
    );
    expect(report).toContain('mdl/props-01');
    expect(report).toContain('1473 tris');
    expect(report).toMatch(/total 1\.0 MB · world-core 0\.0 MB/);
  });
});

describe('generated outputs', () => {
  const manifest = parseManifest({
    version: 1,
    assets: [
      {
        id: 'tex/b-01',
        type: 'texture',
        title: 'B',
        source: 'polyhaven',
        sourceId: 'b',
        license: 'CC0',
        author: 'A',
        attribution: 'B by A',
        preset: 'pbr-1k',
        group: 'world-core',
      },
      {
        id: 'tex/a-01',
        type: 'texture',
        title: 'Noise',
        source: 'procedural',
        license: 'Own',
        author: 'Dead Signal',
        attribution: 'Dead Signal',
        preset: 'pbr-1k',
        group: 'world-core',
      },
    ],
  });

  it('lays outputs out per ASSETS §6', () => {
    const [tex] = manifest.assets;
    expect(tex && outputPaths(tex, 'webm')).toEqual([
      'assets/textures/b-01/albedo.ktx2',
      'assets/textures/b-01/normal.ktx2',
      'assets/textures/b-01/orm.ktx2',
    ]);
    const sfx = assetEntrySchema.parse({
      ...tex,
      id: 'sfx/door-01',
      type: 'audio',
      preset: 'sfx',
      source: 'url',
      url: 'https://x.org/a.ogg',
      sourceUrl: 'https://x.org',
    });
    expect(outputPaths(sfx, 'webm')).toEqual(['assets/audio/sfx/door-01.webm']);
  });

  it('renders a sorted, typed registry without build bookkeeping', () => {
    const records = [model([10], 'props'), { ...model([5], 'trees'), id: 'mdl/a-01' }];
    const ts = renderRegistry(records);
    expect(ts.indexOf('"mdl/a-01"')).toBeLessThan(ts.indexOf('"mdl/props-01"'));
    expect(ts).toContain('"lodTris": [\n');
    expect(ts).not.toContain('sha256');
    expect(ts).toContain('export type AssetId = keyof typeof ASSETS;');
  });

  it('versions every URL with its file’s content hash (P19.1b)', () => {
    const records: BuildRecord[] = [
      model([10], 'props'),
      {
        id: 'tex/a-01',
        type: 'texture',
        group: 'world-core',
        files: [
          file('assets/textures/a-01/albedo.ktx2', 10, 'aa'.repeat(32)),
          file('assets/textures/a-01/orm.ktx2', 10, 'bb'.repeat(32)),
        ],
        gpuBytes: 0,
        maps: { albedo: 'assets/textures/a-01/albedo.ktx2', orm: 'assets/textures/a-01/orm.ktx2' },
        widthPx: 4,
        heightPx: 4,
      },
      {
        id: 'font/a-01',
        type: 'font',
        group: 'boot',
        files: [file('assets/fonts/a-01/latin.woff2', 10, 'cc'.repeat(32))],
        gpuBytes: 0,
        family: 'A',
        weight: 400,
        faces: [{ url: 'assets/fonts/a-01/latin.woff2', unicodeRange: 'U+0000-00FF' }],
      },
    ];
    const ts = renderRegistry(records);
    expect(ts).toContain('"url": "assets/models/props/x.glb?v=0123456789ab"');
    expect(ts).toContain('"albedo": "assets/textures/a-01/albedo.ktx2?v=aaaaaaaaaaaa"');
    expect(ts).toContain('"orm": "assets/textures/a-01/orm.ktx2?v=bbbbbbbbbbbb"');
    expect(ts).toContain('"url": "assets/fonts/a-01/latin.woff2?v=cccccccccccc"');
  });

  it('refuses a URL that isn’t one of the record’s files', () => {
    expect(() => versionedUrl('assets/x.glb', [file('assets/y.glb', 1)])).toThrow(
      /not among the record's output files/,
    );
  });

  it('credits every entry except procedural ones', () => {
    const credits = JSON.parse(renderCredits(manifest)) as {
      assets: { id: string; url: string }[];
    };
    expect(credits.assets.map((a) => [a.id, a.url])).toEqual([
      ['tex/b-01', 'https://polyhaven.com/a/b'],
    ]);
  });
});

describe('LOD chain', () => {
  beforeAll(async () => {
    await MeshoptSimplifier.ready;
  });

  /** A flat n×n quad grid: 2·n² triangles, easy to simplify. */
  function gridDocument(n: number): Document {
    const doc = new Document();
    const buffer = doc.createBuffer();
    const positions: number[] = [];
    const indices: number[] = [];
    for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) positions.push(x / n, 0, y / n);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const i = y * (n + 1) + x;
        indices.push(i, i + n + 1, i + 1, i + 1, i + n + 1, i + n + 2);
      }
    }
    const material = doc.createMaterial('m');
    const prim = doc
      .createPrimitive()
      .setMaterial(material)
      .setAttribute(
        'POSITION',
        doc
          .createAccessor()
          .setType('VEC3')
          .setArray(new Float32Array(positions))
          .setBuffer(buffer),
      )
      .setIndices(doc.createAccessor().setArray(new Uint32Array(indices)).setBuffer(buffer));
    const node = doc.createNode('grid').setMesh(doc.createMesh('grid').addPrimitive(prim));
    doc.createScene('s').addChild(node);
    return doc;
  }

  it('adds simplified sibling levels and leaves LOD0 intact', () => {
    const doc = gridDocument(20);
    const source = doc.getRoot().listMeshes()[0]?.listPrimitives()[0];
    const tris = buildLods(doc, [1, 0.5, 0.25], 0.05);
    const scene = doc.getRoot().listScenes()[0];
    expect(scene?.listChildren().map((c) => c.getName())).toEqual(['LOD0', 'LOD1', 'LOD2']);
    expect(tris[0]).toBe(800);
    expect(tris[1]).toBeLessThanOrEqual(400);
    expect(tris[2]).toBeLessThanOrEqual(200);
    // The original primitive keeps its full index buffer; every level shares the one material.
    expect(source?.getIndices()?.getCount()).toBe(2400);
    expect(doc.getRoot().listMaterials()).toHaveLength(1);
    expect(trisUnder(scene?.listChildren().slice(0, 1) ?? [])).toBe(800);
  });

  it('is a no-op wrapper without a chain', () => {
    const doc = gridDocument(4);
    expect(buildLods(doc, [1], 0)).toEqual([32]);
    expect(
      doc
        .getRoot()
        .listScenes()[0]
        ?.listChildren()
        .map((c) => c.getName()),
    ).toEqual(['grid']);
  });
});
