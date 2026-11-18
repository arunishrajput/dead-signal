import { DOOR_OPENINGS } from '@content/narrative/doors';
import { isFlagKey } from '@content/narrative/flags';
import { LAMP_RULES } from '@content/narrative/lamps';
import { COMBINATION_LOCKS, lockForSpot, opens } from '@content/narrative/locks';
import { KALAGHAT } from '@content/world/layout';
import { createGameEvents } from '@game/events';
import { describe, expect, it } from 'vitest';
import type { StoryContext } from './conditions';
import { conditionFlags } from './conditions';
import { createWorldRules } from './world-rules';

const context = (flags: Record<string, boolean>): StoryContext => ({
  flag: (k) => flags[k],
  carried: () => false,
  tales: 0,
  night: 3,
  minuteOfDay: 22 * 60,
  chapter: 'n3',
  objective: () => 'locked',
});

describe('the story’s lamps and keyless doors (P17)', () => {
  const lamps = [{ lamp: 'poi:a/light:lamp', on: { not: { flag: 'flag:t.gone' } } }];
  const doors = [{ door: 'poi:a/door:shut', when: { flag: 'flag:t.open' } }];

  it('switch each lamp once per change, its first state included', () => {
    const events = createGameEvents();
    const seen: string[] = [];
    events.on('lamp:switch', (e) => seen.push(`${e.id}=${e.on}`));
    const flags: Record<string, boolean> = {};
    const rules = createWorldRules(
      { lamps, doors: [] },
      { events, context: () => context(flags), unlocked: () => [] },
    );
    rules.update();
    rules.update();
    flags['flag:t.gone'] = true;
    rules.update();
    expect(seen).toEqual(['poi:a/light:lamp=true', 'poi:a/light:lamp=false']);
  });

  it('open a door once its condition holds, without a key, unless already unlocked', () => {
    const events = createGameEvents();
    const seen: (string | null)[] = [];
    events.on('door:unlocked', (e) => seen.push(e.itemId));
    const flags: Record<string, boolean> = {};
    let unlocked: string[] = [];
    const rules = createWorldRules(
      { lamps: [], doors },
      { events, context: () => context(flags), unlocked: () => unlocked },
    );
    rules.update();
    expect(seen).toEqual([]);
    flags['flag:t.open'] = true;
    rules.update();
    rules.update();
    expect(seen).toEqual([null]);
    // A load where the deltas already hold it: nothing to announce.
    unlocked = ['poi:a/door:shut'];
    const again = createWorldRules(
      { lamps: [], doors },
      { events, context: () => context(flags), unlocked: () => unlocked },
    );
    again.update();
    expect(seen).toEqual([null]);
    expect(again.state().doors).toEqual(['poi:a/door:shut']);
  });

  it('content: real POIs and declared flags', () => {
    const pois = new Set(KALAGHAT.pois.map((p) => p.id));
    for (const r of LAMP_RULES) {
      expect(pois.has(r.lamp.split('/')[0] ?? ''), r.lamp).toBe(true);
      for (const f of conditionFlags(r.on)) expect(isFlagKey(f), f).toBe(true);
    }
    for (const d of DOOR_OPENINGS) {
      expect(pois.has(d.door.split('/')[0] ?? ''), d.door).toBe(true);
      for (const f of conditionFlags(d.when)) expect(isFlagKey(f), f).toBe(true);
    }
    for (const l of COMBINATION_LOCKS) {
      expect(isFlagKey(l.flag), l.flag).toBe(true);
      expect(lockForSpot(l.spot)).toBe(l);
      expect(opens(l, l.code)).toBe(true);
      expect(
        opens(
          l,
          l.code.map((d) => (d + 1) % 10),
        ),
      ).toBe(false);
    }
  });
});
