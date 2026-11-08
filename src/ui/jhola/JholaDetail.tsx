import type { ItemId } from '@content/schemas/item.schema';
import { en } from '@content/strings/en';
import type { ReactElement } from 'react';
import styles from './Jhola.module.css';
import type { Cell } from './jhola-model';
import { cellDetail, fill, itemDefOf, itemText } from './jhola-model';

/** What came of the last action, for the live region. */
export type JholaMessage = { readonly text: string; readonly seq: number; readonly quiet: boolean };

/** Which hints the actions show: the keyboard's keys or a gamepad's buttons. */
export type HintDevice = 'keys' | 'pad';

export type JholaDetailProps = {
  /** The selected cell (null before anything is). */
  readonly cell: Cell | null;
  /** The first item of a combine in progress, or null. */
  readonly combining: ItemId | null;
  readonly letters: number;
  readonly hints: HintDevice;
  /**
   * The latest outcome (`seq` makes the same words twice a new announcement); `quiet` ones are
   * for screen readers only (what's already written on the cloth).
   */
  readonly message: JholaMessage | null;
  readonly onUse: () => void;
  readonly onCombine: () => void;
  readonly onExamine: () => void;
  readonly onLetters: () => void;
};

const K = en.jhola.keys;

/**
 * A key or pad button beside an action. Shown, not read: each button is named by its
 * `aria-label` and gives its key in `aria-keyshortcuts`.
 */
function Hint({
  keys,
  pad,
  device,
}: {
  keys: string;
  pad?: string;
  device: HintDevice;
}): ReactElement | null {
  const label = device === 'pad' ? pad : keys;
  if (!label) return null;
  return <kbd className={device === 'pad' ? styles.padKey : styles.key}>{label}</kbd>;
}

/**
 * The selected thing up close (P11.4): its English name with its Devanagari name under it, its
 * description, how much is left, and what can be done with it: Use, Combine (then a second item;
 * the cloth's hem says so), Examine, and the letters folder. Below, a polite live region says what
 * came of the last action.
 */
export function JholaDetail({
  cell,
  combining,
  letters,
  hints,
  message,
  onUse,
  onCombine,
  onExamine,
  onLetters,
}: JholaDetailProps): ReactElement {
  const A = en.jhola.actions;
  const item = cell?.item ?? null;
  const def = item ? itemDefOf(item) : null;
  const text = item ? itemText(item) : null;
  return (
    <section className={styles.detail} aria-labelledby="jhola-detail-name">
      <h2 id="jhola-detail-name" className={styles.name}>
        {text?.name ?? en.jhola.slot.empty}
        {def && (
          <span className={styles.nameHi} lang="hi">
            {def.nameHi}
          </span>
        )}
      </h2>
      <p className={styles.description}>
        {text?.description ?? (cell ? en.jhola.detail.empty : en.jhola.detail.nothing)}
      </p>
      {cell?.item && <p className={styles.meta}>{cellDetail(cell)}</p>}
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.action}
          data-nav=""
          disabled={!item}
          aria-label={A.use}
          aria-keyshortcuts="Enter"
          onClick={onUse}
        >
          {A.use}
          <Hint keys={K.use} pad={K.padUse} device={hints} />
        </button>
        <button
          type="button"
          className={styles.action}
          data-nav=""
          disabled={!item}
          aria-pressed={combining !== null}
          aria-label={A.combine}
          aria-keyshortcuts="C"
          onClick={onCombine}
        >
          {combining ? A.cancel : A.combine}
          <Hint keys={combining ? K.cancel : K.combine} device={hints} />
        </button>
        <button
          type="button"
          className={styles.action}
          data-nav=""
          disabled={!item}
          aria-label={A.examine}
          aria-keyshortcuts="E"
          onClick={onExamine}
        >
          {A.examine}
          <Hint keys={K.examine} pad={K.padExamine} device={hints} />
        </button>
        <button
          type="button"
          className={styles.action}
          data-nav=""
          aria-label={fill(A.lettersCount, { count: letters })}
          aria-keyshortcuts="L"
          onClick={onLetters}
        >
          {fill(A.lettersCount, { count: letters })}
          <Hint keys={K.letters} device={hints} />
        </button>
      </div>
      <div className={styles.message} role="status" aria-live="polite" data-testid="jhola-message">
        {message && (
          <p key={message.seq} className={message.quiet ? styles.srOnly : undefined}>
            {message.text}
          </p>
        )}
      </div>
    </section>
  );
}
