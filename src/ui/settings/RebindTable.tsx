import type { ActionId } from '@content/input/bindings';
import { ACTIONS, MAX_BINDINGS_PER_ACTION } from '@content/input/bindings';
import { en } from '@content/strings/en';
import type { InputCode } from '@engine/input';
import type { ReactElement } from 'react';
import { useCallback, useMemo, useRef } from 'react';
import type { Overrides } from './bindings-model';
import {
  addPatch,
  canAdd,
  codeLabel,
  conflicts,
  effectiveBindings,
  isOverridden,
  isRiskyKey,
  otherUsers,
  removePatch,
  resetAllPatch,
  resetPatch,
} from './bindings-model';
import styles from './RebindTable.module.css';
import menu from './SettingsMenu.module.css';
import { fill } from './settings-model';
import { useBindingCapture } from './useBindingCapture';

export type RebindTableProps = {
  readonly overrides: Overrides;
  readonly capturing: ActionId | null;
  readonly onCapture: (action: ActionId | null) => void;
  readonly onChange: (patch: Overrides) => void;
};

/**
 * Rebinding (GDD §11, ARCHITECTURE §13): every action with its keys, mouse buttons and pad
 * buttons. Add waits for the next input (keys, mouse buttons, the wheel, pad buttons; Esc or
 * Start cancels), × removes one, Reset puts an action back on its defaults. A code bound to two
 * actions is flagged, not refused.
 */
export function RebindTable({
  overrides,
  capturing,
  onCapture,
  onChange,
}: RebindTableProps): ReactElement {
  const s = en.settings.controls;
  const effective = useMemo(() => effectiveBindings(overrides), [overrides]);
  const shared = useMemo(() => conflicts(effective), [effective]);
  const addButtons = useRef<Partial<Record<ActionId, HTMLButtonElement | null>>>({});
  const anyOverride = ACTIONS.some((a) => isOverridden(overrides, a));

  const refocus = useCallback((action: ActionId) => {
    requestAnimationFrame(() => {
      const add = addButtons.current[action];
      if (add && !add.disabled) add.focus();
      else add?.closest('li')?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    });
  }, []);
  const onCode = useCallback(
    (action: ActionId, code: InputCode) => {
      const patch = addPatch(effective, action, code);
      if (patch) onChange(patch);
      onCapture(null);
      refocus(action);
    },
    [effective, onChange, onCapture, refocus],
  );
  const onCancel = useCallback(() => {
    if (capturing) refocus(capturing);
    onCapture(null);
  }, [capturing, onCapture, refocus]);
  useBindingCapture(capturing, onCode, onCancel);

  const name = (a: ActionId): string => s.actions[a];
  return (
    <div className={styles.bindings}>
      <div className={styles.head} data-nav-row="">
        <h3 className={styles.title}>{s.bindings}</h3>
        <button
          type="button"
          className={menu.button}
          disabled={!anyOverride || capturing !== null}
          onClick={() => onChange(resetAllPatch())}
        >
          {s.resetAll}
        </button>
        <p className={styles.hint}>{fill(s.bindingsHint, { max: MAX_BINDINGS_PER_ACTION })}</p>
      </div>
      <p className={styles.live} role="status">
        {capturing ? fill(s.captureFor, { action: name(capturing) }) : ''}
      </p>
      <ul className={styles.list}>
        {ACTIONS.map((action) => {
          const codes = effective[action];
          const waiting = capturing === action;
          const notes: string[] = [];
          for (const code of codes) {
            const others = otherUsers(shared, code, action);
            if (others.length > 0) {
              notes.push(
                fill(s.conflict, { code: codeLabel(code), actions: others.map(name).join(', ') }),
              );
            }
            if (isRiskyKey(code)) notes.push(fill(s.risky, { code: codeLabel(code) }));
          }
          return (
            <li
              key={action}
              className={`${styles.row} ${waiting ? styles.waiting : ''}`}
              data-nav-row=""
              data-action={action}
            >
              <span className={styles.action}>{name(action)}</span>
              <span className={styles.codes}>
                {codes.length === 0 && <span className={styles.unbound}>{s.unbound}</span>}
                {codes.map((code) => {
                  const conflicted = otherUsers(shared, code, action).length > 0;
                  return (
                    <span
                      key={code}
                      className={`${styles.chip} ${conflicted ? styles.conflict : ''}`}
                      data-code={code}
                    >
                      {conflicted && (
                        <span className={styles.flag} aria-hidden="true">
                          ⚠
                        </span>
                      )}
                      {codeLabel(code)}
                      <button
                        type="button"
                        className={styles.remove}
                        aria-label={fill(s.removeLabel, {
                          code: codeLabel(code),
                          action: name(action),
                        })}
                        disabled={capturing !== null}
                        onClick={() => {
                          onChange(removePatch(effective, action, code));
                          refocus(action);
                        }}
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
              </span>
              <span className={styles.buttons}>
                <button
                  type="button"
                  ref={(el) => {
                    addButtons.current[action] = el;
                  }}
                  className={`${menu.button} ${waiting ? styles.listening : ''}`}
                  aria-label={waiting ? undefined : fill(s.addLabel, { action: name(action) })}
                  disabled={!waiting && (capturing !== null || !canAdd(codes))}
                  onClick={() => {
                    if (!waiting) onCapture(action);
                  }}
                >
                  {waiting ? s.capture : s.add}
                </button>
                {waiting ? (
                  <button
                    type="button"
                    className={menu.button}
                    data-capture-cancel=""
                    onClick={onCancel}
                  >
                    {s.cancel}
                  </button>
                ) : (
                  <button
                    type="button"
                    className={menu.button}
                    aria-label={fill(s.resetLabel, { action: name(action) })}
                    disabled={capturing !== null || !isOverridden(overrides, action)}
                    onClick={() => {
                      onChange(resetPatch(action));
                      refocus(action);
                    }}
                  >
                    {s.reset}
                  </button>
                )}
              </span>
              {notes.length > 0 && (
                <span className={styles.notes}>
                  {notes.map((note) => (
                    <span key={note} className={styles.note}>
                      {note}
                    </span>
                  ))}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
