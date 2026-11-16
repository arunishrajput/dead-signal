import { TriggersSchema } from '@content/schemas/narrative.schema';
import { createScheduler } from '@engine/core/scheduler';
import { createGameEvents } from '@game/events';
import { createStoryStore } from '@game/stores/story.store';
import { describe, expect, it, vi } from 'vitest';
import type { StoryPorts } from './actions';
import type { StoryContext } from './conditions';
import type { Narrative } from './narrative';
import { placeTriggers } from './triggers';
import { registerTriggers as register } from './triggers.system';

const context: StoryContext = {
  flag: () => undefined,
  carried: () => false,
  tales: 0,
  night: 0,
  minuteOfDay: 19 * 60,
  chapter: 'prologue',
  objective: () => 'locked',
};

describe('the trigger system (P16.1 regression)', () => {
  it("keeps a once-only fire whose action writes the story store at once (a sequence's start)", () => {
    const story = createStoryStore();
    const events = createGameEvents();
    const runSequence = vi.fn((id: string) => story.setState({ running: id }));
    const ports = { runSequence } as unknown as StoryPorts;
    const defs = TriggersSchema.parse([
      {
        id: 'trigger:t.start',
        when: { kind: 'event', match: { event: 'chapter:started', where: { id: 'prologue' } } },
        actions: [{ do: 'sequence', sequence: 'sequence:t.one' }],
      },
    ]);
    const { placed } = placeTriggers(defs, [], () => 0);
    const remove = register(createScheduler(), {
      narrative: { context: () => context } as unknown as Narrative,
      pose: { x: 0, y: 0, z: 0, yawRad: 0, pitchRad: 0 } as never,
      events,
      story,
      triggers: placed,
      ports,
    });
    events.emit('chapter:started', { id: 'prologue', night: 0, first: true });
    expect(story.getState().fired).toEqual(['trigger:t.start']);
    expect(story.getState().running).toBe('sequence:t.one');
    events.emit('chapter:started', { id: 'prologue', night: 0, first: false });
    expect(runSequence).toHaveBeenCalledTimes(1);
    remove();
  });
});
