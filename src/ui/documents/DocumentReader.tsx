import { documentDef } from '@content/documents';
import type { DocumentId, DocumentScript } from '@content/schemas/document.schema';
import { en } from '@content/strings/en';
import type { NavDir, OverlayStore } from '@game/stores/overlay.store';
import { applyOverlayAction } from '@game/stores/overlay.store';
import type { PlayStores } from '@game/stores/play-stores';
import type { SettingsStore } from '@game/stores/settings.store';
import type { CSSProperties, ReactElement } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import styles from './DocumentReader.module.css';
import { DocumentSheet } from './DocumentSheet';
import { CHROME_FONTS, fontStack, installReaderFonts } from './document-fonts';
import { LettersFolder } from './LettersFolder';
import type { ReaderAction } from './reader-nav';
import {
  folderDocuments,
  keyAction,
  navAction,
  otherScript,
  readerView,
  stepSelection,
} from './reader-nav';

export type DocumentReaderProps = {
  readonly play: PlayStores;
  readonly settings: SettingsStore;
};

/** A key or pad step scrolls the page by this share of its height. */
const SCROLL_SHARE = 0.35;

/**
 * Shows another document in the open reader (null: the folder), keeping `from`, so Esc still
 * goes back to the jhola when the reader was opened from it (`openOverlay` would reset it).
 */
function showSubject(overlay: OverlayStore, subject: DocumentId | null): void {
  if (overlay.getState().open?.id !== 'document') return;
  overlay.setState({ open: { id: 'document', subject } });
}

/**
 * The documents reader (P11.6, GDD §10): shown while `play.overlay` has a document open. Its
 * subject is a document id (that sheet) or null (the letters folder: `play.inventory`'s letters,
 * in the order they were filed). A sheet opens in the script it was written in, with a button
 * (and L, or the pad's X) to read it in the other, in place; Back (Backspace, the pad's B) returns
 * to the folder. Esc is the pause controls': it closes the reader, or goes back to the jhola.
 * Keys and the mouse reach this DOM directly; a pad's buttons arrive as the overlay's `nav`.
 */
export function DocumentReader({ play, settings }: DocumentReaderProps): ReactElement | null {
  const open = useStore(play.overlay, (s) => (s.open?.id === 'document' ? s.open : null));
  const letters = useStore(play.inventory, (s) => s.letters);
  const device = useStore(play.interaction, (s) => s.device);
  const reduceMotion = useStore(settings, (s) => s.accessibility.reduceMotion);
  const large = useStore(settings, (s) => s.subtitles.size === 'large');
  const [selected, setSelected] = useState<DocumentId | null>(null);
  const [toggled, setToggled] = useState<{ id: DocumentId; script: DocumentScript } | null>(null);
  const paperRef = useRef<HTMLElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  const isOpen = open !== null;
  const subject = open?.subject ?? null;
  const view = useMemo(() => readerView(subject), [subject]);
  const docs = useMemo(() => folderDocuments(letters), [letters]);
  const sheet = view.kind === 'sheet' ? documentDef(view.id) : null;
  const script: DocumentScript | null = sheet
    ? toggled?.id === sheet.id
      ? toggled.script
      : sheet.original
    : null;
  const current = docs.some((d) => d.id === selected) ? selected : (docs[0]?.id ?? null);

  // The faces' @font-face rules, while play lasts; files load when a page first uses them.
  useEffect(() => installReaderFonts(document, import.meta.env.BASE_URL), []);

  // A page opens in its own script again next time.
  useEffect(() => {
    if (!isOpen) setToggled(null);
  }, [isOpen]);

  // The folder comes back to the page it left.
  useEffect(() => {
    if (view.kind === 'sheet') setSelected(view.id);
  }, [view]);

  // Focus on open: the selected slip (or Close when the folder is empty), or the page.
  useEffect(() => {
    if (!isOpen) return;
    if (view.kind === 'sheet') {
      paperRef.current?.focus({ preventScroll: true });
      return;
    }
    const slip = listRef.current?.querySelector<HTMLButtonElement>('[aria-current="true"]');
    (slip ?? closeRef.current)?.focus({ preventScroll: true });
  }, [isOpen, view]);

  const act = (action: ReaderAction): void => {
    const paper = paperRef.current;
    const step = (delta: number): void => {
      const i = docs.findIndex((d) => d.id === current);
      const next = docs[stepSelection(i, docs.length, delta)];
      if (!next) return;
      setSelected(next.id);
      listRef.current
        ?.querySelector<HTMLButtonElement>(`[data-id="${next.id}"]`)
        ?.focus({ preventScroll: false });
    };
    switch (action) {
      case 'prev':
        step(-1);
        return;
      case 'next':
        step(1);
        return;
      case 'open':
        if (current) showSubject(play.overlay, current);
        return;
      case 'close':
        applyOverlayAction(play.overlay, 'escape');
        return;
      case 'back':
        showSubject(play.overlay, null);
        return;
      case 'toggle':
        if (sheet && script) setToggled({ id: sheet.id, script: otherScript(script) });
        return;
      case 'scrollUp':
      case 'scrollDown':
        paper?.scrollBy({
          top: (action === 'scrollUp' ? -1 : 1) * paper.clientHeight * SCROLL_SHARE,
          behavior: reduceMotion ? 'auto' : 'smooth',
        });
        return;
    }
  };

  // Keys and pad steps act through the latest render's state.
  const handlers = useRef({ act, view });
  useEffect(() => {
    handlers.current = { act, view };
  });

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const { act: run, view: v } = handlers.current;
      const action = keyAction(v, event.key, event.target instanceof HTMLButtonElement);
      if (!action || (action === 'toggle' && event.repeat)) return;
      event.preventDefault();
      run(action);
    };
    const unsubscribe = play.overlay.subscribe((next, prev) => {
      if (next.nav.seq === prev.nav.seq || next.open?.id !== 'document') return;
      const dir: NavDir | null = next.nav.dir;
      const action = dir ? navAction(handlers.current.view, dir) : null;
      if (action) handlers.current.act(action);
    });
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      unsubscribe();
    };
  }, [isOpen, play]);

  if (!isOpen) return null;

  const t = en.documents;
  const other = script ? otherScript(script) : null;
  const hints = t.hints[device === 'gamepad' ? 'gamepad' : 'keyboard'];
  // Devanagari in the reader's labels falls through the system sans to the bundled face.
  const chrome = { '--chrome-hi': fontStack(CHROME_FONTS) } as CSSProperties;
  return (
    <div
      className={[styles.reader, large ? styles.large : '', reduceMotion ? styles.still : ''].join(
        ' ',
      )}
      style={chrome}
      role="dialog"
      aria-modal="true"
      aria-labelledby="document-reader-caption"
      data-testid="document-reader"
      data-view={view.kind}
    >
      <header className={styles.bar}>
        <div className={styles.barStart}>
          {sheet && (
            <button type="button" className={styles.button} onClick={() => act('back')}>
              {t.back}
            </button>
          )}
        </div>
        <h2 id="document-reader-caption" className={styles.caption}>
          {sheet && script ? (
            <>
              <span lang={script}>{sheet.title[script]}</span>
              {script !== sheet.original && (
                <span className={styles.translated} lang={script}>
                  {t.translated[sheet.original]}
                </span>
              )}
            </>
          ) : (
            <>
              <span>{t.title}</span>
              <span className={styles.captionHi} lang="hi">
                {t.titleHi}
              </span>
            </>
          )}
        </h2>
        <div className={styles.barEnd}>
          {other && (
            <button
              type="button"
              className={styles.button}
              lang={other}
              aria-keyshortcuts="L"
              onClick={() => act('toggle')}
            >
              {t.show[other]}
            </button>
          )}
          <button
            ref={closeRef}
            type="button"
            className={styles.button}
            onClick={() => act('close')}
          >
            {t.close}
          </button>
        </div>
      </header>
      <div className={styles.stage}>
        {sheet && script ? (
          <DocumentSheet def={sheet} script={script} still={reduceMotion} paperRef={paperRef} />
        ) : (
          <LettersFolder
            docs={docs}
            selected={current}
            onSelect={setSelected}
            onOpen={(id) => showSubject(play.overlay, id)}
            listRef={listRef}
          />
        )}
      </div>
      <p className={styles.hint}>{sheet ? hints.sheet : hints.folder}</p>
    </div>
  );
}
