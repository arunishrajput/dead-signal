import type { ActionId } from '@content/input/bindings';
import { en } from '@content/strings/en';
import type { SettingsStore } from '@game/stores/settings.store';
import type { ReactElement } from 'react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AccessibilitySection } from './AccessibilitySection';
import { AudioSection } from './AudioSection';
import { ControlsSection } from './ControlsSection';
import { GraphicsSection } from './GraphicsSection';
import { LanguageSection } from './LanguageSection';
import { activate, adjust, horizontalTarget, isAdjustable, verticalTarget } from './menu-focus';
import type { NavAction } from './menu-nav';
import styles from './SettingsMenu.module.css';
import type { SectionId } from './settings-model';
import { SECTIONS, stepSection } from './settings-model';
import { useHeavyApply } from './useHeavyApply';
import { usePadNav } from './usePadNav';

export type SettingsMenuProps = {
  readonly settings: SettingsStore;
  /** Opened from the pause menu: the paused game shows through (FOV and tier changes behind). */
  readonly inGame: boolean;
  readonly onClose: () => void;
};

const ARROWS: Readonly<Record<string, NavAction>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

/**
 * The settings menu (P12.6, GDD §11, PRD §6.5): a radio-repair shop's service card with a side
 * index of sections. Every control writes the settings store at once (it persists itself, P12.3),
 * so every change applies live. Keyboard-first: Tab or the arrows move, Esc goes back; a pad's
 * d-pad, A, B and shoulders do the same. A rebind capture takes over the keys while it waits.
 */
export function SettingsMenu({ settings, inGame, onClose }: SettingsMenuProps): ReactElement {
  const s = en.settings;
  const id = useId();
  const [section, setSection] = useState<SectionId>('graphics');
  const [confirming, setConfirming] = useState(false);
  const [capturing, setCapturing] = useState<ActionId | null>(null);
  const card = useRef<HTMLElement | null>(null);
  const tabs = useRef<Partial<Record<SectionId, HTMLButtonElement | null>>>({});
  const resetButton = useRef<HTMLButtonElement | null>(null);
  const keepButton = useRef<HTMLButtonElement | null>(null);
  const heavy = useHeavyApply();

  const showSection = useCallback((next: SectionId) => {
    setSection(next);
    // Focus follows on the next commit, when the tab exists with its new tabIndex.
    requestAnimationFrame(() => tabs.current[next]?.focus());
  }, []);

  // Esc or B: out of the confirm step first, then out of the menu.
  const back = useCallback(() => {
    if (confirming) {
      setConfirming(false);
      requestAnimationFrame(() => resetButton.current?.focus());
    } else onClose();
  }, [confirming, onClose]);

  const navigate = useCallback(
    (action: NavAction, fromPad: boolean): boolean => {
      const root = card.current;
      if (!root) return false;
      const focused = document.activeElement;
      const onTab = focused instanceof HTMLElement && focused.getAttribute('role') === 'tab';
      const focus = (el: HTMLElement | null | undefined): boolean => {
        if (!el) return false;
        el.focus();
        return true;
      };
      switch (action) {
        case 'back':
          back();
          return true;
        case 'prevSection':
        case 'nextSection':
          showSection(stepSection(section, action === 'prevSection' ? -1 : 1));
          return true;
        case 'confirm':
          activate(focused);
          return true;
        case 'up':
        case 'down': {
          const step = action === 'up' ? -1 : 1;
          if (onTab) {
            const at = SECTIONS.indexOf(section);
            const next = SECTIONS[at + step];
            if (next) showSection(next);
            return true;
          }
          return focus(verticalTarget(root, focused, step)) || true;
        }
        case 'left':
        case 'right': {
          const step = action === 'left' ? -1 : 1;
          if (onTab) return step > 0 ? focus(verticalTarget(root, null, 1)) : true;
          if (isAdjustable(focused)) {
            // Keys move a slider natively; a pad (and a select either way) steps it here.
            if (!fromPad && focused instanceof HTMLInputElement) return false;
            adjust(focused, step);
            return true;
          }
          return (
            focus(horizontalTarget(root, focused, step)) ||
            (step < 0 && focus(tabs.current[section])) ||
            true
          );
        }
      }
    },
    [back, section, showSection],
  );

  // Keys at the window, in the capture phase: Esc must close the menu before the pause controls
  // (which listen on the window too) see it and resume the game behind. A rebind capture owns
  // every key while it waits.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (capturing) return;
      if (event.code === 'Escape' || event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) back();
        return;
      }
      const action = ARROWS[event.key];
      if (!action || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target;
      const inside =
        target === document.body || (target instanceof Node && !!card.current?.contains(target));
      if (inside && navigate(action, false)) event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [capturing, back, navigate]);

  const padSeen = usePadNav(capturing === null, navigate);

  // The first section's tab takes focus on open, so the keys work at once.
  useEffect(() => {
    tabs.current.graphics?.focus();
  }, []);

  useEffect(() => {
    if (confirming) keepButton.current?.focus();
  }, [confirming]);

  const resetAll = (): void => {
    setConfirming(false);
    heavy.run(() => settings.getState().reset());
    requestAnimationFrame(() => resetButton.current?.focus());
  };

  const tabId = (k: SectionId): string => `${id}-tab-${k}`;
  const panelId = `${id}-panel`;
  return (
    <main
      className={`${styles.screen} ${inGame ? styles.inGame : ''}`}
      data-testid="settings-screen"
      data-section={section}
    >
      <section className={styles.card} ref={card} aria-labelledby={`${id}-title`}>
        <header className={styles.head}>
          <p className={styles.shop}>{s.card.shop}</p>
          <h1 className={styles.title} id={`${id}-title`}>
            <span className={styles.stamp}>{s.title}</span>
          </h1>
          <p className={styles.form}>{s.card.form}</p>
          <p className={styles.keys}>{padSeen ? s.card.pad : s.card.keys}</p>
        </header>
        <div className={styles.body}>
          <div
            className={styles.index}
            role="tablist"
            aria-orientation="vertical"
            aria-labelledby={`${id}-title`}
          >
            {SECTIONS.map((k, i) => (
              <button
                key={k}
                ref={(el) => {
                  tabs.current[k] = el;
                }}
                type="button"
                role="tab"
                id={tabId(k)}
                aria-selected={section === k}
                aria-controls={panelId}
                tabIndex={section === k ? 0 : -1}
                className={styles.tab}
                onClick={() => showSection(k)}
              >
                <span className={styles.tabNo} aria-hidden="true">
                  {String(i + 1).padStart(2, '0')}
                </span>
                {s.sections[k]}
              </button>
            ))}
          </div>
          <div
            className={styles.panel}
            role="tabpanel"
            id={panelId}
            aria-labelledby={tabId(section)}
          >
            <h2 className={styles.sectionTitle}>{s.sections[section]}</h2>
            {section === 'graphics' && <GraphicsSection settings={settings} heavy={heavy} />}
            {section === 'audio' && <AudioSection settings={settings} />}
            {section === 'controls' && (
              <ControlsSection settings={settings} capturing={capturing} onCapture={setCapturing} />
            )}
            {section === 'accessibility' && <AccessibilitySection settings={settings} />}
            {section === 'language' && <LanguageSection settings={settings} />}
          </div>
        </div>
        <footer className={styles.foot} data-nav-row="">
          <button type="button" className={styles.button} onClick={onClose}>
            {s.back}
          </button>
          {confirming ? (
            <div className={styles.confirm}>
              <span id={`${id}-confirm`} className={styles.confirmText}>
                {s.reset.confirm}
              </span>
              <button
                type="button"
                className={styles.danger}
                onClick={resetAll}
                aria-describedby={`${id}-confirm`}
              >
                {s.reset.yes}
              </button>
              <button
                type="button"
                className={styles.button}
                ref={keepButton}
                aria-describedby={`${id}-confirm`}
                onClick={() => {
                  setConfirming(false);
                  requestAnimationFrame(() => resetButton.current?.focus());
                }}
              >
                {s.reset.no}
              </button>
            </div>
          ) : (
            <button
              type="button"
              className={styles.button}
              ref={resetButton}
              onClick={() => setConfirming(true)}
            >
              {s.reset.all}
            </button>
          )}
        </footer>
      </section>
    </main>
  );
}
