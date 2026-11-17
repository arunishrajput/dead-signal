import { en } from '@content/strings/en';
import { actionBindings } from '@game/input/game-input';
import type { NavDir } from '@game/stores/overlay.store';
import { applyOverlayAction } from '@game/stores/overlay.store';
import type { PlayStores } from '@game/stores/play-stores';
import type { SettingsStore } from '@game/stores/settings.store';
import type { ReactElement } from 'react';
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import styles from './Journal.module.css';
import type { JournalTab } from './journal-model';
import { JOURNAL_TABS, journalView, stepTab, trackerView } from './journal-model';

export type JournalProps = {
  readonly play: PlayStores;
  readonly settings: SettingsStore;
};

/**
 * Vikram's diary (P15.1, GDD §11): shown while `play.overlay` has the journal open (J). The page
 * last read is remembered while playing.
 */
export function Journal({ play, settings }: JournalProps): ReactElement | null {
  const open = useStore(play.overlay, (s) => s.open?.id === 'journal');
  const [memory] = useState(() => ({ tab: 'objectives' as JournalTab }));
  return open ? <JournalPanel play={play} settings={settings} memory={memory} /> : null;
}

const T = en.journal;
const TAB_LABEL: Readonly<Record<JournalTab, { readonly en: string; readonly hi: string }>> = {
  objectives: { en: T.tabs.objectives, hi: T.tabs.objectivesHi },
  tales: { en: T.tabs.tales, hi: T.tabs.talesHi },
  notes: { en: T.tabs.notes, hi: T.tabs.notesHi },
};

function JournalPanel({
  play,
  settings,
  memory,
}: JournalProps & { readonly memory: { tab: JournalTab } }): ReactElement {
  const journal = useStore(play.journal);
  const tales = useStore(play.inventory, (s) => s.tales);
  const letters = useStore(play.inventory, (s) => s.letters);
  const lit = useStore(play.world, (s) => s.lit);
  const view = useMemo(() => journalView(journal, tales), [journal, tales]);
  const tracker = useMemo(() => trackerView(letters, tales, lit), [letters, tales, lit]);
  const reduceMotion = useStore(settings, (s) => s.accessibility.reduceMotion);
  const overrides = useStore(settings, (s) => s.bindings);
  const closeCodes = useMemo(() => actionBindings(overrides, 'journal'), [overrides]);
  const [tab, setTabState] = useState<JournalTab>(memory.tab);
  const root = useRef<HTMLDivElement | null>(null);
  const page = useRef<HTMLDivElement | null>(null);

  const setTab = (next: JournalTab): void => {
    memory.tab = next;
    setTabState(next);
  };
  /** Moves the focus to the previous or next entry on the page (the page itself first). */
  const moveEntry = (dir: 1 | -1): void => {
    const entries = [...(page.current?.querySelectorAll<HTMLElement>('[data-entry]') ?? [])];
    if (entries.length === 0) return;
    const at = entries.indexOf(document.activeElement as HTMLElement);
    const next = entries[at < 0 ? (dir > 0 ? 0 : entries.length - 1) : at + dir];
    next?.focus();
  };

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    // J (the `journal` action) closes the diary through the overlay controls; nothing here takes it.
    if (closeCodes.includes(`key:${event.code}`)) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'ArrowLeft') setTab(stepTab(tab, -1));
    else if (event.key === 'ArrowRight') setTab(stepTab(tab, 1));
    else if (event.key === 'ArrowUp') moveEntry(-1);
    else if (event.key === 'ArrowDown') moveEntry(1);
    else return;
    // Taken here: neither the game's input nor the pause controls hear it.
    event.preventDefault();
    event.stopPropagation();
  });
  const onNav = useEffectEvent((dir: NavDir) => {
    if (dir === 'left') setTab(stepTab(tab, -1));
    else if (dir === 'right') setTab(stepTab(tab, 1));
    else if (dir === 'up') moveEntry(-1);
    else if (dir === 'down') moveEntry(1);
    else if (dir === 'back') applyOverlayAction(play.overlay, 'escape');
  });
  useEffect(() => {
    // Capture, on the window: before the pause controls and the game's input.
    const handler = (event: KeyboardEvent): void => onKey(event);
    window.addEventListener('keydown', handler, true);
    const unsubscribe = play.overlay.subscribe((next, prev) => {
      if (next.nav.seq !== prev.nav.seq && next.nav.dir) onNav(next.nav.dir);
    });
    return () => {
      window.removeEventListener('keydown', handler, true);
      unsubscribe();
    };
  }, [play]);
  // The page takes the focus on open and on a page turn, so the arrows read from the top.
  useEffect(() => {
    if (tab) page.current?.focus();
  }, [tab]);

  return (
    <div
      ref={root}
      className={styles.journal}
      role="dialog"
      aria-modal="true"
      aria-label={T.label}
      data-testid="journal"
      data-motion={reduceMotion ? 'reduced' : 'full'}
    >
      <div className={styles.diary}>
        <div className={styles.tabs} role="tablist" aria-label={T.title}>
          {JOURNAL_TABS.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`journal-tab-${id}`}
              aria-selected={tab === id}
              aria-controls="journal-page"
              tabIndex={tab === id ? 0 : -1}
              className={styles.tab}
              data-tab={id}
              onClick={() => setTab(id)}
            >
              <span className={styles.tabHi} lang="hi">
                {TAB_LABEL[id].hi}
              </span>
              <span>{TAB_LABEL[id].en}</span>
            </button>
          ))}
        </div>
        <div
          ref={page}
          id="journal-page"
          className={styles.page}
          role="tabpanel"
          aria-labelledby={`journal-tab-${tab}`}
          tabIndex={-1}
          data-page={tab}
        >
          {tab === 'objectives' && <ObjectivesPage view={view} />}
          {tab === 'tales' && <TalesPage view={view} tracker={tracker} />}
          {tab === 'notes' && <NotesPage view={view} />}
        </div>
        <p className={styles.keys}>{T.keys}</p>
      </div>
    </div>
  );
}

type PageProps = { readonly view: ReturnType<typeof journalView> };

function ObjectivesPage({ view }: PageProps): ReactElement {
  if (view.now.length === 0 && view.done.length === 0) {
    return <p className={styles.empty}>{T.empty.objectives}</p>;
  }
  return (
    <>
      {view.now.length > 0 && (
        <section aria-labelledby="journal-now">
          <h2 id="journal-now" className={styles.heading}>
            {T.now}
          </h2>
          <ul className={styles.list}>
            {view.now.map((o) => (
              <li
                key={o.id}
                className={styles.objective}
                tabIndex={-1}
                data-entry
                data-objective={o.id}
              >
                <span className={styles.box} aria-hidden="true" />
                <span className={styles.title}>
                  {o.title}
                  {o.optional && <span className={styles.optional}> ({T.optional})</span>}
                </span>
                {o.detail && <span className={styles.detail}>{o.detail}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {view.done.length > 0 && (
        <section aria-labelledby="journal-done">
          <h2 id="journal-done" className={styles.heading}>
            {T.done}
          </h2>
          <ul className={styles.list}>
            {view.done.map((o) => (
              <li
                key={o.id}
                className={`${styles.objective} ${styles.isDone}`}
                tabIndex={-1}
                data-entry
                data-objective={o.id}
                data-done
              >
                <span className={styles.box} aria-hidden="true">
                  ✓
                </span>
                <span className={styles.title}>{o.title}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function TalesPage({
  view,
  tracker,
}: PageProps & { readonly tracker: ReturnType<typeof trackerView> }): ReactElement {
  const count = (t: { n: number; total: number }): string =>
    T.talesCount.replace('{n}', String(t.n)).replace('{total}', String(t.total));
  return (
    <>
      <h2 className={styles.heading}>
        {T.tabs.tales} ·{' '}
        <span data-testid="tales-count">
          {count({ n: view.talesFound, total: view.tales.length })}
        </span>
      </h2>
      <p className={styles.tracker} data-testid="tracker">
        {T.tracker.papers} {count(tracker.papers)} · {T.tracker.broadcasts}{' '}
        {count(tracker.broadcasts)} · {T.tracker.shrines} {count(tracker.shrines)}
      </p>
      {view.talesFound === 0 && <p className={styles.empty}>{T.empty.tales}</p>}
      <ol className={styles.tales}>
        {view.tales.map((t) => (
          <li
            key={t.id}
            className={t.found ? styles.tale : `${styles.tale} ${styles.unknown}`}
            tabIndex={t.found ? -1 : undefined}
            data-entry={t.found ? true : undefined}
            data-tale={t.id}
          >
            <span className={styles.number}>{t.number}.</span>
            {t.found ? (
              <>
                <span className={styles.title}>{t.title}</span>
                <span className={styles.detail}>{t.teller}</span>
              </>
            ) : (
              <span className={styles.title}>{T.taleUnknown}</span>
            )}
          </li>
        ))}
      </ol>
    </>
  );
}

function NotesPage({ view }: PageProps): ReactElement {
  if (view.notes.length === 0) return <p className={styles.empty}>{T.empty.notes}</p>;
  return (
    <ul className={styles.list}>
      {view.notes.map((n) => (
        <li key={n.id} className={styles.note} tabIndex={-1} data-entry data-note={n.id}>
          {n.text}
        </li>
      ))}
    </ul>
  );
}
