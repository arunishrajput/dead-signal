import type { ItemId } from '@content/schemas/item.schema';
import { en } from '@content/strings/en';
import { actionBindings } from '@game/input/game-input';
import type { NavDir } from '@game/stores/overlay.store';
import { applyOverlayAction, closeOverlay, openOverlay } from '@game/stores/overlay.store';
import type { PlayStores } from '@game/stores/play-stores';
import type { SettingsStore } from '@game/stores/settings.store';
import type { ReactElement } from 'react';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import styles from './Jhola.module.css';
import { JholaCell } from './JholaCell';
import type { HintDevice, JholaMessage } from './JholaDetail';
import { JholaDetail } from './JholaDetail';
import type { Box, Cell, Direction } from './jhola-model';
import {
  allCells,
  combineMessage,
  fill,
  itemText,
  jholaCells,
  nearestInDirection,
  usedMessage,
} from './jhola-model';

export type JholaPanelProps = {
  readonly play: PlayStores;
  readonly settings: SettingsStore;
  /** Outlives the panel (examine and letters reopen the jhola): the selection to come back to. */
  readonly memory: { key: string | null };
};

const ARROWS: Readonly<Record<string, Direction>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

/** Where the selection starts: the bag's first item, else what's in hand, else the first slot. */
function firstKey(cells: readonly Cell[]): string {
  const bag = cells.find((c) => c.place === 'bag' && c.item);
  return (bag ?? cells.find((c) => c.item) ?? cells[0])?.key ?? 'bag:0';
}

const boxOf = (el: Element): Box => el.getBoundingClientRect();

/**
 * The open jhola (P11.4, GDD §7.10, §11): a cloth laid across the lower screen over the paused
 * world, with the torch and the radio in hand, the bag's 8 pockets, the pouch, and the selected
 * thing up close with its actions. Mouse (hover, click, double click to use), keys (arrows to
 * move, Enter to use, C to combine, E to examine, L for letters) and a gamepad's `nav` (d-pad,
 * A to use, X to examine, B to go back) all work; Tab / I and Esc close it (the overlay controls
 * and the pause controls), except that Esc or B first cancels a combine. Renders on store
 * changes only.
 */
export function JholaPanel({ play, settings, memory }: JholaPanelProps): ReactElement {
  const inv = useStore(play.inventory);
  const icons = useStore(play.icons);
  const reduceMotion = useStore(settings, (s) => s.accessibility.reduceMotion);
  const overrides = useStore(settings, (s) => s.bindings);
  const closeCodes = useMemo(() => actionBindings(overrides, 'inventory'), [overrides]);
  const cells = useMemo(() => jholaCells(inv), [inv]);
  const all = useMemo(() => allCells(cells), [cells]);
  const [selectedKey, setSelectedKey] = useState(() =>
    memory.key && all.some((c) => c.key === memory.key) ? memory.key : firstKey(all),
  );
  // A combine in progress: its first item and the cell it was chosen in.
  const [source, setSource] = useState<{ key: string; item: ItemId } | null>(null);
  const combining = source?.item ?? null;
  const [message, setMessage] = useState<JholaMessage | null>(null);
  const [hints, setHints] = useState<HintDevice>(() =>
    play.interaction.getState().device === 'gamepad' ? 'pad' : 'keys',
  );
  const root = useRef<HTMLDivElement | null>(null);
  const selected = all.find((c) => c.key === selectedKey) ?? all[0] ?? null;

  const say = useCallback((text: string, quiet = false) => {
    setMessage((m) => ({ text, seq: (m?.seq ?? 0) + 1, quiet }));
  }, []);
  const cellOf = useCallback((key: string) => all.find((c) => c.key === key) ?? null, [all]);
  const elementOf = (key: string): HTMLElement | null =>
    root.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`) ?? null;

  const use = useCallback(
    (cell: Cell | null) => {
      const service = play.ports.inventory;
      if (!cell?.item || !service) return;
      const before = play.inventory.getState();
      say(usedMessage(cell.item, service.use(cell.item), before));
    },
    [play, say],
  );
  const combineWith = useCallback(
    (from: ItemId, cell: Cell | null) => {
      const service = play.ports.inventory;
      if (!cell?.item || !service) return;
      if (cell.item === from) {
        say(en.jhola.combineSelf);
        return;
      }
      setSource(null);
      say(combineMessage(from, cell.item, service.combine(from, cell.item)));
    },
    [play, say],
  );
  const startCombine = useCallback(() => {
    if (combining) {
      setSource(null);
      say(fill(en.jhola.combineCancelled, { name: itemText(combining).name.toLowerCase() }));
    } else if (selected?.item) {
      setSource({ key: selected.key, item: selected.item });
      // Read out (quietly: the hem shows it): the prompt on the cloth isn't a live region.
      say(fill(en.jhola.combining, { name: itemText(selected.item).name.toLowerCase() }), true);
    }
  }, [combining, selected, say]);
  const examine = useCallback(() => {
    if (selected?.item) openOverlay(play.overlay, 'examine', selected.item);
  }, [play, selected]);
  const letters = useCallback(() => openOverlay(play.overlay, 'document', null), [play]);

  /** Enter, A, a click: the second item of a combine, else a use (cells only). */
  const activate = useCallback(
    (key: string) => {
      if (combining) combineWith(combining, cellOf(key));
    },
    [combining, combineWith, cellOf],
  );
  const onSelect = useCallback(
    (key: string) => {
      setSelectedKey(key);
      memory.key = key;
    },
    [memory],
  );
  const onUseKey = useCallback((key: string) => use(cellOf(key)), [use, cellOf]);

  /** Moves the focus to the nearest thing on the cloth that way (a cell or an action). */
  const move = (dir: Direction): void => {
    const el = root.current;
    if (!el) return;
    const targets = [...el.querySelectorAll<HTMLElement>('[data-nav]:not(:disabled)')];
    const active = document.activeElement;
    const from =
      active instanceof HTMLElement && targets.includes(active) ? active : elementOf(selectedKey);
    if (!from) return;
    const next = targets[nearestInDirection(boxOf(from), targets.map(boxOf), dir)];
    next?.focus();
  };

  /** Enter or A on whatever has the focus: a button clicks, a cell is chosen or used. */
  const confirm = (): void => {
    const active = document.activeElement;
    if (active instanceof HTMLButtonElement && root.current?.contains(active)) {
      active.click();
      return;
    }
    if (combining) combineWith(combining, selected);
    else use(selected);
  };

  /** Esc or B: a combine is cancelled; otherwise the jhola closes (B; Esc is the app's). */
  const back = (fromPad: boolean): boolean => {
    if (combining) {
      startCombine();
      return true;
    }
    if (fromPad) applyOverlayAction(play.overlay, 'escape');
    return false;
  };

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    // Tab / I (the `inventory` action) close the jhola through the overlay controls: Tab mustn't
    // also move the focus, and nothing else here may take them.
    if (closeCodes.includes(`key:${event.code}`)) {
      if (event.key === 'Tab') event.preventDefault();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    let handled = true;
    const dir = ARROWS[event.key];
    if (dir) move(dir);
    else if (event.key === 'Escape') handled = back(false);
    else if (event.repeat) handled = false;
    else if (event.key === 'Enter') {
      // A focused button clicks itself.
      const active = document.activeElement;
      if (active instanceof HTMLButtonElement && root.current?.contains(active)) return;
      confirm();
    } else if (event.code === 'KeyC') startCombine();
    else if (event.code === 'KeyE') examine();
    else if (event.code === 'KeyL') letters();
    else handled = false;
    if (!handled) return;
    setHints('keys');
    // Taken here: neither the game's input nor the pause controls (Esc) hear it.
    event.preventDefault();
    event.stopPropagation();
  });

  const onNav = useEffectEvent((dir: NavDir) => {
    setHints('pad');
    if (dir === 'confirm') confirm();
    else if (dir === 'back') back(true);
    else if (dir === 'alt') examine();
    else move(dir);
  });

  useEffect(() => {
    // Capture, on the window: before the pause controls' Esc and the game's input.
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

  // The selection takes the focus when the jhola opens (and comes back from examine).
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    elementOf(selectedKey)?.focus();
  });

  const cell = (c: Cell): ReactElement => (
    <JholaCell
      key={c.key}
      cell={c}
      icon={c.item ? icons[c.item] : undefined}
      selected={c.key === selected?.key}
      source={c.key === source?.key}
      onSelect={onSelect}
      onActivate={activate}
      onUse={onUseKey}
    />
  );
  const S = en.jhola.sections;

  return (
    <div
      ref={root}
      className={styles.jhola}
      role="dialog"
      aria-modal="true"
      aria-label={en.jhola.label}
      data-testid="jhola"
      data-motion={reduceMotion ? 'reduced' : 'full'}
    >
      <div className={styles.cloth}>
        <div className={styles.things} role="listbox" aria-label={en.jhola.listLabel}>
          {/* biome-ignore lint/a11y/useSemanticElements: a listbox's groups are role="group" (a fieldset is a form's) */}
          <div className={styles.section} role="group" aria-labelledby="jhola-hand">
            {/* Names the group (aria-labelledby); hidden itself: a listbox holds options. */}
            <p id="jhola-hand" className={styles.heading} aria-hidden="true">
              {S.hand}
              <span lang="hi">{S.handHi}</span>
            </p>
            <div className={styles.hand}>{cells.hand.map(cell)}</div>
          </div>
          {/* biome-ignore lint/a11y/useSemanticElements: a listbox's groups are role="group" (a fieldset is a form's) */}
          <div className={styles.section} role="group" aria-labelledby="jhola-bag">
            {/* Names the group (aria-labelledby); hidden itself: a listbox holds options. */}
            <p id="jhola-bag" className={styles.heading} aria-hidden="true">
              {S.bag}
              <span lang="hi">{S.bagHi}</span>
            </p>
            <div className={styles.bag}>{cells.bag.map(cell)}</div>
          </div>
          {/* biome-ignore lint/a11y/useSemanticElements: a listbox's groups are role="group" (a fieldset is a form's) */}
          <div className={styles.section} role="group" aria-labelledby="jhola-pouch">
            {/* Names the group (aria-labelledby); hidden itself: a listbox holds options. */}
            <p id="jhola-pouch" className={styles.heading} aria-hidden="true">
              {S.pouch}
              <span lang="hi">{S.pouchHi}</span>
            </p>
            <div className={styles.pouch}>
              {cells.pouch.length > 0 ? (
                cells.pouch.map(cell)
              ) : (
                <p className={styles.none}>{en.jhola.slot.pouchEmpty}</p>
              )}
            </div>
          </div>
        </div>
        <JholaDetail
          cell={selected}
          combining={combining}
          letters={inv.letters.length}
          hints={hints}
          message={message}
          onUse={() => use(selected)}
          onCombine={startCombine}
          onExamine={examine}
          onLetters={letters}
        />
        <div className={styles.footer}>
          {combining ? (
            <p className={styles.prompt}>
              <span className={styles.promptTitle}>
                {fill(en.jhola.combining, { name: itemText(combining).name.toLowerCase() })}
              </span>
              {en.jhola.combiningHint}
            </p>
          ) : (
            <p className={styles.hint}>{hints === 'pad' ? en.jhola.hintPad : en.jhola.hint}</p>
          )}
          <button
            type="button"
            className={styles.close}
            data-nav=""
            aria-label={en.jhola.actions.close}
            aria-keyshortcuts="Tab"
            onClick={() => closeOverlay(play.overlay)}
          >
            {en.jhola.actions.close}
            <kbd className={hints === 'pad' ? styles.padKey : styles.key}>
              {hints === 'pad' ? en.jhola.keys.padBack : en.jhola.keys.close}
            </kbd>
          </button>
        </div>
      </div>
    </div>
  );
}
