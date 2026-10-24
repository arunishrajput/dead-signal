import { DEFAULT_LEVEL, LEVELS } from '@content/levels/levels';
import type { LevelDef } from '@content/schemas/level.schema';

export type ResolvedLevel = {
  readonly level: LevelDef;
  /** Set when the flag named no known level (the default is used instead). */
  readonly warning: string | null;
};

/** The level for `?level=`: a full id (`level:greybox`) or its short name (`greybox`). */
export function resolveLevel(flag: string | undefined): ResolvedLevel {
  if (flag === undefined) return { level: DEFAULT_LEVEL, warning: null };
  const id = flag.startsWith('level:') ? flag : `level:${flag}`;
  const level = LEVELS[id];
  if (level) return { level, warning: null };
  return {
    level: DEFAULT_LEVEL,
    warning: `?level=${flag} is not a known level; using ${DEFAULT_LEVEL.id}`,
  };
}
