import type { ChapterId } from '@content/schemas/narrative.schema';

/**
 * The chapter a night belongs to (P15.1; P15.4's chapter manager): night 0 is the Prologue's,
 * nights 1–5 the chapters'; past night 5 is the Epilogue.
 */
export function chapterOfNight(night: number): ChapterId {
  if (night <= 0) return 'prologue';
  if (night >= 6) return 'epilogue';
  return `n${night}` as ChapterId;
}
