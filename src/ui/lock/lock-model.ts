/**
 * A combination lock's wheels (P17.1), pure: the digit each wheel shows and the wheel in hand.
 * Wheels wrap 9 → 0; the hand stops at the ends.
 */
export type Wheels = { readonly digits: readonly number[]; readonly at: number };

export const DEVANAGARI_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'] as const;

export function initialWheels(count: number): Wheels {
  return { digits: Array.from({ length: count }, () => 0), at: 0 };
}

/** Turns the wheel in hand (or `wheel`) by `step` (wrapping). */
export function turn(w: Wheels, step: number, wheel = w.at): Wheels {
  const digits = w.digits.map((d, i) => (i === wheel ? (((d + step) % 10) + 10) % 10 : d));
  return { digits, at: wheel };
}

/** Moves the hand to the next or previous wheel (stopping at the ends). */
export function select(w: Wheels, dir: 1 | -1): Wheels {
  return { digits: w.digits, at: Math.min(w.digits.length - 1, Math.max(0, w.at + dir)) };
}

/** A digit as the lock's wheels print it. */
export function numeral(digit: number, numerals: string): string {
  return numerals === 'devanagari' ? (DEVANAGARI_DIGITS[digit] ?? String(digit)) : String(digit);
}
