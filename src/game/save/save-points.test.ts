import type { SaveResult } from '@engine/save/manager';
import { createGameEvents } from '@game/events';
import { createFlowStore } from '@game/stores/flow.store';
import { createOverlayStore } from '@game/stores/overlay.store';
import { createWorldDeltasStore, recordWorldDeltas } from '@game/stores/world-deltas.store';
import { describe, expect, it, vi } from 'vitest';
import { registerSavePoints, saveMeta } from './save-points';

const POS = { x: 1, y: 2, z: 3 };

function setup(
  state: 'playing' | 'paused' = 'playing',
  extra: {
    busy?: () => boolean;
    timing?: { settleMs: number; pollMs: number; giveUpMs: number };
  } = {},
) {
  const events = createGameEvents();
  const overlay = createOverlayStore();
  const deltas = createWorldDeltasStore();
  recordWorldDeltas(events, deltas);
  const flow = createFlowStore();
  flow.getState().send('bootComplete');
  flow.getState().send('newGame');
  flow.getState().send('loadComplete');
  if (state === 'paused') flow.getState().send('pause');
  const autosaves: number[] = [];
  const lit: string[] = [];
  events.on('shrine:lit', (e) => lit.push(e.poi));
  const off = registerSavePoints({
    events,
    overlay,
    deltas,
    flow,
    autosave: async (): Promise<SaveResult> => {
      autosaves.push(autosaves.length);
      return { ok: false, error: 'test' };
    },
    timing: extra.timing ?? { settleMs: 0, pollMs: 0, giveUpMs: 0 },
    ...(extra.busy ? { busy: extra.busy } : {}),
  });
  return { events, overlay, deltas, autosaves, lit, off, flow };
}

const useShrine = (events: ReturnType<typeof createGameEvents>, id: string, tag = 'deep-sthaan') =>
  events.emit('interactable:used', { id, kind: 'use', tag, pos: POS });

describe('save points', () => {
  it('lights a shrine the first time and opens its slot list every time', () => {
    const { events, overlay, deltas, lit } = setup();
    useShrine(events, 'poi:sthaan-ghat/spot:diya');
    expect(lit).toEqual(['poi:sthaan-ghat']);
    expect(deltas.getState().lit).toEqual(['poi:sthaan-ghat']);
    expect(overlay.getState().open).toEqual({ id: 'shrine', subject: 'poi:sthaan-ghat' });
    overlay.setState({ open: null });
    useShrine(events, 'poi:sthaan-ghat/spot:diya');
    expect(lit).toEqual(['poi:sthaan-ghat']);
    expect(overlay.getState().open?.id).toBe('shrine');
  });

  it('ignores other spots', () => {
    const { events, overlay, lit } = setup();
    useShrine(events, 'poi:mandir/spot:bell-1', 'bell');
    expect(lit).toEqual([]);
    expect(overlay.getState().open).toBeNull();
  });

  it('autosaves at a chapter’s start (not the first) and after a broadcast, only while playing', () => {
    const playing = setup('playing');
    playing.events.emit('chapter:started', { id: 'n1', night: 1, first: true });
    expect(playing.autosaves).toHaveLength(0);
    playing.events.emit('chapter:started', { id: 'n2', night: 2, first: false });
    playing.events.emit('broadcast:ended', { night: 1 });
    expect(playing.autosaves).toHaveLength(2);
    // The Epilogue keeps the save before the final choice (GDD §5).
    playing.events.emit('chapter:started', { id: 'epilogue', night: 5, first: false });
    expect(playing.autosaves).toHaveLength(2);
    const paused = setup('paused');
    paused.events.emit('chapter:started', { id: 'n2', night: 2, first: false });
    expect(paused.autosaves).toHaveLength(0);
  });

  it('waits for the moment to settle and the scene to end before autosaving (P18.6)', () => {
    vi.useFakeTimers();
    try {
      let scene = true;
      const { events, autosaves, flow } = setup('playing', {
        busy: () => scene,
        timing: { settleMs: 3000, pollMs: 500, giveUpMs: 60_000 },
      });
      events.emit('chapter:started', { id: 'n2', night: 2, first: false });
      vi.advanceTimersByTime(2999);
      expect(autosaves).toHaveLength(0);
      vi.advanceTimersByTime(5000);
      expect(autosaves).toHaveLength(0);
      // Paused meanwhile: still saves once the scene is over.
      flow.getState().send('pause');
      scene = false;
      vi.advanceTimersByTime(500);
      expect(autosaves).toHaveLength(1);
      // A death drops a waiting autosave.
      flow.getState().send('resume');
      events.emit('broadcast:ended', { night: 2 });
      flow.getState().send('die');
      vi.advanceTimersByTime(10_000);
      expect(autosaves).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops listening when removed', () => {
    const { events, overlay, autosaves, off } = setup();
    off();
    useShrine(events, 'poi:sthaan-ridge/spot:diya');
    events.emit('chapter:started', { id: 'n2', night: 2, first: false });
    expect(overlay.getState().open).toBeNull();
    expect(autosaves).toHaveLength(0);
  });
});

describe('save meta', () => {
  it('names the chapter, the game time and the place by the map', () => {
    // Night 1, 22:10 (day 1 at 22:10 = 1440 + 1330 minutes).
    expect(saveMeta(1440 + 22 * 60 + 10, 1, 'poi:sthaan-highway')).toEqual({
      chapter: 1,
      time: '22:10',
      place: 'The shrine on the highway',
    });
    expect(saveMeta(19 * 60, 0, null)).toEqual({ chapter: 0, time: '19:00', place: '' });
    expect(saveMeta(0, -1, 'poi:nowhere').place).toBe('');
  });
});
