import { en } from '@content/strings/en';
import type { ReactElement } from 'react';
import { useId } from 'react';
import styles from './SettingsFields.module.css';

export type ToggleFieldProps = {
  readonly label: string;
  readonly hint?: string;
  readonly checked: boolean;
  readonly disabled?: boolean;
  readonly onChange: (checked: boolean) => void;
};

/** A setting that is on or off: a checkbox row (Space toggles; a pad's A clicks it). */
export function ToggleField({
  label,
  hint,
  checked,
  disabled = false,
  onChange,
}: ToggleFieldProps): ReactElement {
  const id = useId();
  return (
    <div className={styles.row} data-nav-row="">
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <div className={styles.control}>
        <input
          id={id}
          type="checkbox"
          className={styles.check}
          checked={checked}
          disabled={disabled}
          aria-describedby={hint ? `${id}-hint` : undefined}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className={styles.state} aria-hidden="true">
          {checked ? en.settings.on : en.settings.off}
        </span>
      </div>
      {hint && (
        <p className={styles.hint} id={`${id}-hint`}>
          {hint}
        </p>
      )}
    </div>
  );
}
