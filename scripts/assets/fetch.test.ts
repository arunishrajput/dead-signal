import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BlenderRunner, FetchContext, Lock } from './fetch.ts';
import { fetchEntry, parseArgs, requestKey, selectEntries } from './fetch.ts';
import type { Http } from './http.ts';
import { createHttp, memoizeBytes } from './http.ts';
import {
  ambientcgMember,
  fontRanges,
  planAmbientcg,
  planDirect,
  planFontsource,
  planPolyhaven,
  resolutionKey,
  safeRelative,
} from './providers.ts';
import type { AssetEntry } from './schema.ts';
import { assetEntrySchema } from './schema.ts';

const md5 = (s: string): string => createHash('md5').update(s).digest('hex');

const parsed = assetEntrySchema.parse({
  id: 'tex/forest-floor-01',
  type: 'texture',
  title: 'Forest Leaves 02',
  source: 'polyhaven',
  sourceId: 'forest_leaves_02',
  license: 'CC0',
  author: 'Rob Tuytel',
  attribution: 'Forest Leaves 02 by Rob Tuytel, Poly Haven (CC0)',
  preset: 'pbr-1k',
  group: 'world-core',
});
if (parsed.type !== 'texture') throw new Error('fixture must be a texture');
const texture = parsed;

const DL = 'https://dl.polyhaven.org/file/ph-assets/Textures';
const phFile = (url: string, body: string) => ({ url, md5: md5(body), size: body.length });
/** The shape of api.polyhaven.com/files/<id>, trimmed to what the planner reads. */
function phTextureFiles(withArm = true): Record<string, unknown> {
  const map = (name: string) => ({
    '1k': {
      png: phFile(`${DL}/png/1k/x/x_${name}_1k.png`, `${name}-png`),
      jpg: phFile(`${DL}/jpg/1k/x/x_${name}_1k.jpg`, `${name}-jpg`),
    },
    '2k': { png: phFile(`${DL}/png/2k/x/x_${name}_2k.png`, `${name}-2k`) },
  });
  const files: Record<string, unknown> = {
    Diffuse: map('diff'),
    nor_gl: map('nor_gl'),
    nor_dx: map('nor_dx'),
    Rough: map('rough'),
    AO: map('ao'),
  };
  if (withArm) files.arm = map('arm');
  return files;
}

/** A fake Http serving bodies by URL and counting requests. */
function fakeHttp(json: Record<string, unknown>, bytes: Record<string, Uint8Array | string>) {
  const calls: string[] = [];
  const http: Http = {
    getJson: async (url) => {
      calls.push(url);
      if (!(url in json)) throw new Error(`404 ${url}`);
      return json[url];
    },
    getBytes: async (url) => {
      calls.push(url);
      const body = bytes[url];
      if (body === undefined) throw new Error(`404 ${url}`);
      return typeof body === 'string' ? strToU8(body) : body;
    },
  };
  return { http, calls };
}

describe('provider planners', () => {
  it('picks the smallest resolution that covers the preset', () => {
    expect(resolutionKey(1024, ['4k', '1k', '2k'])).toBe('1k');
    expect(resolutionKey(1500, ['1k', '2k'])).toBe('2k');
    expect(resolutionKey(4096, ['1k', '2k'])).toBe('2k');
    expect(resolutionKey(512, ['1k'])).toBe('1k');
  });

  it('maps Poly Haven textures to neutral names, PNG first, packed ARM when present', () => {
    expect(planPolyhaven(texture, phTextureFiles()).map((p) => [p.path, p.url])).toEqual([
      ['albedo.png', `${DL}/png/1k/x/x_diff_1k.png`],
      ['normal.png', `${DL}/png/1k/x/x_nor_gl_1k.png`],
      ['arm.png', `${DL}/png/1k/x/x_arm_1k.png`],
    ]);
  });

  it('falls back to separate roughness and AO maps without ARM', () => {
    // Listings mix maps with flat entries (an HDRI's `tonemapped` preview); they're ignored.
    const files = {
      ...phTextureFiles(false),
      tonemapped: { url: `${DL}/x.jpg`, md5: 'x', size: 1 },
    };
    expect(planPolyhaven(texture, files).map((p) => p.path)).toEqual([
      'albedo.png',
      'normal.png',
      'rough.png',
      'ao.png',
    ]);
  });

  it('fetches only the maps the entry asks for', () => {
    const albedoOnly = { ...texture, maps: ['albedo' as const] };
    expect(planPolyhaven(albedoOnly, phTextureFiles()).map((p) => p.path)).toEqual(['albedo.png']);
  });

  it('downloads a Poly Haven glTF with every included file at its relative path', () => {
    const model = assetEntrySchema.parse({
      ...texture,
      id: 'mdl/barrel-01',
      type: 'model',
      preset: 'prop',
      category: 'props',
      sourceId: 'barrel_03',
    });
    const base = 'https://dl.polyhaven.org/file/ph-assets/Models';
    const files = {
      gltf: {
        '1k': {
          gltf: {
            ...phFile(`${base}/gltf/1k/barrel_03/barrel_03_1k.gltf`, 'gltf'),
            include: {
              'textures/barrel_03_diff_1k.jpg': phFile(`${base}/jpg/1k/barrel_03/d.jpg`, 'd'),
              'barrel_03.bin': phFile(`${base}/gltf/barrel_03.bin`, 'bin'),
            },
          },
        },
      },
    };
    expect(planPolyhaven(model, files).map((p) => p.path)).toEqual([
      'barrel_03_1k.gltf',
      'barrel_03.bin',
      'textures/barrel_03_diff_1k.jpg',
    ]);
    const hostile = structuredClone(files);
    hostile.gltf['1k'].gltf.include = { '../../evil.bin': phFile(`${base}/x`, 'x') } as never;
    expect(() => planPolyhaven(model, hostile)).toThrow(/unsafe path/);
  });

  it('chooses the ambientCG zip and keeps only the wanted maps', () => {
    const json = {
      foundAssets: [
        {
          assetId: 'Gravel022',
          downloadFolders: {
            default: {
              downloadFiletypeCategories: {
                zip: {
                  downloads: ['1K-JPG', '1K-PNG', '2K-JPG'].map((attribute) => ({
                    attribute,
                    downloadLink: `https://ambientcg.com/get?file=Gravel022_${attribute}.zip`,
                    fileName: `Gravel022_${attribute}.zip`,
                  })),
                },
              },
            },
          },
        },
      ],
    };
    const e = { ...texture, source: 'ambientcg' as const, sourceId: 'Gravel022' };
    const [plan] = planAmbientcg(e, json);
    expect(plan?.url).toBe('https://ambientcg.com/get?file=Gravel022_1K-PNG.zip');
    expect(ambientcgMember('Gravel022_1K-PNG_Color.png', e.maps)).toBe('albedo.png');
    expect(ambientcgMember('Gravel022_1K-PNG_NormalGL.png', e.maps)).toBe('normal.png');
    expect(ambientcgMember('Gravel022_1K-PNG_NormalDX.png', e.maps)).toBeUndefined();
    expect(ambientcgMember('Gravel022_1K-PNG_Roughness.png', e.maps)).toBe('rough.png');
    expect(ambientcgMember('Gravel022_1K-PNG_Displacement.png', e.maps)).toBeUndefined();
    expect(ambientcgMember('Gravel022_1K-PNG_Roughness.png', ['albedo'])).toBeUndefined();
  });

  it('keeps direct files by name and zips by member list', () => {
    const kenney = assetEntrySchema.parse({
      ...texture,
      id: 'sfx/footstep-gravel-01',
      type: 'audio',
      preset: 'sfx',
      source: 'kenney',
      sourceId: undefined,
      url: 'https://kenney.nl/media/pages/assets/impact-sounds/x/kenney_impact-sounds.zip',
      files: ['Audio/footstep_gravel_000.ogg'],
      sourceUrl: 'https://kenney.nl/assets/impact-sounds',
    });
    const [zip] = planDirect(kenney);
    expect(zip?.unzip?.pick('Audio/footstep_gravel_000.ogg')).toBe('Audio/footstep_gravel_000.ogg');
    expect(zip?.unzip?.pick('License.txt')).toBeUndefined();
    const file = { ...kenney, url: 'https://example.org/sounds/creak%201.ogg' };
    expect(planDirect(file)).toEqual([{ path: 'creak 1.ogg', url: file.url }]);
  });

  it('keeps several urls by file name, under in/ when a script composes them', () => {
    const base = assetEntrySchema.parse({
      ...texture,
      id: 'mdl/chudail-01',
      type: 'model',
      preset: 'prop',
      category: 'creatures',
      source: 'quaternius',
      sourceId: undefined,
      urls: ['https://example.org/c/Body.gltf', 'https://example.org/c/T_Skin%20A.png'],
      sourceUrl: 'https://quaternius.com/',
    });
    expect(planDirect(base)).toEqual([
      { path: 'Body.gltf', url: 'https://example.org/c/Body.gltf' },
      { path: 'T_Skin A.png', url: 'https://example.org/c/T_Skin%20A.png' },
    ]);
    const composed = { ...base, script: 'scripts/blender/chudail.py' };
    expect(planDirect(composed).map((p) => p.path)).toEqual(['in/Body.gltf', 'in/T_Skin A.png']);
    const twice = { ...base, urls: ['https://example.org/a/x.bin', 'https://example.org/b/x.bin'] };
    expect(() => planDirect(twice)).toThrow(/two urls save as x\.bin/);
    const zip = { ...base, urls: ['https://example.org/a.zip'] };
    expect(() => planDirect(zip)).toThrow(/not zips/);
  });

  it('rejects paths that escape the asset folder', () => {
    expect(safeRelative('a/./b//c.png')).toBe('a/b/c.png');
    for (const bad of ['../x', '/etc/passwd', 'a/../../x', 'C:\\x', '']) {
      expect(() => safeRelative(bad)).toThrow(/unsafe path/);
    }
  });
});

describe('Fontsource', () => {
  const font = assetEntrySchema.parse({
    id: 'font/kalam-bold-01',
    type: 'font',
    title: 'Kalam Bold',
    source: 'fontsource',
    sourceId: 'kalam',
    sourceUrl: 'https://fonts.google.com/specimen/Kalam',
    license: 'OFL-1.1',
    author: 'Indian Type Foundry',
    attribution: 'Kalam by Indian Type Foundry (OFL 1.1)',
    family: 'Kalam',
    version: '5.3.0',
    weight: 700,
    subsets: ['latin', 'devanagari'],
    group: 'world-core',
  });

  it('plans the weight css and a woff2 per subset at the pinned version', () => {
    const root = 'https://cdn.jsdelivr.net/npm/@fontsource/kalam@5.3.0';
    expect(planFontsource(font)).toEqual([
      { path: 'font.css', url: `${root}/700.css` },
      { path: 'latin.woff2', url: `${root}/files/kalam-latin-700-normal.woff2` },
      { path: 'devanagari.woff2', url: `${root}/files/kalam-devanagari-700-normal.woff2` },
    ]);
  });

  it('reads each subset\u2019s unicode range from the css', () => {
    const css = [
      '/* kalam-devanagari-700-normal */',
      '@font-face {',
      "  font-family: 'Kalam';",
      "  src: url(./files/kalam-devanagari-700-normal.woff2) format('woff2');",
      '  unicode-range: U+0900-097F,U+200C-200D;',
      '}',
      '',
      '/* kalam-latin-ext-700-normal */',
      '@font-face {',
      '  unicode-range: U+0100-02BA;',
      '}',
      '/* kalam-latin-700-normal */',
      '@font-face {',
      '  unicode-range: U+0000-00FF,U+0131;',
      '}',
    ].join('\n');
    expect(fontRanges(css)).toEqual({
      devanagari: 'U+0900-097F,U+200C-200D',
      'latin-ext': 'U+0100-02BA',
      latin: 'U+0000-00FF,U+0131',
    });
  });
});

describe('fetchEntry', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'ds-fetch-'));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  function polyhavenServer() {
    const files = phTextureFiles();
    const bodies: Record<string, string> = {};
    for (const [name, url] of [
      ['diff-png', `${DL}/png/1k/x/x_diff_1k.png`],
      ['nor_gl-png', `${DL}/png/1k/x/x_nor_gl_1k.png`],
      ['arm-png', `${DL}/png/1k/x/x_arm_1k.png`],
    ] as const) {
      bodies[url] = name;
    }
    return fakeHttp({ 'https://api.polyhaven.com/files/forest_leaves_02': files }, bodies);
  }

  function ctx(http: Http, lock: Lock, extra: Partial<FetchContext> = {}): FetchContext {
    return { http, srcRoot: root, lock, manualSetup: '', ...extra };
  }

  it('downloads once, then a second run is a no-op without any request', async () => {
    const { http, calls } = polyhavenServer();
    const lock: Lock = {};
    const first = await fetchEntry(texture, ctx(http, lock));
    expect(first).toEqual({ status: 'fetched', files: 3, bytes: 25 });
    expect(readFileSync(join(root, 'tex/forest-floor-01/albedo.png'), 'utf8')).toBe('diff-png');
    expect(lock[texture.id]?.files.map((f) => f.path)).toEqual([
      'albedo.png',
      'arm.png',
      'normal.png',
    ]);
    const requests = calls.length;

    expect(await fetchEntry(texture, ctx(http, lock))).toEqual({ status: 'cached' });
    expect(calls.length).toBe(requests);
  });

  it('fetches again when a file is corrupted, the request changes, or --force is given', async () => {
    const { http, calls } = polyhavenServer();
    const lock: Lock = {};
    await fetchEntry(texture, ctx(http, lock));

    writeFileSync(join(root, 'tex/forest-floor-01/normal.png'), 'garbage');
    expect((await fetchEntry(texture, ctx(http, lock))).status).toBe('fetched');
    expect(readFileSync(join(root, 'tex/forest-floor-01/normal.png'), 'utf8')).toBe('nor_gl-png');

    const albedoOnly: AssetEntry = { ...texture, maps: ['albedo'] };
    expect(requestKey(albedoOnly)).not.toBe(requestKey(texture));
    await fetchEntry(albedoOnly, ctx(http, lock));
    expect(existsSync(join(root, 'tex/forest-floor-01/normal.png'))).toBe(false);

    const before = calls.length;
    expect((await fetchEntry(albedoOnly, ctx(http, lock, { force: true }))).status).toBe('fetched');
    expect(calls.length).toBeGreaterThan(before);
  });

  it('rejects a download whose provider checksum does not match', async () => {
    const { http } = fakeHttp(
      { 'https://api.polyhaven.com/files/forest_leaves_02': phTextureFiles() },
      { [`${DL}/png/1k/x/x_diff_1k.png`]: 'tampered' },
    );
    await expect(fetchEntry(texture, ctx(http, {}))).rejects.toThrow(/checksum mismatch/);
  });

  it('extracts only the listed zip members', async () => {
    const url = 'https://example.org/pack.zip';
    const zip = zipSync({
      'Audio/a.ogg': strToU8('a'),
      'Audio/b.ogg': strToU8('b'),
      'License.txt': strToU8('l'),
    });
    const e = assetEntrySchema.parse({
      ...texture,
      id: 'sfx/a-01',
      type: 'audio',
      preset: 'sfx',
      source: 'url',
      sourceId: undefined,
      url,
      files: ['Audio/a.ogg'],
      sourceUrl: 'https://example.org',
    });
    const { http } = fakeHttp({}, { [url]: zip });
    const lock: Lock = {};
    expect(await fetchEntry(e, ctx(http, lock))).toEqual({ status: 'fetched', files: 1, bytes: 1 });
    expect(lock[e.id]?.files).toEqual([
      expect.objectContaining({ path: 'Audio/a.ogg', member: 'Audio/a.ogg', url }),
    ]);
    expect(existsSync(join(root, 'sfx/a-01/License.txt'))).toBe(false);
  });

  it('points at MANUAL_SETUP when a manual download is missing', async () => {
    const e = assetEntrySchema.parse({
      ...texture,
      source: 'manual',
      manual: { section: 'M3.1', files: ['albedo.png'] },
      license: 'CC-BY-4.0',
      sourceUrl: 'https://example.org',
    });
    const doc = '### M3.1: Download the plaster scan\n1. Log in.\n### M3.2: Next\n';
    const { http, calls } = fakeHttp({}, {});
    const r = await fetchEntry(e, ctx(http, {}, { manualSetup: doc }));
    expect(r.status).toBe('missing');
    expect(r.status === 'missing' && r.help).toBe(
      'docs/MANUAL_SETUP.md M3.1:\n### M3.1: Download the plaster scan\n1. Log in.',
    );
    expect(calls).toEqual([]);
  });
});

describe('createHttp', () => {
  it('spaces requests per host and retries 503 with backoff', async () => {
    let t = 0;
    const sleeps: number[] = [];
    const statuses = [503, 200, 200];
    const seen: string[] = [];
    const http = createHttp({
      now: () => t,
      sleep: async (ms) => {
        sleeps.push(ms);
        t += ms;
      },
      fetch: async (input) => {
        seen.push(String(input));
        return new Response('{"ok":true}', { status: statuses.shift() ?? 200 });
      },
      minIntervalMs: 500,
    });
    expect(await http.getJson('https://a.example/x')).toEqual({ ok: true });
    await http.getJson('https://a.example/y');
    expect(seen).toEqual(['https://a.example/x', 'https://a.example/x', 'https://a.example/y']);
    // 1 s backoff after the 503 (longer than the gap, so the retry needs no extra wait), then the
    // 500 ms gap before the next request to the same host.
    expect(sleeps).toEqual([1000, 500]);
  });

  it('fails fast on a 404', async () => {
    const http = createHttp({
      fetch: async () => new Response('', { status: 404 }),
      sleep: async () => {},
    });
    await expect(http.getBytes('https://a.example/missing')).rejects.toThrow(/HTTP 404/);
  });
});

describe('cli helpers', () => {
  it('parses --only and --force', () => {
    expect(parseArgs(['--only', 'a,b', '--force'])).toEqual({ only: ['a', 'b'], force: true });
    expect(parseArgs(['--only=a'])).toEqual({ only: ['a'], force: false });
    expect(() => parseArgs(['--bogus'])).toThrow(/unknown argument/);
  });

  it('rejects unknown --only ids', () => {
    expect(selectEntries([texture], ['tex/forest-floor-01'])).toEqual([texture]);
    expect(() => selectEntries([texture], ['tex/nope-01'])).toThrow(/not in the manifest/);
  });
});

describe('Blender sources', () => {
  let root: string;
  let repo: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'ds-blender-src-'));
    repo = mkdtempSync(join(tmpdir(), 'ds-blender-repo-'));
    mkdirSync(join(repo, 'scripts', 'blender'), { recursive: true });
    writeFileSync(join(repo, 'scripts', 'blender', 'pole.py'), 'v1');
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  });

  const pole = assetEntrySchema.parse({
    id: 'mdl/pole-01',
    type: 'model',
    title: 'Pole',
    source: 'blender',
    script: 'scripts/blender/pole.py',
    args: ['--height', '8'],
    license: 'Own',
    author: 'Dead Signal',
    attribution: 'Dead Signal',
    preset: 'prop',
    category: 'props',
    group: 'world-core',
  });

  function fakeBlender(version: string | null = 'Blender 5.2.3 LTS') {
    const runs: { script: string; args: readonly string[] }[] = [];
    const blender: BlenderRunner = {
      version: () => version,
      run: (script, out, args) => {
        runs.push({ script, args });
        writeFileSync(out, `glb from ${readFileSync(join(repo, script), 'utf8')}`);
      },
    };
    return { blender, runs };
  }

  const ctx = (blender: BlenderRunner | undefined, lock: Lock): FetchContext => ({
    http: fakeHttp({}, {}).http,
    srcRoot: root,
    repoRoot: repo,
    lock,
    manualSetup: '### M0.3: Install Blender\n1. brew install --cask blender\n',
    ...(blender ? { blender } : {}),
  });

  it('generates once, then skips while script, args and Blender are unchanged', async () => {
    const { blender, runs } = fakeBlender();
    const lock: Lock = {};
    expect(await fetchEntry(pole, ctx(blender, lock))).toEqual({
      status: 'fetched',
      files: 1,
      bytes: 11,
    });
    expect(runs).toEqual([{ script: 'scripts/blender/pole.py', args: ['--height', '8'] }]);
    expect(readFileSync(join(root, 'mdl/pole-01/pole-01.glb'), 'utf8')).toBe('glb from v1');
    expect(await fetchEntry(pole, ctx(blender, lock))).toEqual({ status: 'cached' });
    expect(runs).toHaveLength(1);
  });

  it('regenerates when the script or its args change', async () => {
    const { blender, runs } = fakeBlender();
    const lock: Lock = {};
    await fetchEntry(pole, ctx(blender, lock));
    writeFileSync(join(repo, 'scripts', 'blender', 'pole.py'), 'v2');
    await fetchEntry(pole, ctx(blender, lock));
    await fetchEntry({ ...pole, args: ['--height', '9'] }, ctx(blender, lock));
    expect(runs).toHaveLength(3);
  });

  describe('composed downloads (urls + script)', () => {
    const composed = assetEntrySchema.parse({
      id: 'mdl/chudail-01',
      type: 'model',
      title: 'Chudail',
      source: 'quaternius',
      urls: ['https://example.org/c/Body.gltf', 'https://example.org/c/Body.bin'],
      script: 'scripts/blender/pole.py',
      args: ['--thin', '0.9'],
      license: 'CC0',
      author: 'Quaternius',
      attribution: 'Quaternius (CC0)',
      sourceUrl: 'https://quaternius.com/',
      preset: 'prop',
      category: 'creatures',
      group: 'world-core',
    });
    const server = () =>
      fakeHttp(
        {},
        { 'https://example.org/c/Body.gltf': 'gltf', 'https://example.org/c/Body.bin': 'bin' },
      );
    const composeCtx = (blender: BlenderRunner | undefined, http: Http, lock: Lock) => ({
      ...ctx(blender, lock),
      http,
    });

    it('downloads the inputs into in/, composes once, then skips without requests', async () => {
      const { blender, runs } = fakeBlender();
      const { http, calls } = server();
      const lock: Lock = {};
      const first = await fetchEntry(composed, composeCtx(blender, http, lock));
      expect(first).toMatchObject({ status: 'fetched', files: 3 });
      const dir = join(root, 'mdl/chudail-01');
      expect(readFileSync(join(dir, 'in/Body.gltf'), 'utf8')).toBe('gltf');
      expect(readFileSync(join(dir, 'chudail-01.glb'), 'utf8')).toBe('glb from v1');
      expect(runs).toEqual([
        { script: 'scripts/blender/pole.py', args: ['--in', join(dir, 'in'), '--thin', '0.9'] },
      ]);
      expect(lock[composed.id]?.files.map((f) => f.path)).toEqual([
        'chudail-01.glb',
        'in/Body.bin',
        'in/Body.gltf',
      ]);
      const requests = calls.length;
      expect(await fetchEntry(composed, composeCtx(blender, http, lock))).toEqual({
        status: 'cached',
      });
      expect(calls.length).toBe(requests);
      expect(runs).toHaveLength(1);
    });

    it('composes again when the script or the downloads change', async () => {
      const { blender, runs } = fakeBlender();
      const lock: Lock = {};
      await fetchEntry(composed, composeCtx(blender, server().http, lock));
      writeFileSync(join(repo, 'scripts', 'blender', 'pole.py'), 'v2');
      await fetchEntry(composed, composeCtx(blender, server().http, lock));
      const fewer = { ...composed, urls: ['https://example.org/c/Body.gltf'] };
      await fetchEntry(fewer, composeCtx(blender, server().http, lock));
      expect(runs).toHaveLength(3);
      expect(existsSync(join(root, 'mdl/chudail-01/in/Body.bin'))).toBe(false);
    });

    it('keeps a composed source without Blender and points at M0.3 otherwise', async () => {
      const lock: Lock = {};
      const missing = await fetchEntry(composed, composeCtx(undefined, server().http, lock));
      expect(missing.status).toBe('missing');
      await fetchEntry(composed, composeCtx(fakeBlender().blender, server().http, lock));
      expect(await fetchEntry(composed, composeCtx(undefined, server().http, lock))).toEqual({
        status: 'cached',
      });
    });
  });

  it('keeps an existing source without Blender and points at M0.3 otherwise', async () => {
    const lock: Lock = {};
    const missing = await fetchEntry(pole, ctx(fakeBlender(null).blender, lock));
    expect(missing.status).toBe('missing');
    expect(missing.status === 'missing' && missing.help).toMatch(
      /M0\.3:\n### M0\.3: Install Blender/,
    );
    await fetchEntry(pole, ctx(fakeBlender().blender, lock));
    expect(await fetchEntry(pole, ctx(undefined, lock))).toEqual({ status: 'cached' });
  });
});

describe('memoizeBytes', () => {
  it('downloads each URL once per run, and retries a failure', async () => {
    let calls = 0;
    let fail = true;
    const http = memoizeBytes({
      getJson: async () => ({}),
      getBytes: async () => {
        calls += 1;
        if (fail) throw new Error('offline');
        return new Uint8Array([calls]);
      },
    });
    await expect(http.getBytes('https://a/x.zip')).rejects.toThrow('offline');
    fail = false;
    const [a, b] = await Promise.all([
      http.getBytes('https://a/x.zip'),
      http.getBytes('https://a/x.zip'),
    ]);
    expect(a).toBe(b);
    expect(calls).toBe(2);
  });
});
