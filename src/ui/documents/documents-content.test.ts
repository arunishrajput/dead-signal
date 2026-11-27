import { DOCUMENTS, documentDef, isDocumentId } from '@content/documents';
import { LETTERS } from '@content/documents/letters';
import { NIGHT2_PAPERS } from '@content/documents/night2';
import { NIGHT3_PAPERS } from '@content/documents/night3';
import { NIGHT4_PAPERS } from '@content/documents/night4';
import { NIGHT5_PAPERS } from '@content/documents/night5';
import { PRESS } from '@content/documents/press';
import { STATION } from '@content/documents/station';
import { TOWN_PAPERS } from '@content/documents/town';
import type { DocumentInput } from '@content/schemas/document.schema';
import {
  DOCUMENT_STYLES,
  DocumentDefSchema,
  DocumentDefsSchema,
} from '@content/schemas/document.schema';
import { describe, expect, it } from 'vitest';

// The documents' content (P11.6). Tested from the UI layer: content may import only zod.

const RAW: readonly DocumentInput[] = [
  ...LETTERS,
  ...STATION,
  ...PRESS,
  ...TOWN_PAPERS,
  ...NIGHT2_PAPERS,
  ...NIGHT3_PAPERS,
  ...NIGHT4_PAPERS,
  ...NIGHT5_PAPERS,
];
const DEVANAGARI = /[ऀ-ॿ]/;

const sample = (over: Partial<DocumentInput> = {}): DocumentInput => ({
  id: 'doc:test-page',
  style: 'typed',
  original: 'en',
  title: { hi: 'परीक्षा', en: 'Test' },
  body: { hi: ['एक।', 'दो।'], en: ['One.', 'Two.'] },
  ...over,
});

describe('document content', () => {
  it('parses every document', () => {
    for (const raw of RAW) {
      const result = DocumentDefSchema.safeParse(raw);
      expect(result.success, `${raw.id}: ${result.error?.message ?? ''}`).toBe(true);
    }
  });

  it('gives every document its own id', () => {
    expect(new Set(RAW.map((d) => d.id)).size).toBe(RAW.length);
    expect(DOCUMENTS.size).toBe(RAW.length);
  });

  it('has the same paragraphs in both scripts', () => {
    for (const def of DOCUMENTS.values()) {
      expect(def.body.hi.length, def.id).toBe(def.body.en.length);
    }
  });

  it('writes the Hindi in Devanagari and the English without it', () => {
    for (const def of DOCUMENTS.values()) {
      for (const p of def.body.hi) expect(p, def.id).toMatch(DEVANAGARI);
      for (const p of def.body.en) expect(p, def.id).not.toMatch(DEVANAGARI);
      expect(def.title.hi, def.id).toMatch(DEVANAGARI);
      expect(def.title.en, def.id).not.toMatch(DEVANAGARI);
      if (def.from) {
        expect(def.from.hi, def.id).toMatch(DEVANAGARI);
        expect(def.from.en, def.id).not.toMatch(DEVANAGARI);
      }
    }
  });

  it('ships a sample of each paper, written in each script', () => {
    const defs = [...DOCUMENTS.values()];
    for (const style of DOCUMENT_STYLES)
      expect(
        defs.some((d) => d.style === style),
        style,
      ).toBe(true);
    expect(defs.some((d) => d.original === 'hi')).toBe(true);
    expect(defs.some((d) => d.original === 'en')).toBe(true);
  });

  it('keeps each one short (2–4 paragraphs)', () => {
    for (const def of DOCUMENTS.values()) {
      expect(def.body.en.length, def.id).toBeGreaterThanOrEqual(2);
      expect(def.body.en.length, def.id).toBeLessThanOrEqual(4);
    }
  });

  it('looks documents up by id and throws on an unknown one', () => {
    const first = RAW[0];
    if (!first) throw new Error('no documents');
    expect(documentDef(DocumentDefSchema.parse(first).id).id).toBe(first.id);
    expect(isDocumentId(first.id)).toBe(true);
    expect(isDocumentId('doc:no-such-page')).toBe(false);
    expect(() => documentDef('doc:no-such-page')).toThrow(/unknown document/);
  });
});

describe('document schema', () => {
  it('accepts a well-formed page', () => {
    expect(DocumentDefSchema.safeParse(sample()).success).toBe(true);
  });

  it('rejects scripts with different paragraphs', () => {
    const uneven = sample({ body: { hi: ['एक।'], en: ['One.', 'Two.'] } });
    expect(DocumentDefSchema.safeParse(uneven).success).toBe(false);
  });

  it('rejects ids outside doc:<kebab-slug>', () => {
    for (const id of ['letter:x', 'doc:Bad_Id', 'doc:', 'doc:a--b']) {
      expect(DocumentDefSchema.safeParse(sample({ id })).success, id).toBe(false);
    }
  });

  it('rejects empty text and malformed tales and flags', () => {
    expect(DocumentDefSchema.safeParse(sample({ title: { hi: '', en: 'x' } })).success).toBe(false);
    expect(DocumentDefSchema.safeParse(sample({ body: { hi: [], en: [] } })).success).toBe(false);
    expect(DocumentDefSchema.safeParse(sample({ tale: 'gurnam' })).success).toBe(false);
    expect(DocumentDefSchema.safeParse(sample({ flag: 'read-it' })).success).toBe(false);
    expect(
      DocumentDefSchema.safeParse(sample({ tale: 'tale:gurnam', flag: 'flag:doc.read' })).success,
    ).toBe(true);
  });

  it('rejects two documents with one id', () => {
    expect(DocumentDefsSchema.safeParse([sample(), sample()]).success).toBe(false);
  });
});
