import { VOICE_LINES } from '@content/audio/voice-lines';
import { ENDING_IDS, ENDINGS, endingFor } from '@content/narrative/endings';
import { SEQUENCES } from '@content/narrative/sequences';
import { en } from '@content/strings/en';
import { PROGRESS_KEY } from '@content/tuning/save';
import type { SaveStorage } from '@engine/save/types';
import { createGameEvents } from '@game/events';
import { loadProgress, recordEnding } from '@game/save/progress';
import { createFlowStore } from '@game/stores/flow.store';
import { createPlayStores } from '@game/stores/play-stores';
import { describe, expect, it } from 'vitest';
import { registerEndings } from './endings.system';
import { createNarrative } from './narrative';
import type { SequenceRunner } from './sequences';

function memoryStorage(): SaveStorage & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    get: async (k) => data.get(k),
    set: async (k, v) => {
      data.set(k, v);
    },
    del: async (k) => {
      data.delete(k);
    },
    keys: async () => [...data.keys()],
  } as SaveStorage & { data: Map<string, unknown> };
}

describe('the endings', () => {
  it('map the final riddle’s outcomes (GDD §5); emptiness reaches none', () => {
    expect(['meri', 'uski', 'third', 'haan', 'empty'].map(endingFor)).toEqual([
      'a',
      'b',
      'c',
      'secret',
      null,
    ]);
    expect(ENDING_IDS.filter((id) => ENDINGS[id].postCredits)).toEqual(['c']);
  });

  it('content: each has its sequence (lines that exist) and its card', () => {
    const lines = new Set(VOICE_LINES.map((l) => l.id));
    for (const id of ENDING_IDS) {
      const seq = SEQUENCES.find((s) => s.id === ENDINGS[id].sequence);
      expect(seq, id).toBeDefined();
      for (const step of seq?.steps ?? []) {
        if (step.do === 'voice') expect(lines.has(step.line), step.line).toBe(true);
      }
      expect(en.story.endings[id].epilogue.length).toBeGreaterThan(20);
    }
  });

  it('records each ending once and New Game+, across games', async () => {
    const storage = memoryStorage();
    expect(await loadProgress(storage)).toEqual({ v: 1, endings: [], ngPlus: false });
    await recordEnding(storage, 'b');
    await recordEnding(storage, 'c');
    await recordEnding(storage, 'b');
    expect(await loadProgress(storage)).toEqual({ v: 1, endings: ['b', 'c'], ngPlus: true });
    storage.data.set(PROGRESS_KEY, { nonsense: true });
    expect((await loadProgress(storage)).ngPlus).toBe(false);
  });

  it('the riddle reaches it, the Epilogue plays its sequence, its end takes the flow to `ending`', async () => {
    const events = createGameEvents();
    const play = createPlayStores();
    const flow = createFlowStore();
    for (const a of ['bootComplete', 'newGame', 'loadComplete'] as const) flow.getState().send(a);
    const narrative = createNarrative({
      events,
      flags: play.flags,
      inventory: play.inventory,
      journal: play.journal,
      clock: { night: 5, minuteOfDay: 30 },
      chapter: () => 'n5',
    });
    const started: string[] = [];
    const runner = { start: (id: string) => (started.push(id), true) } as unknown as SequenceRunner;
    const storage = memoryStorage();
    const off = registerEndings({
      events,
      narrative,
      story: play.story,
      flow,
      sequences: () => runner,
      storage,
    });
    events.emit('riddle:answered', { night: 4, outcome: 'right' });
    expect(play.flags.getState()['flag:ending.reached']).toBeUndefined();
    events.emit('riddle:answered', { night: 5, outcome: 'third' });
    // P17.5: her giving herself plays first; the ending is reached as it ends.
    expect(started).toEqual(['sequence:ending.c-prelude']);
    expect(play.flags.getState()['flag:ending.reached']).toBeUndefined();
    events.emit('sequence:ended', { id: 'sequence:ending.c-prelude', skipped: false });
    expect(flow.getState().state).toBe('playing');
    expect(play.flags.getState()['flag:ending.reached']).toBe('c');
    expect(play.story.getState().ending).toBe('c');
    events.emit('chapter:started', { id: 'epilogue', night: 5, first: false });
    expect(started).toEqual(['sequence:ending.c-prelude', 'sequence:ending.c']);
    expect(flow.getState().state).toBe('playing');
    events.emit('sequence:ended', { id: 'sequence:ending.c', skipped: false });
    expect(flow.getState().state).toBe('ending');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect((await loadProgress(storage)).endings).toEqual(['c']);
    off();
  });

  const setup = () => {
    const events = createGameEvents();
    const play = createPlayStores();
    const flow = createFlowStore();
    for (const a of ['bootComplete', 'newGame', 'loadComplete'] as const) flow.getState().send(a);
    const narrative = createNarrative({
      events,
      flags: play.flags,
      inventory: play.inventory,
      journal: play.journal,
      clock: { night: 5, minuteOfDay: 30 },
      chapter: () => 'n5',
    });
    const started: string[] = [];
    const runner = { start: (id: string) => (started.push(id), true) } as unknown as SequenceRunner;
    const off = registerEndings({
      events,
      narrative,
      story: play.story,
      flow,
      sequences: () => runner,
      storage: memoryStorage(),
    });
    return { events, play, flow, narrative, started, off };
  };

  it('A waits for the transmitter’s sabotage, whatever its prelude does (P17.5)', () => {
    const { events, play, narrative, started, off } = setup();
    events.emit('riddle:answered', { night: 5, outcome: 'meri' });
    expect(started).toEqual(['sequence:ending.a-prelude']);
    events.emit('sequence:ended', { id: 'sequence:ending.a-prelude', skipped: false });
    expect(play.flags.getState()['flag:ending.reached']).toBeUndefined();
    narrative.setFlag('flag:ending.a-sabotaged');
    expect(play.flags.getState()['flag:ending.reached']).toBe('a');
    off();
  });

  it('a scene that reaches A ends before the Epilogue does, without ending the game (P18.6)', () => {
    const { events, play, flow, narrative, started, off } = setup();
    events.emit('riddle:answered', { night: 5, outcome: 'meri' });
    // The sabotage scene sets the flag before it ends; the Epilogue's dawn queues its scene.
    narrative.setFlag('flag:ending.a-sabotaged');
    events.emit('chapter:started', { id: 'epilogue', night: 5, first: false });
    expect(started).toContain(ENDINGS.a.sequence);
    events.emit('sequence:ended', { id: 'sequence:ending.a-throat', skipped: false });
    expect(flow.getState().state).toBe('playing');
    events.emit('sequence:ended', { id: ENDINGS.a.sequence, skipped: false });
    expect(flow.getState().state).toBe('ending');
    expect(play.story.getState().ending).toBe('a');
    off();
  });

  it('a chapter other than the Epilogue drops an ending scene still queued (P18.6)', () => {
    const events = createGameEvents();
    const play = createPlayStores();
    const flow = createFlowStore();
    for (const a of ['bootComplete', 'newGame', 'loadComplete'] as const) flow.getState().send(a);
    const narrative = createNarrative({
      events,
      flags: play.flags,
      inventory: play.inventory,
      journal: play.journal,
      clock: { night: 5, minuteOfDay: 30 },
      chapter: () => 'n5',
    });
    const dropped: string[] = [];
    const queued = ['sequence:n3.arrive', 'sequence:ending.c'];
    const runner = {
      start: () => true,
      running: null,
      drop: (match: (id: string) => boolean) => {
        for (const id of queued) if (match(id)) dropped.push(id);
      },
      abort: () => {},
    } as unknown as SequenceRunner;
    const off = registerEndings({
      events,
      narrative,
      story: play.story,
      flow,
      sequences: () => runner,
      storage: memoryStorage(),
    });
    events.emit('chapter:started', { id: 'n1', night: 1, first: false });
    expect(dropped).toEqual(['sequence:ending.c']);
    off();
  });

  it('the secret has no dawn: its card follows its sequence (P17.5)', () => {
    const { events, play, flow, started, off } = setup();
    events.emit('riddle:answered', { night: 5, outcome: 'haan' });
    expect(started).toEqual(['sequence:ending.secret']);
    events.emit('sequence:ended', { id: 'sequence:ending.secret', skipped: false });
    expect(play.flags.getState()['flag:ending.reached']).toBe('secret');
    expect(flow.getState().state).toBe('ending');
    off();
  });
});
