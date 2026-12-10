import { en } from '@content/strings/en';
import type { SaveSlotId } from '@content/tuning/save';
import { isSaveSlotId } from '@content/tuning/save';
import type { SaveManager, SaveSummary } from '@engine/save/manager';
import type { FlowStore } from '@game/stores/flow.store';
import type { SettingsStore } from '@game/stores/settings.store';
import type { DialStation } from '@ui/menu/DialMenu';
import { DialMenu } from '@ui/menu/DialMenu';
import { useReduceMotion } from '@ui/menu/use-reduce-motion';
import { SlotList } from '@ui/saves/SlotList';
import { Radio } from '@ui/title/Radio';
import { TitleScene } from '@ui/title/TitleScene';
import titleStyles from '@ui/title/TitleScreen.module.css';
import type { TuningStatic } from '@ui/title/title-audio';
import { createTuningStatic } from '@ui/title/title-audio';
import type { ReactElement } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { UpdateHandle } from '../service-worker';

export type TitleScreenProps = {
  readonly flow: FlowStore;
  /** The slot list (`list()`); loading itself goes through the flow (`loadGame`). */
  readonly saves: SaveManager;
  readonly settings: SettingsStore;
  /** Why the last load came back here (a damaged or empty save), shown until dismissed. */
  readonly notice: string | null;
  readonly onDismissNotice: () => void;
  /** A new version waiting to take over (P19.4), offered when no notice is up. */
  readonly update?: UpdateHandle | null;
  readonly onDismissUpdate?: () => void;
};

/** The latest readable save, for Continue. */
export function latestSave(list: readonly SaveSummary[]): SaveSummary | null {
  let best: SaveSummary | null = null;
  for (const s of list) {
    if (s.status === 'ok' && (best?.status !== 'ok' || s.savedAt > best.savedAt)) best = s;
  }
  return best;
}

/** How long the title waits for the save list before showing the dial without it (ms). */
const LIST_WAIT_MS = 1500;

type StationId = 'new-game' | 'continue' | 'load' | 'settings' | 'credits';

/** The dial, or the slot list over the window (Load). */
type View = 'dial' | 'load';

/**
 * The title (GDD §11, P12.5): a radio on a rainy windowsill at night; tuning its dial chooses
 * New Game, Continue (the latest save), Load, Settings or Credits. The dial appears once the save
 * list is read (a moment), so Continue is right from the start.
 */
export function TitleScreen({
  flow,
  saves,
  settings,
  notice,
  onDismissNotice,
  update = null,
  onDismissUpdate,
}: TitleScreenProps): ReactElement {
  const s = en.title;
  const still = useReduceMotion(settings);
  // Tuning static as the needle crosses stations, at master × sfx (read at each burst).
  const tuningStatic = useRef<TuningStatic | null>(null);
  useEffect(() => {
    const player = createTuningStatic(() => {
      const { master, sfx } = settings.getState().volume;
      return master * sfx;
    });
    tuningStatic.current = player;
    return () => {
      player.dispose();
      tuningStatic.current = null;
    };
  }, [settings]);
  const onTune = useCallback(() => tuningStatic.current?.burst(), []);
  const [list, setList] = useState<readonly SaveSummary[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    // Never leave the title without its menu if storage is slow to answer.
    const fallback = window.setTimeout(() => {
      if (!cancelled) setList((l) => l ?? []);
    }, LIST_WAIT_MS);
    // After any pending quarantine move (a damaged save just read): it lists as gone, not damaged.
    void saves
      .idle()
      .then(() => saves.list())
      .then((l) => {
        if (!cancelled) setList(l);
      });
    return () => {
      cancelled = true;
      window.clearTimeout(fallback);
    };
  }, [saves]);
  const latest = list ? latestSave(list) : null;
  const [view, setView] = useState<View>('dial');
  // Back from the slot list, the needle returns to Load.
  const [returnTo, setReturnTo] = useState<StationId | null>(null);

  const select = useCallback(
    (id: string) => {
      const send = flow.getState().send;
      switch (id as StationId) {
        case 'new-game':
          send('newGame');
          break;
        case 'continue':
          if (latest && isSaveSlotId(latest.slot)) send({ type: 'loadGame', slot: latest.slot });
          break;
        case 'settings':
          send('openSettings');
          break;
        case 'credits':
          send('showCredits');
          break;
        case 'load':
          setView('load');
          break;
      }
    },
    [flow, latest],
  );

  const loadSlot = useCallback(
    (slot: SaveSlotId) => flow.getState().send({ type: 'loadGame', slot }),
    [flow],
  );
  const closeLoad = useCallback(() => {
    setReturnTo('load');
    setView('dial');
  }, []);

  const stations: readonly DialStation[] = [
    { id: 'new-game', label: s.menu.newGame },
    latest
      ? { id: 'continue', label: s.menu.continue }
      : { id: 'continue', label: s.menu.continue, disabled: true, note: s.noSaves },
    { id: 'load', label: s.menu.load },
    { id: 'settings', label: s.menu.settings },
    { id: 'credits', label: s.menu.credits },
  ];

  return (
    <main className={titleStyles.title} data-testid="title-screen">
      <h1 className={titleStyles.hidden}>{en.boot.title}</h1>
      <TitleScene
        still={still}
        wordmark={en.boot.title}
        onSill={
          <Radio>
            {list && view === 'dial' && (
              <DialMenu
                stations={stations}
                onSelect={select}
                onTune={onTune}
                initial={returnTo ?? (latest ? 'continue' : 'new-game')}
                reduceMotion={still}
              />
            )}
          </Radio>
        }
      >
        {view === 'load' && list && (
          <SlotList
            mode="load"
            slots={list}
            onChoose={loadSlot}
            onBack={closeLoad}
            reduceMotion={still}
          />
        )}
        {notice && (
          <div className={titleStyles.notice} role="alert">
            <p>{notice}</p>
            <button type="button" className={titleStyles.noticeButton} onClick={onDismissNotice}>
              {s.dismiss}
            </button>
          </div>
        )}
        {!notice && update && (
          <div className={titleStyles.notice} role="status" data-testid="update-notice">
            <p>{s.update.ready}</p>
            <button type="button" className={titleStyles.noticeButton} onClick={update.apply}>
              {s.update.restart}
            </button>
            <button type="button" className={titleStyles.noticeButton} onClick={onDismissUpdate}>
              {s.update.later}
            </button>
          </div>
        )}
      </TitleScene>
    </main>
  );
}
