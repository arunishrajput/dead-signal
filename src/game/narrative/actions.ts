import type { StoryAction } from '@content/schemas/narrative.schema';
import { log } from '@engine/core/log';
import type { Narrative } from './narrative';

const storyLog = log.logger('narrative');

/** A point in the world (m). */
export type Point = { readonly x: number; readonly y: number; readonly z: number };

/** What the story's actions reach (P15.2); a missing port logs and skips its actions. */
export type StoryPorts = {
  readonly narrative: Narrative;
  /** A voice line: clean, through the radio, or from a point. */
  playVoice(line: string, options: { readonly radio: boolean; readonly at: Point | null }): void;
  /** Queues a scare with the Director (played at its next tick, budgets aside). */
  queueScare(id: string): void;
  /** A Nishi call (the story's: `third` for the three calls of a story moment). */
  callNishi(options: { readonly voice?: string; readonly third: boolean }): void;
  /** Runs a scripted sequence (P15.3). */
  runSequence(id: string): void;
  /** A POI-relative point in world metres (null: the POI isn't in this level). */
  point(target: {
    readonly poi?: string;
    readonly at: readonly [number, number, number];
  }): Point | null;
};

/** Runs one story action (P15.2). */
export function runStoryAction(action: StoryAction, ports: StoryPorts): void {
  switch (action.do) {
    case 'setFlag':
      ports.narrative.setFlag(action.flag as Parameters<Narrative['setFlag']>[0], action.value);
      return;
    case 'note':
      ports.narrative.addNote(action.note);
      return;
    case 'voice': {
      const at = action.from ? ports.point(action.from) : null;
      if (action.from && !at) storyLog.warn(`${action.line}: its point isn't in this level`);
      ports.playVoice(action.line, { radio: action.radio, at });
      return;
    }
    case 'scare':
      ports.queueScare(action.scare);
      return;
    case 'nishi':
      ports.callNishi({ ...(action.voice ? { voice: action.voice } : {}), third: action.third });
      return;
    case 'sequence':
      ports.runSequence(action.sequence);
      return;
  }
}
