import { OBJECTIVES } from '@content/narrative/objectives';
import { en } from '@content/strings/en';
import { TALES } from '@content/tales/tales';
import type { JournalState } from '@game/stores/journal.store';

export const JOURNAL_TABS = ['objectives', 'tales', 'notes'] as const;
export type JournalTab = (typeof JOURNAL_TABS)[number];

export type ObjectiveEntry = {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
  readonly optional: boolean;
};
export type TaleEntry = {
  readonly id: string;
  readonly number: number;
  readonly found: boolean;
  readonly teller: string;
  readonly title: string;
};
export type NoteEntry = { readonly id: string; readonly text: string };

export type JournalView = {
  /** Open objectives, the newest first (the story's first, then the optional). */
  readonly now: readonly ObjectiveEntry[];
  /** Done objectives, the latest first. */
  readonly done: readonly ObjectiveEntry[];
  readonly tales: readonly TaleEntry[];
  readonly talesFound: number;
  /** Notes, the latest first. */
  readonly notes: readonly NoteEntry[];
};

const OPTIONAL = new Set(OBJECTIVES.filter((o) => o.optional).map((o) => o.id));
const objectiveTexts = en.journal.objectives as Readonly<
  Record<string, { readonly title: string; readonly detail: string }>
>;
const taleTexts = en.journal.tales as Readonly<
  Record<string, { readonly teller: string; readonly title: string }>
>;
const noteTexts = en.journal.notes as Readonly<Record<string, string>>;

function objectiveEntry(id: string): ObjectiveEntry {
  const text = objectiveTexts[id];
  return {
    id,
    title: text?.title ?? id,
    detail: text?.detail ?? '',
    optional: OPTIONAL.has(id),
  };
}

/**
 * What the diary shows (pure, P15.1): objectives open and done in the order they opened (newest
 * first; the optional after the story's), the 25 tales by number with the found ones named, the
 * notes newest first. Unknown ids (content removed since a save) show their id, never crash.
 */
export function journalView(journal: JournalState, tales: readonly string[]): JournalView {
  const order = [...journal.opened].reverse();
  const now: ObjectiveEntry[] = [];
  const later: ObjectiveEntry[] = [];
  const done: ObjectiveEntry[] = [];
  for (const id of order) {
    const st = journal.objectives[id];
    if (st === 'done') done.push(objectiveEntry(id));
    else if (st === 'active') (OPTIONAL.has(id) ? later : now).push(objectiveEntry(id));
  }
  const found = new Set(tales);
  return {
    now: [...now, ...later],
    done,
    tales: TALES.map((t) => {
      const text = taleTexts[t.id];
      return {
        id: t.id,
        number: t.number,
        found: found.has(t.id),
        teller: text?.teller ?? t.id,
        title: text?.title ?? t.id,
      };
    }),
    talesFound: TALES.filter((t) => found.has(t.id)).length,
    notes: [...journal.notes].reverse().map((id) => ({ id, text: noteTexts[id] ?? id })),
  };
}

/** The tab after `tab` going `dir` (wrapping). */
export function stepTab(tab: JournalTab, dir: 1 | -1): JournalTab {
  const i = JOURNAL_TABS.indexOf(tab);
  return JOURNAL_TABS[(i + dir + JOURNAL_TABS.length) % JOURNAL_TABS.length] ?? 'objectives';
}
