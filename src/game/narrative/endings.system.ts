import type { EndingId } from '@content/narrative/endings';
import { ENDINGS, endingFor, isEndingId } from '@content/narrative/endings';
import { log } from '@engine/core/log';
import { exposeDebug } from '@engine/debug/ds';
import type { SaveStorage } from '@engine/save/types';
import type { GameEventBus } from '@game/events';
import { recordEnding } from '@game/save/progress';
import type { FlowStore } from '@game/stores/flow.store';
import type { StoryStore } from '@game/stores/story.store';
import type { Narrative } from './narrative';
import type { SequenceRunner } from './sequences';

const storyLog = log.logger('narrative');

/**
 * The endings (P15.9, GDD §5): the final riddle's outcome reaches an ending (its flag: the night's
 * dawn takes the story into the Epilogue, its card); the Epilogue plays the ending's sequence; when
 * it ends the flow goes to `ending` (the ending's card, then the credits, then the title).
 * Reaching one records it and New Game+ (`ds:progress`). Debug: `__DS__.ending.reach(id)`.
 */
export function registerEndings(deps: {
  readonly events: GameEventBus;
  readonly narrative: Narrative;
  readonly story: StoryStore;
  readonly flow: FlowStore;
  readonly sequences: () => SequenceRunner | null;
  readonly storage: SaveStorage;
}): () => void {
  const { events, narrative, story, flow, sequences, storage } = deps;
  // An ending's sequence stopped by a skip out of the Epilogue doesn't end the game.
  let aborting = false;
  const reach = (id: EndingId): void => {
    storyLog.info(`ending ${id}`);
    story.setState({ ending: id });
    narrative.setFlag('flag:ending.reached', id);
    void recordEnding(storage, id);
  };
  /** An ending whose prelude is playing (P17.5): reached on its flag, or the prelude's end. */
  let pending: EndingId | null = null;
  const reachPending = (): void => {
    const id = pending;
    if (!id) return;
    pending = null;
    reach(id);
    // No dawn, no Epilogue (the secret): its card follows at once.
    if (!ENDINGS[id].epilogue) flow.getState().send('reachEnding');
  };
  const removers = [
    events.on('riddle:answered', (e) => {
      if (e.night !== 5) return;
      const id = endingFor(e.outcome);
      if (!id) return;
      const def = ENDINGS[id];
      if (!def.prelude) {
        reach(id);
        return;
      }
      pending = id;
      if (!sequences()?.start(def.prelude)) reachPending();
    }),
    events.on('flag:set', (e) => {
      if (pending && ENDINGS[pending].reachOn === e.key) reachPending();
    }),
    // The Epilogue's dawn: the ending's sequence.
    events.on('chapter:started', (e) => {
      if (e.id !== 'epilogue') {
        const runner = sequences();
        // An ending's scene still queued (behind another) goes too (P18.6: a debug skip out of
        // the Epilogue ended the game a minute later).
        runner?.drop((id) => id.startsWith('sequence:ending.'));
        if (runner?.running?.id.startsWith('sequence:ending.')) {
          aborting = true;
          runner.abort();
          aborting = false;
        }
        return;
      }
      const id = narrative.flag('flag:ending.reached');
      if (!isEndingId(id)) return;
      story.setState({ ending: id });
      if (!sequences()?.start(ENDINGS[id].sequence)) flow.getState().send('reachEnding');
    }),
    events.on('sequence:ended', (e) => {
      if (!e.id.startsWith('sequence:ending.') || aborting) return;
      // A prelude's end (no flag to wait for) reaches its ending; the Epilogue's ends the game.
      if (pending && ENDINGS[pending].prelude === e.id) {
        if (!ENDINGS[pending].reachOn) reachPending();
        return;
      }
      // Only the reached ending's own Epilogue scene ends the game (P18.6): the scenes that reach
      // A and B (the throat, the reading) end after their flag, with the Epilogue queued behind.
      const id = story.getState().ending;
      if (id && e.id === ENDINGS[id].sequence) flow.getState().send('reachEnding');
    }),
    exposeDebug('ending', {
      reach: (id: EndingId) => reach(id),
    }),
  ];
  return () => {
    for (const remove of removers) remove();
  };
}
