import { en } from '@content/strings/en';
import { isSaveSlotId } from '@content/tuning/save';
import type { SaveManager, SaveSummary } from '@engine/save/manager';
import type { FlowStore } from '@game/stores/flow.store';
import type { SettingsStore } from '@game/stores/settings.store';
import type { ReactElement } from 'react';
import { useEffect, useState } from 'react';
import styles from './Screen.module.css';

export type TitleScreenProps = {
  readonly flow: FlowStore;
  /** The slot list (`list()`); loading itself goes through the flow (`loadGame`). */
  readonly saves: SaveManager;
  readonly settings: SettingsStore;
  /** Why the last load came back here (a damaged or empty save), shown until dismissed. */
  readonly notice: string | null;
  readonly onDismissNotice: () => void;
};

/** The latest readable save, for Continue. */
export function latestSave(list: readonly SaveSummary[]): SaveSummary | null {
  let best: SaveSummary | null = null;
  for (const s of list) {
    if (s.status === 'ok' && (best?.status !== 'ok' || s.savedAt > best.savedAt)) best = s;
  }
  return best;
}

/**
 * The title (placeholder until P12.5's radio on the windowsill): New Game, Continue (the latest
 * save), Settings, Credits. Every option is a button whose name includes its English label.
 */
export function TitleScreen({
  flow,
  saves,
  notice,
  onDismissNotice,
}: TitleScreenProps): ReactElement {
  const s = en.title;
  const [list, setList] = useState<readonly SaveSummary[]>([]);
  useEffect(() => {
    let cancelled = false;
    void saves.list().then((l) => {
      if (!cancelled) setList(l);
    });
    return () => {
      cancelled = true;
    };
  }, [saves]);
  const latest = latestSave(list);
  const send = flow.getState().send;
  const label = (k: keyof typeof s.menu) => `${s.menu[k].hi} · ${s.menu[k].en}`;
  return (
    <main className={styles.screen} data-testid="title-screen">
      <div className={styles.panel}>
        <p className={styles.wordmark}>{en.boot.title}</p>
        {notice && (
          <p role="alert">
            {notice}{' '}
            <button type="button" className={styles.button} onClick={onDismissNotice}>
              {s.dismiss}
            </button>
          </p>
        )}
        {/* biome-ignore lint/a11y/noAutofocus: the title's first option. */}
        <button type="button" className={styles.button} onClick={() => send('newGame')} autoFocus>
          {label('newGame')}
        </button>{' '}
        <button
          type="button"
          className={styles.button}
          disabled={!latest}
          onClick={() => {
            if (latest && isSaveSlotId(latest.slot)) send({ type: 'loadGame', slot: latest.slot });
          }}
        >
          {label('continue')}
        </button>{' '}
        <button type="button" className={styles.button} onClick={() => send('openSettings')}>
          {label('settings')}
        </button>{' '}
        <button type="button" className={styles.button} onClick={() => send('showCredits')}>
          {label('credits')}
        </button>
      </div>
    </main>
  );
}
