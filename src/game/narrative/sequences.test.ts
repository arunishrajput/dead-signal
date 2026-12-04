import { isFlagKey } from '@content/narrative/flags';
import { NOTES } from '@content/narrative/notes';
import { SEQUENCES } from '@content/narrative/sequences';
import { TRIGGERS } from '@content/narrative/triggers';
import { SequencesSchema } from '@content/schemas/narrative.schema';
import { describe, expect, it, vi } from 'vitest';
import type { Narrative } from './narrative';
import type { SequencePorts } from './sequences';
import { anglesTo, createSequenceRunner, FADE_RELEASE_S } from './sequences';
import type { TriggerView } from './triggers';

function harness() {
  const view: { -readonly [K in keyof TriggerView]: TriggerView[K] } = {
    x: 0,
    y: 0,
    z: 0,
    eyeM: 1.6,
    yawRad: 0,
    pitchRad: 0,
  };
  const calls: string[] = [];
  const state = { fade: 0, slow: 1, locked: false };
  const narrative = {
    setFlag: vi.fn((k: string) => calls.push(`flag ${k}`)),
    addNote: vi.fn((n: string) => calls.push(`note ${n}`)),
  } as unknown as Narrative;
  const ports: SequencePorts = {
    narrative,
    playVoice: (line) => calls.push(`voice ${line}`),
    queueScare: (id) => calls.push(`scare ${id}`),
    callNishi: () => calls.push('nishi'),
    runSequence: (id) => calls.push(`sequence ${id}`),
    point: (t) => ({ x: t.at[0], y: t.at[1], z: t.at[2] }),
    collectTale: (id) => calls.push(`tale ${id}`),
    showHint: (a) => calls.push(`hint ${a.join(',')}`),
    playSound: (s) => calls.push(`sound ${s}`),
    takeItem: (id, n) => calls.push(`take ${id} ${n}`),
    readDocument: (id) => calls.push(`read ${id}`),
    teleport: (p, yaw) => calls.push(`teleport ${p.x},${p.z} ${yaw}`),
    setChild: (on) => calls.push(`child ${on}`),
    setMemory: (on) => calls.push(`memory ${on}`),
    figure: (f, p) => calls.push(`figure ${f} ${p ? 'show' : 'hide'}`),
    setTime: (hhmm) => calls.push(`time ${hhmm}`),
    setWeather: (s) => calls.push(`weather ${s}`),
    spawn: (c) => calls.push(`spawn ${c}`),
    despawn: (c) => calls.push(`despawn ${c ?? 'all'}`),
    lockDirector: (on) => {
      state.locked = on;
      calls.push(`director ${on}`);
    },
    setFade: (v) => {
      state.fade = v;
    },
    setSlow: (s) => {
      state.slow = s;
    },
    // The player turns by the nudge at once here.
    nudge: (yaw, pitch) => {
      view.yawRad += yaw;
      view.pitchRad += pitch;
    },
    view: () => view,
  };
  return { view, calls, state, ports };
}

const DEFS = SequencesSchema.parse([
  {
    id: 'sequence:t.all',
    lengthS: 4,
    steps: [
      { at: 0, do: 'director', lock: true },
      { at: 0, do: 'slow', scale: 0.4 },
      // 100 m to the player's left (+x is right; yaw + turns left, so −x).
      { at: 0, do: 'look', target: { at: [-100, 1.6, 0] }, s: 2, strength: 1 },
      { at: 0.5, do: 'voice', line: 'line:x' },
      { at: 1, do: 'fade', to: 1, s: 1 },
      { at: 2.5, do: 'time', hhmm: '21:00' },
      { at: 2.5, do: 'weather', state: 'storm' },
      { at: 3, do: 'note', note: 'note:n1.gate-chained' },
      { at: 3, do: 'scare', scare: 'scare:x' },
      { at: 3.5, do: 'setFlag', flag: 'flag:t.done' },
      { at: 3.5, do: 'spawn', creature: 'chudail', target: { at: [0, 0, -50] } },
    ],
  },
  {
    id: 'sequence:t.short',
    lengthS: 1,
    steps: [{ at: 0, do: 'note', note: 'note:n1.mast-lights' }],
  },
  {
    // One that hands over to another at its end (the reveal's memory, P17.3).
    id: 'sequence:t.chain',
    lengthS: 2,
    steps: [
      { at: 0, do: 'director', lock: true },
      { at: 0.5, do: 'voice', line: 'line:x' },
      { at: 1.8, do: 'sequence', sequence: 'sequence:t.short' },
    ],
  },
]);

const run = (r: ReturnType<typeof createSequenceRunner>, seconds: number, dt = 0.05): void => {
  for (let t = 0; t < seconds - 1e-9; t += dt) r.update(dt);
};

describe('the sequence runner', () => {
  it('fires steps in time order, eases the look, ramps the fade and puts the moment back at the end', () => {
    const h = harness();
    const ends: [string, boolean][] = [];
    const r = createSequenceRunner(DEFS, h.ports, { onEnd: (id, s) => ends.push([id, s]) });
    expect(r.start('sequence:t.all')).toBe(true);
    expect(r.start('sequence:t.all')).toBe(false); // already running
    expect(h.state).toMatchObject({ locked: true, slow: 0.4 });
    run(r, 1.5);
    // Looking left (+90°) by now, most of the way.
    expect(h.view.yawRad).toBeGreaterThan(0.85 * (Math.PI / 2));
    expect(h.state.fade).toBeCloseTo(0.5, 1);
    run(r, 2.6);
    expect(h.calls).toEqual([
      'director true',
      'voice line:x',
      'time 21:00',
      'weather storm',
      'note note:n1.gate-chained',
      'scare scare:x',
      'flag flag:t.done',
      'spawn chudail',
      'director false',
    ]);
    expect(r.running).toBeNull();
    expect(ends).toEqual([['sequence:t.all', false]]);
    expect(h.state).toMatchObject({ locked: false, slow: 1 });
    // The fade clears after the end.
    expect(h.state.fade).toBeGreaterThan(0);
    run(r, FADE_RELEASE_S + 0.1);
    expect(h.state.fade).toBe(0);
  });

  it('queues one asked for while another runs, and starts it when that ends (P16.8)', () => {
    const h = harness();
    const ends: string[] = [];
    const r = createSequenceRunner(DEFS, h.ports, { onEnd: (id) => ends.push(id) });
    expect(r.start('sequence:t.all')).toBe(true);
    expect(r.start('sequence:t.short')).toBe(true); // queued
    expect(r.start('sequence:t.short')).toBe(false); // once
    expect(r.running?.id).toBe('sequence:t.all');
    r.skip();
    expect(ends).toEqual(['sequence:t.all']);
    expect(r.running?.id).toBe('sequence:t.short');
    r.abort();
    expect(r.running).toBeNull();
  });

  it('drops queued ones that match, never the running one (P18.6)', () => {
    const h = harness();
    const r = createSequenceRunner(DEFS, h.ports);
    r.start('sequence:t.all');
    r.start('sequence:t.short');
    r.drop((id) => id.startsWith('sequence:t.'));
    expect(r.running?.id).toBe('sequence:t.all');
    r.skip();
    expect(r.running).toBeNull();
  });

  it('a skip applies what lasts and drops the moments', () => {
    const h = harness();
    const r = createSequenceRunner(DEFS, h.ports);
    r.start('sequence:t.all');
    run(r, 1.2); // the voice has played, the fade has begun
    r.skip();
    expect(h.calls).toEqual([
      'director true',
      'voice line:x',
      'time 21:00',
      'weather storm',
      'note note:n1.gate-chained',
      'flag flag:t.done',
      'spawn chudail',
      'director false',
    ]);
    expect(h.state).toEqual({ fade: 0, slow: 1, locked: false });
    expect(r.running).toBeNull();
  });

  it('a load that finds a sequence running skips it whole', () => {
    const h = harness();
    const ends: [string, boolean][] = [];
    const r = createSequenceRunner(DEFS, h.ports, { onEnd: (id, s) => ends.push([id, s]) });
    r.skip('sequence:t.all');
    expect(h.calls).toEqual([
      'time 21:00',
      'weather storm',
      'note note:n1.gate-chained',
      'flag flag:t.done',
      'spawn chudail',
    ]);
    expect(ends).toEqual([['sequence:t.all', true]]);
    expect(h.state).toEqual({ fade: 0, slow: 1, locked: false });
  });

  it('a skip still hands over to the scene it chains (P17.3), after its own end', () => {
    // Mid-run: asked for before the end (the system queues it behind the one ending).
    const h = harness();
    const r = createSequenceRunner(DEFS, h.ports, { onEnd: (id) => h.calls.push(`end ${id}`) });
    r.start('sequence:t.chain');
    run(r, 0.2);
    r.skip();
    expect(h.calls).toEqual([
      'director true',
      'sequence sequence:t.short',
      'director false',
      'end sequence:t.chain',
    ]);
    // Skipped whole (a load from mid-scene): the next starts after the end is reported.
    const g = harness();
    const s = createSequenceRunner(DEFS, g.ports, { onEnd: (id) => g.calls.push(`end ${id}`) });
    s.skip('sequence:t.chain');
    expect(g.calls).toEqual(['end sequence:t.chain', 'sequence sequence:t.short']);
  });

  it('an abort (the scene goes) puts everything back at once', () => {
    const h = harness();
    const r = createSequenceRunner(DEFS, h.ports);
    r.start('sequence:t.all');
    run(r, 1.6);
    r.abort();
    expect(h.state).toEqual({ fade: 0, slow: 1, locked: false });
    expect(r.running).toBeNull();
  });

  it('works out the angles to a point', () => {
    const v = { x: 0, y: 0, z: 0, eyeM: 1.6, yawRad: 0, pitchRad: 0 };
    expect(anglesTo(v, { x: 0, y: 1.6, z: -10 }).yawRad).toBeCloseTo(0);
    expect(anglesTo(v, { x: -10, y: 1.6, z: 0 }).yawRad).toBeCloseTo(Math.PI / 2);
    expect(anglesTo(v, { x: 0, y: 11.6, z: -10 }).pitchRad).toBeCloseTo(Math.PI / 4);
  });
});

describe('the story’s sequences', () => {
  it('name declared flags and notes, and triggers run only sequences that exist', () => {
    const notes = new Set(NOTES.map((n) => n.id));
    const ids = new Set(SEQUENCES.map((s) => s.id));
    for (const seq of SEQUENCES) {
      for (const step of seq.steps) {
        if (step.do === 'setFlag') expect(isFlagKey(step.flag), step.flag).toBe(true);
        if (step.do === 'note') expect(notes.has(step.note), step.note).toBe(true);
        if (step.do === 'sequence') expect(ids.has(step.sequence), step.sequence).toBe(true);
      }
    }
    for (const t of TRIGGERS) {
      for (const a of t.actions) if (a.do === 'sequence') expect(ids.has(a.sequence)).toBe(true);
    }
  });
});
