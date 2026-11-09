import type { ReactElement } from 'react';
import { useId } from 'react';
import styles from './SettingsFields.module.css';
import menu from './SettingsMenu.module.css';

export type ActionFieldProps = {
  readonly label: string;
  readonly hint?: string;
  readonly action: string;
  readonly disabled?: boolean;
  readonly onClick: () => void;
};

/** A row whose control is a one-off action ("Measure again"). */
export function ActionField({
  label,
  hint,
  action,
  disabled = false,
  onClick,
}: ActionFieldProps): ReactElement {
  const id = useId();
  return (
    <div className={styles.row} data-nav-row="">
      <span className={styles.label} id={`${id}-label`}>
        {label}
      </span>
      <div className={styles.control}>
        <button
          type="button"
          className={menu.button}
          disabled={disabled}
          aria-describedby={`${id}-label${hint ? ` ${id}-hint` : ''}`}
          onClick={onClick}
        >
          {action}
        </button>
      </div>
      {hint && (
        <p className={styles.hint} id={`${id}-hint`}>
          {hint}
        </p>
      )}
    </div>
  );
}
