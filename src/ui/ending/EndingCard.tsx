import type { ReactElement } from 'react';
import { useEffect, useRef } from 'react';
import '../menu/menu-fonts.css';
import styles from './EndingCard.module.css';

/** Long enough to read the epilogue twice; then the credits come by themselves. */
const AUTO_S = 24;

export type EndingCardProps = {
  readonly text: {
    readonly title: string;
    readonly titleHi: string;
    readonly meaning: string;
    readonly epilogue: string;
  };
  readonly continueLabel: string;
  readonly label: string;
  readonly ending: string;
  readonly onDone: () => void;
  readonly reduceMotion: boolean;
};

/**
 * An ending's card (P15.9, GDD §5): black, its Devanagari name over the romanization and meaning,
 * the epilogue in a few lines, Continue (focused; Enter or Esc too) to the credits.
 */
export function EndingCard(props: EndingCardProps): ReactElement {
  const { text, onDone } = props;
  const button = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    button.current?.focus();
    const timer = window.setTimeout(onDone, AUTO_S * 1000);
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      onDone();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [onDone]);
  return (
    <main
      className={styles.card}
      aria-label={props.label}
      data-testid="ending-card"
      data-ending={props.ending}
      data-motion={props.reduceMotion ? 'reduced' : 'full'}
    >
      <h1 className={styles.title} lang="hi">
        {text.titleHi}
      </h1>
      <p className={styles.meaning}>
        {text.title} · {text.meaning}
      </p>
      <p className={styles.epilogue}>{text.epilogue}</p>
      <button ref={button} type="button" className={styles.continue} onClick={onDone}>
        {props.continueLabel}
      </button>
    </main>
  );
}
