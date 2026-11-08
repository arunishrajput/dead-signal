import type { DocumentStyle } from '@content/schemas/document.schema';
import type { AssetId } from '@generated/assets';
import { ASSETS } from '@generated/assets';

/** The asset ids that are web fonts (a typo or a non-font fails the typecheck). */
export type FontAssetId = {
  [K in AssetId]: (typeof ASSETS)[K] extends { readonly type: 'font' } ? K : never;
}[AssetId];

/** A paper's faces: each list in fallback order, so each script falls to its own file. */
export type PaperFonts = {
  readonly body: readonly FontAssetId[];
  readonly heading: readonly FontAssetId[];
  /** The generic family last in the stack. */
  readonly generic: 'cursive' | 'monospace' | 'serif';
};

/**
 * Each paper's faces (P11.6, ASSETS.md "Documents"): a hand in Kalam (Latin and Devanagari);
 * a typewriter's Lekton, whose Latin range leaves Devanagari to Glegoo's even stroke; newsprint
 * in Martel under Mukta Bold headlines.
 */
export const PAPER_FONTS: Readonly<Record<DocumentStyle, PaperFonts>> = {
  handwritten: {
    body: ['font/kalam-regular-01'],
    heading: ['font/kalam-regular-01'],
    generic: 'cursive',
  },
  typed: {
    body: ['font/lekton-regular-01', 'font/glegoo-regular-01'],
    heading: ['font/lekton-regular-01', 'font/glegoo-regular-01'],
    generic: 'monospace',
  },
  printed: { body: ['font/martel-regular-01'], heading: ['font/mukta-bold-01'], generic: 'serif' },
};

/**
 * The reader's own labels (the folder, the buttons) are in the system's sans; Devanagari falls
 * through it to Martel, so every platform shows the same Hindi (some lack a Devanagari face).
 */
export const CHROME_FONTS: readonly FontAssetId[] = ['font/martel-regular-01'];

/** Every face the reader may use, once each. */
export const READER_FONT_IDS: readonly FontAssetId[] = [
  ...new Set<FontAssetId>([
    ...Object.values(PAPER_FONTS).flatMap((p) => [...p.body, ...p.heading]),
    ...CHROME_FONTS,
  ]),
];

const quoted = (family: string): string => `"${family.replace(/["\\]/g, '\\$&')}"`;

/** A CSS `font-family` value: the fonts' families in order, then `generic`. */
export function fontStack(ids: readonly FontAssetId[], generic?: string): string {
  const families = [...new Set(ids.map((id) => ASSETS[id].family))].map(quoted);
  return [...families, ...(generic ? [generic] : [])].join(', ');
}

/** A font's family and weight, as `document.fonts.check()` and canvas `font` take them. */
export function fontDescriptor(id: FontAssetId, sizePx: number): string {
  const { family, weight } = ASSETS[id];
  return `${weight} ${sizePx}px ${quoted(family)}`;
}

/**
 * `@font-face` rules for the fonts: one per face, its file under the site `base` and its
 * `unicode-range`, so the browser fetches a script's file only when text in that script is
 * drawn. `font-display: block` holds the text back for the moment a local file takes, rather
 * than reflowing a page from a fallback.
 */
export function fontFaceRules(ids: readonly FontAssetId[], base: string): string {
  const root = base.endsWith('/') ? base : `${base}/`;
  return ids
    .flatMap((id) => {
      const { family, weight, faces } = ASSETS[id];
      return faces.map(
        (face) =>
          `@font-face { font-family: ${quoted(family)}; font-style: normal; font-weight: ${weight}; ` +
          `font-display: block; src: url("${root}${face.url}") format("woff2"); ` +
          `unicode-range: ${face.unicodeRange}; }`,
      );
    })
    .join('\n');
}

/**
 * Adds the reader's `@font-face` rules to the document once (a `<style>` in the head) and
 * returns its remover. Nothing downloads until a page draws text in a face.
 */
export function installReaderFonts(doc: Document, base: string): () => void {
  const style = doc.createElement('style');
  style.dataset.ds = 'document-fonts';
  style.textContent = fontFaceRules(READER_FONT_IDS, base);
  doc.head.append(style);
  return () => style.remove();
}
