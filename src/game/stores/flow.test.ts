import { describe, expect, it } from 'vitest';
import type { Flow, FlowAction, FlowState } from './flow';
import { INITIAL_FLOW, isInGame, isSimulating, transition } from './flow';
import { createFlowStore } from './flow.store';

function run(...actions: FlowAction[]): Flow {
  let flow = INITIAL_FLOW;
  for (const action of actions) {
    const next = transition(flow, action);
    if (!next) throw new Error(`'${action}' refused in '${flow.state}'`);
    flow = next;
  }
  return flow;
}

describe('flow transitions', () => {
  it('walks the main path from boot to credits and back to the title', () => {
    expect(
      run(
        'bootComplete',
        'startGame',
        'loadComplete',
        'pause',
        'resume',
        'die',
        'retry',
        'loadComplete',
        'reachEnding',
        'endingComplete',
        'creditsComplete',
      ).state,
    ).toBe('title');
  });

  it('returns from settings to wherever it was opened', () => {
    const fromTitle = run('bootComplete', 'openSettings');
    expect(fromTitle).toEqual({ state: 'settings', settingsReturn: 'title' });
    expect(transition(fromTitle, 'closeSettings')).toEqual({
      state: 'title',
      settingsReturn: null,
    });

    const fromPause = run('bootComplete', 'startGame', 'loadComplete', 'pause', 'openSettings');
    expect(fromPause.settingsReturn).toBe('paused');
    expect(transition(fromPause, 'closeSettings')?.state).toBe('paused');
  });

  it('quits to the title from the pause menu and from death', () => {
    expect(run('bootComplete', 'startGame', 'loadComplete', 'pause', 'quitToTitle').state).toBe(
      'title',
    );
    expect(run('bootComplete', 'startGame', 'loadComplete', 'die', 'quitToTitle').state).toBe(
      'title',
    );
  });

  it.each<[FlowState, FlowAction[], FlowAction]>([
    ['dead', ['bootComplete', 'startGame', 'loadComplete', 'die'], 'pause'],
    ['loading', ['bootComplete', 'startGame'], 'pause'],
    ['title', ['bootComplete'], 'resume'],
    ['playing', ['bootComplete', 'startGame', 'loadComplete'], 'openSettings'],
    ['playing', ['bootComplete', 'startGame', 'loadComplete'], 'closeSettings'],
    ['boot', [], 'startGame'],
    ['paused', ['bootComplete', 'startGame', 'loadComplete', 'pause'], 'die'],
  ])('refuses an invalid action (in %s)', (state, path, action) => {
    const flow = run(...path);
    expect(flow.state).toBe(state);
    expect(transition(flow, action)).toBeNull();
  });

  it('keeps the game session through pause, death and in-game settings only', () => {
    expect(isInGame(run('bootComplete'))).toBe(false);
    expect(isInGame(run('bootComplete', 'openSettings'))).toBe(false);
    expect(isInGame(run('bootComplete', 'startGame'))).toBe(true);
    const paused = run('bootComplete', 'startGame', 'loadComplete', 'pause');
    expect(isInGame(paused)).toBe(true);
    expect(
      isInGame(run('bootComplete', 'startGame', 'loadComplete', 'pause', 'openSettings')),
    ).toBe(true);
    expect(isInGame(run('bootComplete', 'startGame', 'loadComplete', 'die'))).toBe(true);
    expect(isInGame(run('bootComplete', 'startGame', 'loadComplete', 'pause', 'quitToTitle'))).toBe(
      false,
    );
  });

  it('simulates only while playing', () => {
    expect(isSimulating('playing')).toBe(true);
    for (const s of ['boot', 'title', 'paused', 'dead', 'loading'] as const) {
      expect(isSimulating(s)).toBe(false);
    }
  });
});

describe('flow store', () => {
  it('applies allowed actions, refuses guarded ones and notifies subscribers once per change', () => {
    const store = createFlowStore();
    const seen: FlowState[] = [];
    store.subscribe((s) => seen.push(s.state));
    expect(store.getState().send('bootComplete')).toBe(true);
    expect(store.getState().send('pause')).toBe(false);
    expect(store.getState().state).toBe('title');
    expect(seen).toEqual(['title']);
  });
});
