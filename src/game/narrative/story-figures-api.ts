import type { Point } from './actions';

/** The story's still figures (P17.2–P17.5): shown at a point facing a yaw, or hidden (null). */
export type StoryFiguresApi = {
  set(figure: string, at: Point | null, yawDeg: number): void;
  /** The figures shown now (debug). */
  readonly shown: () => readonly string[];
};
