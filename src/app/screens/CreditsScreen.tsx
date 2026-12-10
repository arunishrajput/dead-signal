import { en } from '@content/strings/en';
import { useMenuPad } from '@ui/menu/use-menu-pad';
import { useSystemReducedMotion } from '@ui/menu/use-reduce-motion';
import styles from '@ui/title/Credits.module.css';
import type { AssetCredit } from '@ui/title/credits-model';
import { formatVersion, groupCredits, parseCredits, rollSeconds } from '@ui/title/credits-model';
import { TitleScene } from '@ui/title/TitleScene';
import type { CSSProperties, ReactElement } from 'react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

export type CreditsScreenProps = {
  /** Back to the title (also when the credits finish rolling). */
  readonly onDone: () => void;
  /** After the roll, this line alone on black for a while (P15.9: the true ending's sting). */
  readonly postCredits?: string | null;
  /**
   * The Reduce Motion setting (a still, scrollable list instead of the roll). The system's
   * `prefers-reduced-motion` is followed either way.
   */
  readonly reduceMotion?: boolean;
};

/** How long the post-credits line holds, s. */
const POST_CREDITS_S = 8;
/** The roll's speed (CSS px per second): slow enough to read a name as it passes. */
const ROLL_PX_PER_S = 42;
/** In the order the roll shows them. */
const LICENSE_ORDER = ['OFL-1.1', 'CC0', 'ElevenLabs', 'Own'] as const;
/** Written next to `index.html` by the build (`scripts/build/third-party-licenses.ts`, P19.3). */
const LICENSES_FILE = 'third-party-licenses.txt';

type Load =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed' }
  | { readonly kind: 'ready'; readonly assets: readonly AssetCredit[] };

/**
 * The credits (P12.5): the libraries the game runs on, then every third-party asset from
 * `credits.json` grouped by license, rolling slowly up over the rainy window, then back to the
 * title. With Reduce Motion it is a still list to scroll. Esc, Back or pad B returns at any time.
 */
export function CreditsScreen({
  onDone: done,
  reduceMotion = false,
  postCredits = null,
}: CreditsScreenProps): ReactElement {
  // With a post-credits line, the roll's end (or Back) shows it first, then leaves.
  const [sting, setSting] = useState(false);
  const onDone = useCallback(() => {
    if (postCredits && !sting) setSting(true);
    else done();
  }, [postCredits, sting, done]);
  useEffect(() => {
    if (!sting) return;
    const timer = window.setTimeout(done, POST_CREDITS_S * 1000);
    return () => window.clearTimeout(timer);
  }, [sting, done]);
  const s = en.title.credits;
  const still = useSystemReducedMotion() || reduceMotion;
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const roll = useRef<HTMLDivElement | null>(null);
  const list = useRef<HTMLElement | null>(null);
  const back = useRef<HTMLButtonElement | null>(null);
  const [rollStyle, setRollStyle] = useState<CSSProperties | null>(null);
  const titleId = useId();

  useEffect(() => {
    const abort = new AbortController();
    fetch(`${import.meta.env.BASE_URL}credits.json`, { signal: abort.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(
        (raw: unknown) => {
          const assets = parseCredits(raw);
          setLoad(assets ? { kind: 'ready', assets } : { kind: 'failed' });
        },
        () => {
          // Aborted on unmount, or the file is missing: the libraries still show, with a note.
          if (!abort.signal.aborted) setLoad({ kind: 'failed' });
        },
      );
    return () => abort.abort();
  }, []);

  // Once the list is in, time the roll to carry all of it up through the screen.
  useLayoutEffect(() => {
    if (still || load.kind === 'loading') return;
    const content = list.current?.scrollHeight ?? 0;
    const viewport = roll.current?.clientHeight ?? window.innerHeight;
    setRollStyle({
      '--from': `${viewport}px`,
      animationDuration: `${rollSeconds(content, viewport, ROLL_PX_PER_S).toFixed(1)}s`,
    } as CSSProperties);
  }, [still, load.kind]);

  useEffect(() => {
    if (still) list.current?.focus();
    else back.current?.focus();
  }, [still]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      onDone();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDone]);

  useMenuPad(
    useCallback(
      (nav) => {
        if (nav === 'back') onDone();
      },
      [onDone],
    ),
  );

  const groups =
    load.kind === 'ready'
      ? groupCredits(load.assets, s.licenses, LICENSE_ORDER)
      : ([] as ReturnType<typeof groupCredits>);

  return (
    <main className={styles.credits} data-testid="credits-screen">
      {sting && postCredits && (
        <p className={styles.sting} role="status" data-testid="post-credits">
          {postCredits}
        </p>
      )}
      <TitleScene still={still} wordmark={null}>
        <div className={styles.shade} aria-hidden="true" />
        <div className={still ? styles.stillFrame : styles.rollFrame} ref={roll}>
          <section
            ref={list}
            className={
              still
                ? styles.stillList
                : `${styles.rollList} ${rollStyle ? styles.rolling : ''}`.trimEnd()
            }
            style={still ? undefined : (rollStyle ?? undefined)}
            onAnimationEnd={(e) => {
              if (!still && e.target === e.currentTarget) onDone();
            }}
            // A still list scrolls: it takes focus so the keys move it.
            tabIndex={still ? 0 : -1}
            aria-labelledby={titleId}
          >
            <header className={styles.top}>
              <h1 id={titleId} className={styles.game}>
                {s.game}
              </h1>
              <p className={styles.tagline}>{s.tagline}</p>
              <p className={styles.madeBy}>{s.madeBy}</p>
              <p className={styles.version} data-testid="credits-version">
                {s.version.replace('{version}', formatVersion(__APP_VERSION__))}
              </p>
            </header>

            <section className={styles.section}>
              <h2 className={styles.heading}>{s.libraries}</h2>
              <ul className={styles.libraries}>
                {Object.values(s.stack).map((lib) => (
                  <li key={lib.name}>
                    <span className={styles.name}>{lib.name}</span>
                    <span className={styles.by}>
                      {lib.by} · {lib.license}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            {load.kind === 'loading' && <p className={styles.status}>{s.loading}</p>}
            {load.kind === 'failed' && <p className={styles.status}>{s.failed}</p>}
            {groups.map((group) => (
              <section key={group.license} className={styles.section}>
                <h2 className={styles.heading}>{group.heading}</h2>
                <ul className={group.items.length > 8 ? styles.columns : styles.assets}>
                  {group.items.map((item) => (
                    <li key={item.id}>
                      <span className={styles.name}>{item.title}</span>
                      <span className={styles.by}>{item.author}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <section className={styles.section} data-testid="credits-about">
              <h2 className={styles.heading}>{s.about.heading}</h2>
              <p className={styles.about}>{s.about.privacy}</p>
              <p className={styles.about}>
                {s.about.licenses}{' '}
                <a
                  className={styles.link}
                  href={`${import.meta.env.BASE_URL}${LICENSES_FILE}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {s.about.licensesLink}
                </a>
              </p>
            </section>
            {load.kind !== 'loading' && <p className={styles.signOff}>{s.signOff}</p>}
          </section>
        </div>
        <div className={styles.foot}>
          <span className={styles.hint} aria-hidden="true">
            {s.hint}
          </span>
          <button type="button" ref={back} className={styles.back} onClick={onDone}>
            {en.title.back}
          </button>
        </div>
      </TitleScene>
    </main>
  );
}
