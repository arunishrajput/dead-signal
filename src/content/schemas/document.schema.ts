import { z } from 'zod';

/** `doc:<slug>` (CONVENTIONS §1: namespaced ids). */
export type DocumentId = `doc:${string}`;

/**
 * How the page was made (GDD §10: "different handwriting and typewriter styles"): each has its own
 * paper and its own faces in both scripts (`ui/documents/document-fonts.ts`).
 */
export const DOCUMENT_STYLES = ['handwritten', 'typed', 'printed'] as const;
export type DocumentStyle = (typeof DOCUMENT_STYLES)[number];

/** The scripts a document is read in: Devanagari (Hindi) and English. */
export const DOCUMENT_SCRIPTS = ['hi', 'en'] as const;
export type DocumentScript = (typeof DOCUMENT_SCRIPTS)[number];

export const DocumentIdSchema = z
  .string()
  .regex(/^doc:[a-z0-9]+(-[a-z0-9]+)*$/, 'document ids are doc:<kebab-slug>')
  .transform((s) => s as DocumentId);

const InBoth = z.object({ hi: z.string().min(1), en: z.string().min(1) });
const Paragraphs = z.array(z.string().min(1)).min(1);

/**
 * A paper the player can read (P11.6, GDD §10): a letter, a ledger page, a PHC file, a telegram,
 * a poster. Its text is content in both scripts; the reader shows it in the one it was written in
 * first, with a toggle to the other. A paragraph may hold line breaks (a salutation, a signature
 * block): the reader keeps them.
 */
export const DocumentDefSchema = z
  .object({
    id: DocumentIdSchema,
    style: z.enum(DOCUMENT_STYLES),
    /** The script it was written in: shown first. */
    original: z.enum(DOCUMENT_SCRIPTS),
    /** The folder's name for it; a printed page's headline. */
    title: InBoth,
    /** Paragraphs in each script (the same count: the translation follows the page). */
    body: z.object({ hi: Paragraphs, en: Paragraphs }),
    /** Who wrote or issued it: a letter's signature, a letterhead, a newspaper's masthead. */
    from: InBoth.optional(),
    /** The date as written on the page (not translated). */
    date: z.string().min(1).optional(),
    /** The tale it belongs to (P15). */
    tale: z
      .string()
      .regex(/^tale:[a-z0-9-]+$/)
      .optional(),
    /** A story flag reading it sets (P15). */
    flag: z
      .string()
      .regex(/^flag:[a-z0-9.-]+$/)
      .optional(),
  })
  .refine((d) => d.body.hi.length === d.body.en.length, {
    message: 'both scripts have the same paragraphs',
    path: ['body'],
  });
export type DocumentDef = z.output<typeof DocumentDefSchema>;
/** What a content file writes (before parsing). */
export type DocumentInput = z.input<typeof DocumentDefSchema>;

export const DocumentDefsSchema = z.array(DocumentDefSchema).superRefine((defs, ctx) => {
  const seen = new Set<string>();
  for (const d of defs) {
    if (seen.has(d.id)) ctx.addIssue({ code: 'custom', message: `duplicate document ${d.id}` });
    seen.add(d.id);
  }
});
