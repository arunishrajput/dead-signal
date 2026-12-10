import type { ChapterDef, ChapterId, FlagDef, FlagValue } from '@content/schemas/narrative.schema';
import { CHAPTER_IDS } from '@content/schemas/narrative.schema';
import { DIRECTOR_PROFILES } from '@content/tuning/director';
import type { DirectorProfile } from '@game/ai/director/director';
import { chapterOfNight } from './chapter';

/** The ending flag (GDD §5): set, the story is in its Epilogue. */
export const ENDING_FLAG = 'flag:ending.reached';

/** The chapter now (P15.4): the clock's night's, or the Epilogue once an ending is reached. */
export function chapterNow(night: number, flag: (key: string) => FlagValue | undefined): ChapterId {
  return flag(ENDING_FLAG) ? 'epilogue' : chapterOfNight(night);
}

/** What a chapter allows the Director: its profile and creature set. */
export function profileFor(def: ChapterDef): DirectorProfile {
  const p = DIRECTOR_PROFILES[def.director];
  return {
    scares: p.scares,
    story: p.story,
    relaxScale: p.relaxScale,
    chudail: def.creatures.includes('chudail'),
    pishach: def.creatures.includes('pishach'),
    nishi: def.creatures.includes('nishi'),
  };
}

/** The chapter after `id` (null after the Epilogue). */
export function nextChapter(id: ChapterId): ChapterId | null {
  return CHAPTER_IDS[CHAPTER_IDS.indexOf(id) + 1] ?? null;
}

/**
 * The flags a skip to `target` writes (P15.4, pure): every earlier chapter's `skips` set, and the
 * target's and later chapters' cleared (to their kind's empty value: false, 0, ''), so a skip
 * backwards undoes what it skips back over.
 */
export function skipFlags(
  chapters: readonly ChapterDef[],
  target: ChapterId,
  kinds: Readonly<Record<string, FlagDef>>,
): { readonly flag: string; readonly value: FlagValue }[] {
  const at = CHAPTER_IDS.indexOf(target);
  const out: { flag: string; value: FlagValue }[] = [];
  for (const c of chapters) {
    const i = CHAPTER_IDS.indexOf(c.id);
    for (const s of c.skips) {
      if (i < at) out.push({ flag: s.flag, value: s.value });
      else {
        const kind = kinds[s.flag]?.kind ?? 'boolean';
        out.push({ flag: s.flag, value: kind === 'number' ? 0 : kind === 'string' ? '' : false });
      }
    }
  }
  return out;
}

/**
 * Where a debug skip to `target` places the player (P18.7, `__DS__.skipTo(id, beat, { place })`):
 * its broadcast's POI, or for a chapter without one the last broadcast before it (the Epilogue's
 * ending scenes play where Night 5's riddle left him). Null before any broadcast (the Prologue).
 */
export function skipPlace(chapters: readonly ChapterDef[], target: ChapterId): string | null {
  const at = CHAPTER_IDS.indexOf(target);
  let poi: string | null = null;
  for (const c of chapters) {
    if (CHAPTER_IDS.indexOf(c.id) <= at && c.broadcast?.poi) poi = c.broadcast.poi;
  }
  return poi;
}

/** Is the point inside the chapter's broadcast area (placed: centre and radius)? */
export function inArea(
  area: { readonly x: number; readonly z: number; readonly r: number } | null,
  x: number,
  z: number,
): boolean {
  return area !== null && Math.hypot(x - area.x, z - area.z) <= area.r;
}
