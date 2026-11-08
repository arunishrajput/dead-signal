import type { DocumentDef, DocumentId } from '@content/schemas/document.schema';
import { en } from '@content/strings/en';
import type { ReactElement, Ref } from 'react';
import styles from './DocumentReader.module.css';

export type LettersFolderProps = {
  /** The collected documents, in the order they were filed. */
  readonly docs: readonly DocumentDef[];
  /** The entry the keys and the pad act on. */
  readonly selected: DocumentId | null;
  readonly onSelect: (id: DocumentId) => void;
  readonly onOpen: (id: DocumentId) => void;
  readonly listRef: Ref<HTMLUListElement>;
};

/**
 * The letters folder (P11.6): what the player has kept, each slip with its title in the script
 * it was written in and the other under it, how it was made (in words) and its date. The selected
 * slip is marked by its position and a rule, not by colour alone.
 */
export function LettersFolder({
  docs,
  selected,
  onSelect,
  onOpen,
  listRef,
}: LettersFolderProps): ReactElement {
  const t = en.documents;
  return (
    <section className={styles.folder} data-testid="letters-folder" aria-label={t.title}>
      {docs.length === 0 ? (
        <p className={styles.empty}>{t.empty}</p>
      ) : (
        <ul ref={listRef} className={styles.list}>
          {docs.map((d) => {
            const other = d.original === 'hi' ? 'en' : 'hi';
            return (
              <li key={d.id}>
                <button
                  type="button"
                  className={styles.entry}
                  aria-current={d.id === selected ? 'true' : undefined}
                  data-testid="letter-entry"
                  data-id={d.id}
                  onFocus={() => onSelect(d.id)}
                  onClick={() => onOpen(d.id)}
                >
                  <span className={styles.entryTitle} lang={d.original}>
                    {d.title[d.original]}
                  </span>
                  <span className={styles.entryAlt} lang={other}>
                    {d.title[other]}
                  </span>
                  <span className={styles.entryMeta}>
                    {t.styles[d.style]}
                    {d.date ? ` · ${d.date}` : ''}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
