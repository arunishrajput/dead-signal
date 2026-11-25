import { VOICE_LINES } from '@content/audio/voice-lines';
import { isFlagKey } from '@content/narrative/flags';
import { STATIONS } from '@content/radio/stations';
import { TALES } from '@content/tales/tales';
import { KALAGHAT } from '@content/world/layout';
import { conditionFlags } from '@game/narrative/conditions';
import { describe, expect, it } from 'vitest';

describe('the stations (P15.6 content)', () => {
  it('play known lines from real POIs, name declared flags and real tales, on distinct frequencies', () => {
    const lines = new Set(VOICE_LINES.map((l) => l.id));
    const pois = new Set(KALAGHAT.pois.map((p) => p.id));
    const tales = new Set(TALES.map((t) => t.id));
    const freqs = new Set<number>();
    for (const s of STATIONS) {
      for (const l of s.programme.lines) expect(lines.has(l), l).toBe(true);
      if (s.poi) expect(pois.has(s.poi), s.poi).toBe(true);
      if (s.when) for (const f of conditionFlags(s.when)) expect(isFlagKey(f), f).toBe(true);
      if (s.tale) expect(tales.has(s.tale), s.tale).toBe(true);
      if (s.flag) expect(isFlagKey(s.flag), s.flag).toBe(true);
      expect(freqs.has(s.freqKhz), String(s.freqKhz)).toBe(false);
      freqs.add(s.freqKhz);
    }
    // The register loop is antenna only (GDD §10: a hidden frequency).
    expect(STATIONS.find((s) => s.id === 'station:register')?.antennaOnly).toBe(true);
  });
});
