import type { CombinationLock } from '../schemas/narrative.schema';
import { CombinationLocksSchema } from '../schemas/narrative.schema';

/**
 * Combination locks (P17.1). The haveli's prayer room (GDD §4 Night 3): the Thakur set its wheels
 * to the year of the vow, the famine year on Hari Singh's plaque in the baithak, १९०२, which
 * Kamini's diary points to ("the year the hill was bought").
 */
export const COMBINATION_LOCKS: readonly CombinationLock[] = CombinationLocksSchema.parse([
  {
    id: 'lock:prayer',
    spot: 'poi:haveli/interactable:combination-lock',
    code: [1, 9, 0, 2],
    numerals: 'devanagari',
    flag: 'flag:n3.prayer-open',
  },
]);

/** The lock a spot opens, if any. */
export function lockForSpot(spotId: string): CombinationLock | undefined {
  return COMBINATION_LOCKS.find((l) => l.spot === spotId);
}

/** Whether wheels reading `digits` open `lock`. */
export function opens(lock: CombinationLock, digits: readonly number[]): boolean {
  return lock.code.length === digits.length && lock.code.every((d, i) => digits[i] === d);
}
