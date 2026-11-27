import type { DocumentDef, DocumentId } from '../schemas/document.schema';
import { DocumentDefsSchema } from '../schemas/document.schema';
import { LETTERS } from './letters';
import { NIGHT2_PAPERS } from './night2';
import { NIGHT3_PAPERS } from './night3';
import { NIGHT4_PAPERS } from './night4';
import { NIGHT5_PAPERS } from './night5';
import { PRESS } from './press';
import { STATION } from './station';
import { TOWN_PAPERS } from './town';

/**
 * Every document (P11.6, GDD §10: letters, ledger pages, PHC files, telegrams, diaries, posters),
 * by kind of paper: `letters.ts` (by hand), `station.ts` (Jan Vani's typed papers), `press.ts`
 * (printed); P16's by night: `town.ts` (the Prologue's and Night 1's), `night2.ts`, `night3.ts` (P17.1), `night4.ts` (P17.2), `night5.ts` (P17.4). Parsed once at load: a malformed page fails loudly.
 */
const DEFS: readonly DocumentDef[] = DocumentDefsSchema.parse([
  ...LETTERS,
  ...STATION,
  ...PRESS,
  ...TOWN_PAPERS,
  ...NIGHT2_PAPERS,
  ...NIGHT3_PAPERS,
  ...NIGHT4_PAPERS,
  ...NIGHT5_PAPERS,
]);

export const DOCUMENTS: ReadonlyMap<DocumentId, DocumentDef> = new Map(DEFS.map((d) => [d.id, d]));

/** Whether `id` names a document (ids reach the reader as plain strings: the overlay's subject). */
export function isDocumentId(id: string): id is DocumentId {
  // The cast only widens the key Map.has takes; the lookup is the check.
  return DOCUMENTS.has(id as DocumentId);
}

/** The document, or throws (content ids are checked by tests; a typo should fail loudly). */
export function documentDef(id: DocumentId): DocumentDef {
  const def = DOCUMENTS.get(id);
  if (!def) throw new Error(`unknown document ${id}`);
  return def;
}
