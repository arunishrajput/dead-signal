import { describe, expect, it } from 'vitest';
import {
  assetEntrySchema,
  assetName,
  creditsUrl,
  manifestSchema,
  parseManifest,
} from './schema.ts';
import { checkManifestRefs, hasSection, loadManifest, repoView } from './validate.ts';

const texture = {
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
};

function messages(entry: unknown): string[] {
  const r = assetEntrySchema.safeParse(entry);
  return r.success ? [] : r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
}

describe('asset entry schema', () => {
  it('accepts a Poly Haven texture and fills in default maps', () => {
    const e = assetEntrySchema.parse(texture);
    expect(e.type === 'texture' && e.maps).toEqual(['albedo', 'normal', 'orm']);
  });

  it('rejects ids that break the <prefix>/<kebab-name>-NN rule', () => {
    expect(messages({ ...texture, id: 'tex/Forest_Floor' })).toEqual([
      'id: id must be <prefix>/<kebab-name>-NN',
    ]);
    expect(messages({ ...texture, id: 'mdl/forest-floor-01' })).toEqual([
      'id: a texture id starts with tex/',
    ]);
  });

  it('rejects a preset that belongs to another type', () => {
    expect(messages({ ...texture, preset: 'prop' })[0]).toMatch(/^preset:/);
  });

  it('rejects a license the source does not allow', () => {
    expect(messages({ ...texture, license: 'CC-BY-4.0' })).toEqual([
      'license: source polyhaven allows CC0',
    ]);
  });

  it('rejects a source that cannot provide the type', () => {
    const audio = { ...texture, id: 'sfx/door-creak-01', type: 'audio', preset: 'sfx' };
    expect(messages(audio)).toEqual(["source: source polyhaven doesn't provide audio assets"]);
  });

  it('requires the fields each source needs to fetch and credit it', () => {
    expect(messages({ ...texture, sourceId: undefined })).toEqual([
      'sourceId: source polyhaven needs sourceId',
    ]);
    const kenney = {
      ...texture,
      id: 'sfx/footstep-gravel-01',
      type: 'audio',
      preset: 'sfx',
      source: 'kenney',
      sourceId: undefined,
    };
    expect(messages(kenney)).toEqual([
      'url: source kenney needs url',
      'sourceUrl: source kenney needs sourceUrl (the page credited in-game)',
    ]);
    const manual = { ...texture, source: 'manual', sourceUrl: 'https://example.org/a' };
    expect(messages(manual)).toEqual(['manual: source manual needs manual']);
  });

  it('only accepts https download and credit URLs', () => {
    const url = {
      ...texture,
      source: 'url',
      url: 'http://example.org/a.zip',
      sourceUrl: 'https://example.org/a',
    };
    expect(messages(url)[0]).toMatch(/^url:/);
  });

  it('marks self-made content as Own and needs no credit URL', () => {
    const blender = {
      ...texture,
      id: 'mdl/electric-pole-01',
      type: 'model',
      preset: 'prop',
      category: 'props',
      source: 'blender',
      sourceId: undefined,
      script: 'scripts/blender/electric-pole.py',
      license: 'Own',
    };
    expect(messages(blender)).toEqual([]);
    expect(messages({ ...blender, license: 'CC0' })).toEqual([
      'license: source blender allows Own',
    ]);
  });

  it('takes several downloads (urls) and a script that composes a downloaded model', () => {
    const composed = {
      ...texture,
      id: 'mdl/chudail-01',
      type: 'model',
      preset: 'prop',
      category: 'creatures',
      source: 'quaternius',
      sourceId: undefined,
      urls: ['https://example.org/a.gltf', 'https://example.org/a.bin'],
      script: 'scripts/blender/chudail.py',
      sourceUrl: 'https://quaternius.com/packs/universalbasecharacters.html',
    };
    expect(messages(composed)).toEqual([]);
    expect(messages({ ...composed, url: 'https://example.org/a.zip' })).toEqual([
      'urls: give url or urls, not both',
    ]);
    expect(messages({ ...composed, urls: undefined })).toEqual([
      'url: source quaternius needs url',
    ]);
    expect(messages({ ...texture, urls: ['https://example.org/a.png'] })).toEqual([
      "urls: source polyhaven doesn't download urls",
    ]);
    const audio = {
      ...composed,
      id: 'sfx/creak-01',
      type: 'audio',
      preset: 'sfx',
      source: 'url',
      category: undefined,
    };
    expect(messages(audio)).toEqual([
      'script: a script composes downloaded models only (or generates a blender source)',
    ]);
  });

  it('requires a model category and validates groups', () => {
    const model = { ...texture, id: 'mdl/crate-01', type: 'model', preset: 'prop' };
    expect(messages(model)[0]).toMatch(/^category:/);
    expect(messages({ ...texture, group: 'poi-haveli' })).toEqual([]);
    expect(messages({ ...texture, group: 'misc' })[0]).toMatch(/^group:/);
  });

  it('keeps elevenlabs to voice lines', () => {
    const vo = {
      ...texture,
      id: 'sfx/scream-01',
      type: 'audio',
      preset: 'vo',
      source: 'elevenlabs',
      sourceId: 'n1-004',
      license: 'ElevenLabs',
      sourceUrl: 'https://elevenlabs.io',
    };
    expect(messages(vo)).toEqual(['id: elevenlabs entries are voice lines (vo/…)']);
    expect(messages({ ...vo, id: 'vo/sharda-n1-004', sourceId: 'line:sharda-n1-004' })).toEqual([]);
  });

  it('names a voice line after its script line, line:<slug> to vo/<slug> (P15.8)', () => {
    const vo = {
      ...texture,
      id: 'vo/n1-riddle',
      type: 'audio',
      preset: 'vo',
      source: 'elevenlabs',
      sourceId: 'line:n1-riddle',
      license: 'ElevenLabs',
      sourceUrl: 'https://elevenlabs.io',
    };
    expect(messages(vo)).toEqual([]);
    expect(messages({ ...vo, license: 'Own' })).toEqual([]);
    expect(messages({ ...vo, sourceId: 'n1-riddle' })).toEqual([
      'sourceId: an elevenlabs sourceId is the line id, line:<slug>',
    ]);
    expect(messages({ ...vo, sourceId: 'line:n2-riddle' })).toEqual([
      "id: a voice line's id is vo/n2-riddle",
    ]);
    // Only the pipeline's lines go unnumbered.
    const kenney = {
      ...vo,
      source: 'kenney',
      license: 'CC0',
      url: 'https://kenney.nl/a.zip',
      sourceId: undefined,
    };
    expect(messages(kenney)).toEqual(['id: id must be <prefix>/<kebab-name>-NN']);
    expect(assetName('vo/n1-riddle')).toBe('n1-riddle');
  });
});

describe('manifest schema', () => {
  it('rejects duplicate ids', () => {
    const r = manifestSchema.safeParse({ version: 1, assets: [texture, texture] });
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.message)).toEqual(['duplicate id tex/forest-floor-01']);
  });

  it('reports every issue with the entry id', () => {
    expect(() => parseManifest({ version: 1, assets: [{ ...texture, license: 'MIT' }] })).toThrow(
      /assets\[0\] tex\/forest-floor-01 › license/,
    );
  });
});

describe('helpers', () => {
  it('derives names and credit pages', () => {
    expect(assetName('tex/forest-floor-01')).toBe('forest-floor-01');
    expect(creditsUrl(assetEntrySchema.parse(texture))).toBe(
      'https://polyhaven.com/a/forest_leaves_02',
    );
  });

  it('finds MANUAL_SETUP sections by heading', () => {
    const doc = '## Phase 0\n### M0.3: (Optional) Install Blender ✅\n';
    expect(hasSection(doc, 'M0.3')).toBe(true);
    expect(hasSection(doc, 'M0.4')).toBe(false);
    expect(hasSection(doc, 'M003')).toBe(false);
  });

  it('flags missing scripts and manual sections', () => {
    const m = parseManifest({
      version: 1,
      assets: [
        {
          ...texture,
          id: 'mdl/pole-01',
          type: 'model',
          preset: 'prop',
          category: 'props',
          source: 'blender',
          sourceId: undefined,
          script: 'scripts/blender/pole.py',
          license: 'Own',
        },
        {
          ...texture,
          source: 'manual',
          manual: { section: 'M3.9', files: ['albedo.png'] },
          sourceUrl: 'https://example.org',
        },
      ],
    });
    expect(checkManifestRefs(m, { exists: () => false, manualSetup: '' })).toEqual([
      "mdl/pole-01: script scripts/blender/pole.py doesn't exist",
      'tex/forest-floor-01: docs/MANUAL_SETUP.md has no section M3.9',
    ]);
  });
});

describe('the committed manifest', () => {
  it('is valid and its references resolve', () => {
    const manifest = loadManifest();
    expect(manifest.assets.length).toBeGreaterThan(0);
    expect(checkManifestRefs(manifest, repoView())).toEqual([]);
  });
});

describe('font entries', () => {
  const font = {
    id: 'font/mukta-bold-01',
    type: 'font',
    title: 'Mukta Bold',
    source: 'fontsource',
    sourceId: 'mukta',
    sourceUrl: 'https://fonts.google.com/specimen/Mukta',
    license: 'OFL-1.1',
    author: 'Ek Type',
    attribution: 'Mukta by Ek Type (OFL 1.1)',
    family: 'Mukta',
    version: '5.3.0',
    weight: 700,
    subsets: ['latin', 'devanagari'],
    group: 'world-core',
  };

  it('accepts a Fontsource font with pinned version and subsets', () => {
    expect(messages(font)).toEqual([]);
  });

  it('needs the package, an OFL or Apache license, a pinned version and a font id', () => {
    expect(messages({ ...font, sourceId: undefined })).toEqual([
      'sourceId: source fontsource needs sourceId',
    ]);
    expect(messages({ ...font, license: 'CC0' })[0]).toMatch(/^license: source fontsource allows/);
    expect(messages({ ...font, version: 'latest' })).toEqual(['version: version must be x.y.z']);
    expect(messages({ ...font, id: 'tex/mukta-bold-01' })).toEqual([
      'id: a font id starts with font/',
    ]);
    expect(messages({ ...font, subsets: ['cyrillic'] })[0]).toMatch(/^subsets\.0:/);
  });
});
