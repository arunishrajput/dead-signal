import { DOCUMENT_STYLES } from '@content/schemas/document.schema';
import { ASSETS } from '@generated/assets';
import { describe, expect, it } from 'vitest';
import {
  fontDescriptor,
  fontFaceRules,
  fontStack,
  PAPER_FONTS,
  READER_FONT_IDS,
} from './document-fonts';

const LATIN = 'U+0000-00FF';
const DEVANAGARI = 'U+0900-097F';

const ranges = (ids: readonly (keyof typeof ASSETS)[]): string[] =>
  ids.flatMap((id) => {
    const r = ASSETS[id];
    return r.type === 'font' ? r.faces.map((f) => f.unicodeRange) : [];
  });

describe('document fonts', () => {
  it('covers Latin and Devanagari for every paper, body and heading', () => {
    for (const style of DOCUMENT_STYLES) {
      for (const part of ['body', 'heading'] as const) {
        const covered = ranges(PAPER_FONTS[style][part]);
        expect(
          covered.some((r) => r.startsWith(LATIN)),
          `${style} ${part} Latin`,
        ).toBe(true);
        expect(
          covered.some((r) => r.startsWith(DEVANAGARI)),
          `${style} ${part} Devanagari`,
        ).toBe(true);
      }
    }
  });

  it('writes one @font-face per face, under the site base, with its range and weight', () => {
    const css = fontFaceRules(['font/kalam-regular-01'], '/dead-signal/');
    const rules = css.split('\n');
    expect(rules).toHaveLength(2);
    expect(rules[0]).toContain('font-family: "Kalam"');
    expect(rules[0]).toContain('font-weight: 400');
    expect(rules[0]).toMatch(
      /url\("\/dead-signal\/assets\/fonts\/kalam-regular-01\/latin\.woff2\?v=[0-9a-f]{12}"\)/,
    );
    expect(rules[0]).toContain(`unicode-range: ${LATIN}`);
    expect(rules[1]).toContain('kalam-regular-01/devanagari.woff2');
    expect(rules[1]).toContain(`unicode-range: ${DEVANAGARI}`);
    // A base without its trailing slash still makes the same URLs.
    expect(fontFaceRules(['font/kalam-regular-01'], '/dead-signal')).toBe(css);
  });

  it('declares every face the reader uses, once', () => {
    const css = fontFaceRules(READER_FONT_IDS, '/');
    const faces = READER_FONT_IDS.reduce((n, id) => n + ASSETS[id].faces.length, 0);
    expect(css.match(/@font-face/g)).toHaveLength(faces);
    expect(new Set(READER_FONT_IDS).size).toBe(READER_FONT_IDS.length);
  });

  it('stacks families in fallback order, then the generic', () => {
    const typed = PAPER_FONTS.typed;
    expect(fontStack(typed.body, typed.generic)).toBe('"Lekton", "Glegoo", monospace');
    expect(fontStack(['font/kalam-regular-01', 'font/kalam-bold-01'])).toBe('"Kalam"');
  });

  it('names a face as document.fonts.check() takes it', () => {
    expect(fontDescriptor('font/mukta-bold-01', 20)).toBe('700 20px "Mukta"');
  });
});
