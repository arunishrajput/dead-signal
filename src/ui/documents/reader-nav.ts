import { DOCUMENTS, isDocumentId } from '@content/documents';
import type { DocumentDef, DocumentId, DocumentScript } from '@content/schemas/document.schema';
import type { NavDir } from '@game/stores/overlay.store';

/** What the reader shows: the letters folder or one sheet. */
export type ReaderView =
  | { readonly kind: 'folder' }
  | { readonly kind: 'sheet'; readonly id: DocumentId };

/** What a key or a pad button asks of the reader. */
export type ReaderAction =
  | 'prev'
  | 'next'
  | 'open'
  | 'close'
  | 'back'
  | 'toggle'
  | 'scrollUp'
  | 'scrollDown';

const FOLDER: ReaderView = { kind: 'folder' };

/**
 * The view for the overlay's subject: a document id shows that sheet; null shows the folder. A
 * subject that names no document shows the folder too (the overlay's subject is a plain string:
 * a debug call or a stale id must not take the game down with it).
 */
export function readerView(subject: string | null): ReaderView {
  return subject !== null && isDocumentId(subject) ? { kind: 'sheet', id: subject } : FOLDER;
}

/** The folder's documents: the collected letters that exist, in the order they were filed. */
export function folderDocuments(letters: readonly string[]): DocumentDef[] {
  const out: DocumentDef[] = [];
  for (const id of letters) {
    const def = isDocumentId(id) ? DOCUMENTS.get(id) : undefined;
    if (def) out.push(def);
  }
  return out;
}

/** The selection after a step of `delta` in a list of `count` (held at the ends, no wrap). */
export function stepSelection(index: number, count: number, delta: number): number {
  if (count <= 0) return 0;
  return Math.min(count - 1, Math.max(0, index + delta));
}

export function otherScript(script: DocumentScript): DocumentScript {
  return script === 'hi' ? 'en' : 'hi';
}

/**
 * A pad's `nav` (overlay controls: d-pad, A confirm, B back, X alt) as a reader action: in the
 * folder the d-pad chooses, A reads and B closes; on a sheet the d-pad scrolls, X switches the
 * script and B goes back to the folder.
 */
export function navAction(view: ReaderView, dir: NavDir): ReaderAction | null {
  if (view.kind === 'folder') {
    switch (dir) {
      case 'up':
        return 'prev';
      case 'down':
        return 'next';
      case 'confirm':
        return 'open';
      case 'back':
        return 'close';
      default:
        return null;
    }
  }
  switch (dir) {
    case 'up':
      return 'scrollUp';
    case 'down':
      return 'scrollDown';
    case 'alt':
      return 'toggle';
    case 'back':
      return 'back';
    default:
      return null;
  }
}

/**
 * A key (`KeyboardEvent.key`) as a reader action. Esc is the pause controls' (it closes the
 * overlay, or goes back to the jhola); Tab, I and M stay the game's. `onButton`: the key went to a
 * focused button, whose Enter is its own click.
 */
export function keyAction(view: ReaderView, key: string, onButton: boolean): ReaderAction | null {
  if (view.kind === 'folder') {
    if (key === 'ArrowUp') return 'prev';
    if (key === 'ArrowDown') return 'next';
    if (key === 'Enter' && !onButton) return 'open';
    return null;
  }
  if (key === 'l' || key === 'L') return 'toggle';
  if (key === 'Backspace') return 'back';
  if (key === 'ArrowUp') return 'scrollUp';
  if (key === 'ArrowDown') return 'scrollDown';
  return null;
}
