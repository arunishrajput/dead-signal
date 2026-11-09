import type { ReactElement, ReactNode } from 'react';
import { useId } from 'react';
import styles from './SettingsFields.module.css';

export type SelectFieldProps<T extends string> = {
  readonly label: string;
  readonly hint?: string;
  readonly value: T;
  readonly options: readonly T[];
  readonly labels: Readonly<Record<T, string>>;
  /** An option's language, where it isn't the page's (the Hindi language option). */
  readonly optionLang?: Partial<Readonly<Record<T, string>>>;
  readonly onChange: (value: T) => void;
  /** Shown under the hint (the quality row's "Applying…" live region). */
  readonly children?: ReactNode;
};

/** A choice among a few: a native select (Left/Right or a pad's d-pad step through it). */
export function SelectField<T extends string>({
  label,
  hint,
  value,
  options,
  labels,
  optionLang,
  onChange,
  children,
}: SelectFieldProps<T>): ReactElement {
  const id = useId();
  return (
    <div className={styles.row} data-nav-row="">
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <div className={styles.control}>
        <select
          id={id}
          className={styles.select}
          value={value}
          aria-describedby={hint ? `${id}-hint` : undefined}
          onChange={(e) => {
            const next = options.find((o) => o === e.target.value);
            if (next !== undefined) onChange(next);
          }}
        >
          {options.map((o) => (
            <option key={o} value={o} lang={optionLang?.[o]}>
              {labels[o]}
            </option>
          ))}
        </select>
      </div>
      {hint && (
        <p className={styles.hint} id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {children}
    </div>
  );
}
