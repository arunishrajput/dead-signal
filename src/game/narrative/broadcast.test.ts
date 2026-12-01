import { VOICE_LINES } from '@content/audio/voice-lines';
import { BROADCASTS } from '@content/narrative/broadcasts';
import { BroadcastDefSchema } from '@content/schemas/narrative.schema';
import { OTHER_TUNING } from '@content/tuning/other';
import { STORY_TUNING } from '@content/tuning/story';
import { createAtmosphere } from '@game/atmosphere/atmosphere';
import { blendOther, createOtherWorld, stepOther } from '@game/atmosphere/other-world';
import { describe, expect, it } from 'vitest';
import type { BroadcastPorts } from './broadcast';
import { createBroadcaster } from './broadcast';

function harness(earsCovered = false, realMidnight = false) {
  const log: string[] = [];
  const state = {
    other: 0,
    listeners: false,
    lamps: true,
    weather: null as string | null,
    locked: false,
  };
  const ports: BroadcastPorts = {
    playLine: (l) => log.push(`line ${l}`),
    earsCovered: () => earsCovered,
    setOther: (v) => {
      state.other = v;
    },
    setListeners: (on) => {
      state.listeners = on;
    },
    setLamps: (lit) => {
      state.lamps = lit;
    },
    setWeather: (w) => {
      state.weather = w;
    },
    lockDirector: (on) => {
      state.locked = on;
    },
    radioToSignal: (khz) => log.push(`radio ${khz}`),
    realMidnight: () => realMidnight,
    nameHeard: (n) => log.push(`heard ${n}`),
    loseTime: (m) => log.push(`lost ${m}`),
    started: (n) => log.push(`started ${n}`),
    ended: (n) => log.push(`ended ${n}`),
  };
  const def = BroadcastDefSchema.parse({
    night: 1,
    lengthS: 10,
    lines: [
      { at: 0, line: 'line:a' },
      { at: 3, line: 'line:own', ownName: true },
      { at: 6, line: 'line:b' },
    ],
  });
  return { log, state, b: createBroadcaster([def], ports) };
}
const run = (b: ReturnType<typeof harness>['b'], s: number) => {
  for (let t = 0; t < s - 1e-9; t += 0.25) b.update(0.25);
};

describe('the Midnight Broadcast', () => {
  it('takes the town at its start and gives it back at its end', () => {
    const h = harness(true);
    expect(h.b.start(1)).toBe(true);
    expect(h.b.start(1)).toBe(false);
    expect(h.state).toEqual({
      other: 1,
      listeners: true,
      lamps: false,
      weather: 'rain',
      locked: true,
    });
    run(h.b, 10.5);
    expect(h.log).toEqual([
      'radio 1008',
      'started 1',
      'line line:a',
      'line line:own',
      'line line:b',
      'ended 1',
    ]);
    expect(h.state).toEqual({
      other: 0,
      listeners: false,
      lamps: true,
      weather: null,
      locked: false,
    });
    expect(h.b.running).toBeNull();
  });

  it('the name heard with ears open costs courage at once and time at the end', () => {
    const h = harness(false);
    h.b.start(1);
    run(h.b, 4.25);
    expect(h.log).toContain('heard 1');
    expect(h.b.running?.heard).toBe(true);
    run(h.b, 6.5);
    expect(h.log.slice(-2)).toEqual(['lost 20', 'ended 1']);
  });

  it('at real midnight the Vetala remarks on the hour (GDD §5)', () => {
    const h = harness(true, true);
    h.b.start(1);
    run(h.b, 5);
    expect(h.log).toContain('line line:real-midnight-1');
    // P17.5: longer (the harness's night is 10 s), tale fragments after its outro.
    const m = STORY_TUNING.broadcast.realMidnight;
    run(h.b, 6);
    expect(h.log).not.toContain('ended 1');
    run(h.b, m.extendS);
    for (const x of m.extras) expect(h.log).toContain(`line ${x.line}`);
    expect(h.log).toContain('ended 1');
  });

  it('a skip stops it with nothing finished; a night without one does nothing', () => {
    const h = harness();
    expect(h.b.start(3)).toBe(false);
    h.b.start(1);
    run(h.b, 1);
    h.b.abort();
    expect(h.log).not.toContain('ended 1');
    expect(h.state.other).toBe(0);
  });

  it('content: five nights, every line in the voice lines, the own name read once', () => {
    const ids = new Set(VOICE_LINES.map((l) => l.id));
    expect(BROADCASTS.map((b) => b.night)).toEqual([1, 2, 3, 4, 5]);
    for (const b of BROADCASTS) {
      for (const l of b.lines) expect(ids.has(l.line), l.line).toBe(true);
      expect(b.lines.filter((l) => l.ownName)).toHaveLength(1);
    }
  });
});

describe('the Other Kalaghat', () => {
  it('eases in and out linearly', () => {
    const o = createOtherWorld();
    o.target = 1;
    stepOther(o, OTHER_TUNING.inS / 2);
    expect(o.value).toBeCloseTo(0.5);
    stepOther(o, OTHER_TUNING.inS);
    expect(o.value).toBe(1);
    o.target = 0;
    stepOther(o, OTHER_TUNING.outS / 4);
    expect(o.value).toBeCloseTo(0.75);
  });

  it('turns the sky red and starless, the fog rust, the key light cold and weak', () => {
    const a = createAtmosphere();
    a.update(1 * 1440 + 23 * 60);
    const before = { key: a.state.keyLight.clone(), stars: a.state.stars };
    blendOther(a.state, 1);
    expect(a.state.stars).toBe(0);
    expect(a.state.zenith.x).toBeGreaterThan(a.state.zenith.z);
    const fog = a.state.fog.toArray();
    for (let i = 0; i < 3; i++) expect(fog[i]).toBeCloseTo(OTHER_TUNING.fog.color[i] ?? 0, 9);
    expect(a.state.keyLight.length()).toBeLessThan(before.key.length());
    expect(a.state.keyLight.z / Math.max(1e-9, a.state.keyLight.x)).toBeGreaterThan(
      before.key.z / Math.max(1e-9, before.key.x),
    );
    expect(before.stars).toBeGreaterThan(0);
  });
});
