import { itemDef, itemSlug } from '@content/items/items';
import type { ItemId } from '@content/schemas/item.schema';
import { en } from '@content/strings/en';
import { EXAMINE_TUNING } from '@content/tuning/examine';
import { applyOverlayAction } from '@game/stores/overlay.store';
import type { PlayStores } from '@game/stores/play-stores';
import type { PointerEvent, ReactElement, WheelEvent } from 'react';
import { useEffect, useRef } from 'react';
import { useStore } from 'zustand';
import styles from './ExaminePanel.module.css';

export type ExaminePanelProps = { readonly play: PlayStores };

/** One key press or pad step turns this far. */
const STEP_RAD = 0.18;
const T = EXAMINE_TUNING;

const itemText = (id: ItemId): { name: string; description: string } =>
  (en.items as Record<string, { name: string; description: string }>)[itemSlug(id)] ?? {
    name: id,
    description: '',
  };

/**
 * The examine view's DOM (P11.5): the item drawn in the canvas behind is turned by dragging, the
 * arrow keys or a pad's d-pad, and brought closer by the wheel, + / − or the pad's A / X, all
 * through `play.ports.examine`. Its name (and नाम), description, the details found on it, a hint
 * and a button to put it back (Esc too: the pause controls).
 */
export function ExaminePanel({ play }: ExaminePanelProps): ReactElement | null {
  const item = useStore(play.examine, (s) => s.item);
  const found = useStore(play.examine, (s) => s.found);
  const open = useStore(play.overlay, (s) => s.open?.id === 'examine');
  const drag = useRef<{ x: number; y: number } | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent): void => {
      const c = play.ports.examine;
      if (!c) return;
      const k = event.key;
      if (k === 'ArrowLeft') c.turnBy(-STEP_RAD, 0);
      else if (k === 'ArrowRight') c.turnBy(STEP_RAD, 0);
      else if (k === 'ArrowUp') c.turnBy(0, -STEP_RAD);
      else if (k === 'ArrowDown') c.turnBy(0, STEP_RAD);
      else if (k === '+' || k === '=') c.zoomBy(T.zoomPerNotch);
      else if (k === '-' || k === '_') c.zoomBy(1 / T.zoomPerNotch);
      else if (k === 'r' || k === 'R') c.reset();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    // A pad's buttons, as the overlay controls publish them.
    const unsubscribe = play.overlay.subscribe((next, prev) => {
      if (next.nav.seq === prev.nav.seq) return;
      const c = play.ports.examine;
      const dir = next.nav.dir;
      if (!c || !dir) return;
      if (dir === 'left') c.turnBy(-STEP_RAD, 0);
      else if (dir === 'right') c.turnBy(STEP_RAD, 0);
      else if (dir === 'up') c.turnBy(0, -STEP_RAD);
      else if (dir === 'down') c.turnBy(0, STEP_RAD);
      else if (dir === 'confirm') c.zoomBy(T.zoomPerNotch);
      else if (dir === 'alt') c.zoomBy(1 / T.zoomPerNotch);
      else if (dir === 'back') applyOverlayAction(play.overlay, 'escape');
    });
    return () => {
      window.removeEventListener('keydown', onKey);
      unsubscribe();
    };
  }, [open, play]);

  if (!open || !item) return null;
  const def = itemDef(item);
  const text = itemText(item);
  const slug = itemSlug(item);
  const details = en.examine.details as Record<string, string>;

  const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    drag.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    const d = drag.current;
    if (!d) return;
    play.ports.examine?.turnBy(
      (event.clientX - d.x) * T.turnRadPerPx,
      (event.clientY - d.y) * T.turnRadPerPx,
    );
    drag.current = { x: event.clientX, y: event.clientY };
  };
  const onPointerUp = (): void => {
    drag.current = null;
  };
  const onWheel = (event: WheelEvent<HTMLDivElement>): void => {
    if (event.deltaY !== 0) {
      play.ports.examine?.zoomBy(event.deltaY < 0 ? T.zoomPerNotch : 1 / T.zoomPerNotch);
    }
  };

  return (
    <div className={styles.examine} role="dialog" aria-label={text.name} data-testid="examine">
      <div
        className={styles.surface}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
        aria-hidden="true"
      />
      <section className={styles.card}>
        <h2 className={styles.name}>
          {text.name}
          <span className={styles.nameHi} lang="hi">
            {def.nameHi}
          </span>
        </h2>
        <p className={styles.description}>{text.description}</p>
        <div aria-live="polite" data-testid="examine-found">
          {found.map((id) => (
            <p key={id} className={styles.found}>
              {details[`${slug}-${id}`] ?? ''}
            </p>
          ))}
        </div>
      </section>
      <p className={styles.hint}>{en.examine.hint}</p>
      <button
        ref={closeRef}
        type="button"
        className={styles.close}
        onClick={() => applyOverlayAction(play.overlay, 'escape')}
      >
        {en.examine.close}
      </button>
    </div>
  );
}
