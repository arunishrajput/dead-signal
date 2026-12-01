import type { HintAction, StoryAction } from '@content/schemas/narrative.schema';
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
  /**
   * A Nishi call (the story's: `third` for the three calls of a story moment; `spare`: taking it
   * ends the call without a death).
   */
  callNishi(options: {
    readonly voice?: string;
    readonly third: boolean;
    readonly spare?: boolean;
  }): void;
  /** Collects a tale (a tape, a letter, a reading; P16.1): once, into the register. */
  collectTale(id: string, via: 'tape' | 'letter' | 'world'): void;
  /** Shows a key hint (the tutorial): the actions' bindings and a word each. */
  showHint(actions: readonly HintAction[]): void;
  /** A one-shot sound (recorded `sfx/…` or `synth:…`), from a point or at the listener. */
  playSound(sound: string, options: { readonly at: Point | null; readonly gain: number }): void;
  /** Runs a scripted sequence (P15.3); `interrupt` skips one running instead of queueing (P17.5). */
  runSequence(id: string, interrupt?: boolean): void;
  /** Takes up to `count` of an item from what he carries (P17.1). */
  takeItem(id: string, count: number): void;
  /** Files a paper and opens it in the reader, as a picked-up paper is (P17.1). */
  readDocument(id: string): void;
  /** A POI-relative point in world metres (null: the POI isn't in this level). */
  point(target: {
    readonly poi?: string;
    /** A prefab marker of the POI (P17): the point is relative to it. */
    readonly marker?: string;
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
      ports.callNishi({
        ...(action.voice ? { voice: action.voice } : {}),
        third: action.third,
        ...(action.spare ? { spare: true } : {}),
      });
      return;
    case 'sequence':
      ports.runSequence(action.sequence, action.interrupt);
      return;
    case 'tale':
      ports.collectTale(action.tale, action.via);
      return;
    case 'hint':
      ports.showHint(action.actions);
      return;
    case 'sound':
      ports.playSound(action.sound, {
        at: action.from ? ports.point(action.from) : null,
        gain: action.gain,
      });
      return;
    case 'take':
      ports.takeItem(action.item, action.count);
      return;
    case 'read':
      ports.readDocument(action.document);
      return;
  }
}
