import { SOUND_LOOPS } from '@content/audio/loops';
import { isFlagKey } from '@content/narrative/flags';
import type { SoundLoop } from '@content/schemas/sound-loop.schema';
import { SoundLoopsSchema } from '@content/schemas/sound-loop.schema';
import { KALAGHAT } from '@content/world/layout';
import { createGameEvents } from '@game/events';
import { describe, expect, it } from 'vitest';
import type { StoryContext } from './conditions';
import { conditionFlags } from './conditions';
import { createSoundLoops } from './sound-loops';

const context = (flags: Record<string, boolean>): StoryContext => ({
  flag: (k) => flags[k],
  carried: () => false,
  tales: 0,
  night: 0,
  minuteOfDay: 19 * 60,
  chapter: 'prologue',
  objective: () => 'locked',
});

describe('the story’s sound loops (P16.1)', () => {
  const defs: readonly SoundLoop[] = SoundLoopsSchema.parse([
    {
      id: 'loop:phone',
      sound: 'synth:phone-ring',
      at: { poi: 'poi:a', at: [1, 1, 0] },
      when: { all: [{ flag: 'flag:t.a' }, { not: { flag: 'flag:t.b' } }] },
    },
    { id: 'loop:engine', sound: 'synth:engine-idle', at: { poi: 'poi:gone', at: [0, 1, 0] } },
  ]);

  it('start while their condition holds and stop when it fails, once each', () => {
    const events = createGameEvents();
    const seen: string[] = [];
    events.on('sound:loop', (e) => seen.push(`${e.id} ${e.on}`));
    const flags: Record<string, boolean> = {};
    const loops = createSoundLoops(defs, {
      events,
      context: () => context(flags),
      point: (t) => (t.poi === 'poi:a' ? { x: t.at[0], y: t.at[1], z: t.at[2] } : null),
    });
    loops.update();
    expect(seen).toEqual([]);
    flags['flag:t.a'] = true;
    loops.update();
    loops.update();
    expect(seen).toEqual(['loop:phone true']);
    flags['flag:t.b'] = true;
    loops.update();
    expect(seen).toEqual(['loop:phone true', 'loop:phone false']);
    expect(loops.on()).toEqual([]);
  });

  it("never start a loop whose point isn't in the level", () => {
    const events = createGameEvents();
    const seen: string[] = [];
    events.on('sound:loop', (e) => seen.push(e.id));
    createSoundLoops(defs, { events, context: () => context({}), point: () => null }).update();
    expect(seen).toEqual([]);
  });

  it('content: real POIs and declared flags', () => {
    const pois = new Set(KALAGHAT.pois.map((p) => p.id));
    for (const l of SOUND_LOOPS) {
      if (l.at.poi) expect(pois.has(l.at.poi), l.id).toBe(true);
      if (l.when) for (const f of conditionFlags(l.when)) expect(isFlagKey(f), f).toBe(true);
    }
  });
});
