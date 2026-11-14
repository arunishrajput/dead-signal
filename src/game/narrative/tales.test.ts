import { VOICE_SCRIPT } from '@content/audio/script';
import { STATIONS } from '@content/radio/stations';
import { TALE_SOURCES } from '@content/schemas/narrative.schema';
import { en } from '@content/strings/en';
import { TALES } from '@content/tales/tales';
import { KALAGHAT } from '@content/world/layout';
import { describe, expect, it } from 'vitest';

describe('the 25 tales (P16.0: the tales, the journal and the voice script agree)', () => {
  it('come from the GDD §10 sources: 12 broadcasts, 5 tapes, 5 letters, 3 readings', () => {
    const count = Object.fromEntries(TALE_SOURCES.map((s) => [s, 0]));
    for (const t of TALES) count[t.source] = (count[t.source] ?? 0) + 1;
    expect(count).toEqual({ broadcast: 12, tape: 5, letter: 5, world: 3 });
    expect(TALES.find((t) => t.number === 25)?.source).toBe('broadcast');
  });

  it('are found at real POIs and named in the journal', () => {
    const pois = new Set(KALAGHAT.pois.map((p) => p.id));
    for (const t of TALES) {
      expect(pois.has(t.poi), `${t.id} ${t.poi}`).toBe(true);
      const s = en.journal.tales[t.id as keyof typeof en.journal.tales];
      expect(s?.teller, t.id).toBeTruthy();
      expect(s?.title, t.id).toBeTruthy();
    }
  });

  it("tie every voiced tale fragment in the script to exactly one tale, in the tale's own chapter", () => {
    const script = new Map(VOICE_SCRIPT.map((l) => [l.id, l]));
    const owner = new Map<string, string>();
    for (const t of TALES) {
      for (const id of t.lines) {
        expect(script.has(id), `${t.id}: ${id}`).toBe(true);
        expect(owner.has(id), `${id} in two tales`).toBe(false);
        owner.set(id, t.id);
        expect(script.get(id)?.chapter, id).toBe(t.chapter);
      }
    }
    const fragments = VOICE_SCRIPT.filter((l) => /-tale-/.test(l.id)).map((l) => l.id);
    for (const id of fragments) expect(owner.has(id), `${id} belongs to no tale`).toBe(true);
    // A tape's fragment is heard off the cassette; the Vetala's question comes over the radio.
    for (const t of TALES.filter((x) => x.source === 'tape')) {
      expect(script.get(t.lines[0] ?? '')?.radio, t.id).toBe(false);
    }
  });

  it("give a ghost broadcast's tale only through its own lines", () => {
    for (const s of STATIONS) {
      if (!s.tale) continue;
      const tale = TALES.find((t) => t.id === s.tale);
      expect(tale?.source, s.id).toBe('broadcast');
      expect(s.programme.lines, s.id).toEqual(tale?.lines);
    }
  });
});
