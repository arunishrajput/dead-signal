import { en } from '@content/strings/en';
import type { SaveSlotId } from '@content/tuning/save';
import type { SaveSummary } from '@engine/save/manager';
import { closeOverlay } from '@game/stores/overlay.store';
import type { PlayStores } from '@game/stores/play-stores';
import type { SettingsStore } from '@game/stores/settings.store';
import type { ReactElement } from 'react';
import { useCallback, useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { useReduceMotion } from '../menu/use-reduce-motion';
import { SlotList } from '../saves/SlotList';
import { slotLabel } from '../saves/slot-list';
import styles from './ShrineSave.module.css';

/** How long "Saved" stays before the shrine's list closes, ms. */
const SAVED_MS = 1400;

type Phase =
  | { readonly kind: 'choose' }
  | { readonly kind: 'saving' }
  | { readonly kind: 'saved'; readonly slot: SaveSlotId }
  | { readonly kind: 'failed'; readonly error: string };

/**
 * A Deep Sthaan's slot list (P12.4, GDD §7.11): shown while the `shrine` overlay is open (the
 * world paused), the three manual slots in `SlotList`'s save mode; choosing one saves through
 * `play.ports.saves` (the thumbnail is the frame behind this panel), says so, and closes.
 */
export function ShrineSave(props: {
  readonly play: PlayStores;
  readonly settings: SettingsStore;
}): ReactElement | null {
  const shrine = useStore(props.play.overlay, (s) =>
    s.open?.id === 'shrine' ? (s.open.subject ?? '') : null,
  );
  if (shrine === null) return null;
  return <ShrinePanel key={shrine} {...props} />;
}

function ShrinePanel({
  play,
  settings,
}: {
  readonly play: PlayStores;
  readonly settings: SettingsStore;
}): ReactElement | null {
  const s = en.saves.shrine;
  const reduceMotion = useReduceMotion(settings);
  const [slots, setSlots] = useState<readonly SaveSummary[] | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'choose' });
  const close = useCallback(() => closeOverlay(play.overlay), [play]);
  // A meta scare armed in play (P14.3): the slots' flicker, shown in this list once.
  const [flicker] = useState(() => play.meta.getState().slotText);
  useEffect(() => {
    if (flicker !== null) play.meta.setState({ slotText: null });
  }, [flicker, play]);

  useEffect(() => {
    let live = true;
    void play.ports.saves?.list().then((list) => {
      if (live) setSlots(list);
    });
    return () => {
      live = false;
    };
  }, [play]);

  useEffect(() => {
    if (phase.kind !== 'saved') return;
    const timer = setTimeout(close, SAVED_MS);
    return () => clearTimeout(timer);
  }, [phase, close]);

  const choose = useCallback(
    (slot: SaveSlotId) => {
      const port = play.ports.saves;
      if (!port) return;
      setPhase({ kind: 'saving' });
      void port.save(slot).then((result) => {
        setPhase(result.ok ? { kind: 'saved', slot } : { kind: 'failed', error: result.error });
      });
    },
    [play],
  );

  if (slots === null) return null;
  return (
    <div className={styles.root} data-testid="shrine-save">
      {phase.kind === 'choose' ? (
        <SlotList
          mode="save"
          flicker={flicker}
          slots={slots}
          onChoose={choose}
          onBack={close}
          reduceMotion={reduceMotion}
        />
      ) : (
        <div className={styles.status} role="status" aria-live="polite">
          <p>
            {phase.kind === 'saving'
              ? s.saving
              : phase.kind === 'saved'
                ? s.saved.replace('{slot}', slotLabel(phase.slot))
                : s.failed.replace('{error}', phase.error)}
          </p>
          {phase.kind === 'failed' && (
            // biome-ignore lint/a11y/noAutofocus: the only way on from a failed save.
            <button type="button" className={styles.button} onClick={close} autoFocus>
              {s.back}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
