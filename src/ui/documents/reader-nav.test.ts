import { DOCUMENTS } from '@content/documents';
import { describe, expect, it } from 'vitest';
import {
  folderDocuments,
  keyAction,
  navAction,
  otherScript,
  readerView,
  stepSelection,
} from './reader-nav';

const [first, second] = [...DOCUMENTS.keys()];
if (!first || !second) throw new Error('the reader tests need two documents');

describe('reader view', () => {
  it('shows the folder for null and a sheet for a document id', () => {
    expect(readerView(null)).toEqual({ kind: 'folder' });
    expect(readerView(first)).toEqual({ kind: 'sheet', id: first });
  });

  it('falls back to the folder for an id that names no document', () => {
    expect(readerView('doc:no-such-page')).toEqual({ kind: 'folder' });
    expect(readerView('item:payal')).toEqual({ kind: 'folder' });
  });
});

describe('the letters folder', () => {
  it('lists collected documents in the order they were filed, skipping unknown ids', () => {
    const docs = folderDocuments([second, 'doc:lost', first]);
    expect(docs.map((d) => d.id)).toEqual([second, first]);
    expect(folderDocuments([])).toEqual([]);
  });

  it('steps the selection within the list, held at its ends', () => {
    expect(stepSelection(0, 3, 1)).toBe(1);
    expect(stepSelection(2, 3, 1)).toBe(2);
    expect(stepSelection(0, 3, -1)).toBe(0);
    expect(stepSelection(-1, 3, 1)).toBe(0);
    expect(stepSelection(0, 0, 1)).toBe(0);
  });
});

describe('reader input', () => {
  const folder = readerView(null);
  const sheet = readerView(first);

  it('switches between the two scripts', () => {
    expect(otherScript('hi')).toBe('en');
    expect(otherScript('en')).toBe('hi');
  });

  it('maps a pad: the d-pad chooses and A reads in the folder, B closes it', () => {
    expect(navAction(folder, 'up')).toBe('prev');
    expect(navAction(folder, 'down')).toBe('next');
    expect(navAction(folder, 'confirm')).toBe('open');
    expect(navAction(folder, 'back')).toBe('close');
    expect(navAction(folder, 'alt')).toBeNull();
  });

  it('maps a pad on a page: X switches the script, the d-pad scrolls, B goes back', () => {
    expect(navAction(sheet, 'alt')).toBe('toggle');
    expect(navAction(sheet, 'up')).toBe('scrollUp');
    expect(navAction(sheet, 'down')).toBe('scrollDown');
    expect(navAction(sheet, 'back')).toBe('back');
    expect(navAction(sheet, 'confirm')).toBeNull();
  });

  it('maps keys, leaving Esc, Tab, I and M to the game', () => {
    expect(keyAction(folder, 'ArrowDown', false)).toBe('next');
    expect(keyAction(folder, 'ArrowUp', false)).toBe('prev');
    expect(keyAction(folder, 'Enter', false)).toBe('open');
    // A focused button's Enter is its own click.
    expect(keyAction(folder, 'Enter', true)).toBeNull();
    expect(keyAction(sheet, 'l', false)).toBe('toggle');
    expect(keyAction(sheet, 'L', true)).toBe('toggle');
    expect(keyAction(sheet, 'Backspace', false)).toBe('back');
    expect(keyAction(sheet, 'ArrowDown', false)).toBe('scrollDown');
    for (const key of ['Escape', 'Tab', 'i', 'm']) {
      expect(keyAction(folder, key, false), key).toBeNull();
      expect(keyAction(sheet, key, false), key).toBeNull();
    }
  });
});
