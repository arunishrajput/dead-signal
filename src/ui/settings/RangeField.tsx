import type { ReactElement } from 'react';
import { useId } from 'react';
import styles from './SettingsFields.module.css';
import { fillPercent } from './settings-model';

export type RangeFieldProps = {
  readonly label: string;
  readonly hint?: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  /** How far a pad's d-pad moves it a press (default: `step`). */
  readonly padStep?: number;
  readonly value: number;
  /** The readout beside it, also what screen readers say ("80 %", "75°"). */
  readonly display: string;
  readonly onChange: (value: number) => void;
};

/** A slider row with its readout. Arrow keys step it natively; a pad's d-pad by `padStep`. */
export function RangeField({
  label,
  hint,
  min,
  max,
  step,
  padStep,
  value,
  display,
  onChange,
}: RangeFieldProps): ReactElement {
  const id = useId();
  return (
    <div className={styles.row} data-nav-row="">
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <div className={styles.control}>
        <input
          id={id}
          type="range"
          className={styles.range}
          min={min}
          max={max}
          step={step}
          value={value}
          data-pad-step={padStep}
          aria-valuetext={display}
          aria-describedby={hint ? `${id}-hint` : undefined}
          style={{ backgroundSize: `${fillPercent(value, min, max)} 3px, 100% 1px` }}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <output className={styles.value} htmlFor={id}>
          {display}
        </output>
      </div>
      {hint && (
        <p className={styles.hint} id={`${id}-hint`}>
          {hint}
        </p>
      )}
    </div>
  );
}
