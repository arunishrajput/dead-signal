import type { EndingId } from '@content/narrative/endings';
import { ENDING_IDS } from '@content/narrative/endings';
import { PROGRESS_KEY } from '@content/tuning/save';
import { log } from '@engine/core/log';
import type { SaveStorage } from '@engine/save/types';
import { z } from 'zod';

const saveLog = log.logger('save');

const ProgressSchema = z.object({
  v: z.literal(1),
  /** Every ending reached, in the order first reached. */
  endings: z.array(z.enum(ENDING_IDS)),
  /** New Game+ (GDD §5): any ending reached. */
  ngPlus: z.boolean(),
});
export type Progress = z.output<typeof ProgressSchema>;

export const EMPTY_PROGRESS: Progress = { v: 1, endings: [], ngPlus: false };

/** What the player has finished, across games (P15.9): apart from saves, never quarantined. */
export async function loadProgress(storage: SaveStorage): Promise<Progress> {
  try {
    const parsed = ProgressSchema.safeParse(await storage.get(PROGRESS_KEY));
    return parsed.success ? parsed.data : EMPTY_PROGRESS;
  } catch (error) {
    saveLog.warn('progress unreadable', error);
    return EMPTY_PROGRESS;
  }
}

/** Records an ending (once) and New Game+; returns the progress written. */
export async function recordEnding(storage: SaveStorage, id: EndingId): Promise<Progress> {
  const now = await loadProgress(storage);
  const next: Progress = {
    v: 1,
    endings: now.endings.includes(id) ? now.endings : [...now.endings, id],
    ngPlus: true,
  };
  try {
    await storage.set(PROGRESS_KEY, next);
  } catch (error) {
    saveLog.warn('progress not written', error);
  }
  return next;
}
