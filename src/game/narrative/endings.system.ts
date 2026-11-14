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
  const removers = [
    events.on('riddle:answered', (e) => {
      if (e.night !== 5) return;
      const id = endingFor(e.outcome);
      if (id) reach(id);
    }),
    // The Epilogue's dawn: the ending's sequence.
    events.on('chapter:started', (e) => {
      if (e.id !== 'epilogue') {
        const runner = sequences();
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
      flow.getState().send('reachEnding');
    }),
    exposeDebug('ending', {
      reach: (id: EndingId) => reach(id),
    }),
  ];
  return () => {
    for (const remove of removers) remove();
  };
}
