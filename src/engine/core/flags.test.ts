import { describe, expect, it } from 'vitest';
import { parseFlags } from './flags';

describe('parseFlags', () => {
  it('returns defaults for an empty query', () => {
    expect(parseFlags('')).toEqual({
      flags: {
        debug: false,
        renderer: undefined,
        quality: undefined,
        level: undefined,
        spawn: undefined,
        time: undefined,
        weather: undefined,
        seed: undefined,
        nocreatures: false,
        skipintro: false,
      },
      warnings: [],
    });
  });

  it('parses every flag', () => {
    const { flags, warnings } = parseFlags(
      '?debug&renderer=webgl&quality=low&level=kalaghat&spawn=poi:haveli&time=23:45&weather=storm&seed=42&nocreatures&skipintro',
    );
    expect(warnings).toEqual([]);
    expect(flags).toEqual({
      debug: true,
      renderer: 'webgl',
      quality: 'low',
      level: 'kalaghat',
      spawn: 'poi:haveli',
      time: '23:45',
      weather: 'storm',
      seed: 42,
      nocreatures: true,
      skipintro: true,
    });
  });

  it('turns a boolean flag off with 0 or false', () => {
    expect(parseFlags('?debug=0&skipintro=false&nocreatures=1').flags).toMatchObject({
      debug: false,
      skipintro: false,
      nocreatures: true,
    });
  });

  it('drops invalid values with one warning each', () => {
    const { flags, warnings } = parseFlags('?renderer=vulkan&time=25:00&seed=-3&spawn=Bad Id');
    expect(flags.renderer).toBeUndefined();
    expect(flags.time).toBeUndefined();
    expect(flags.seed).toBeUndefined();
    expect(flags.spawn).toBeUndefined();
    expect(warnings).toHaveLength(4);
    expect(warnings[0]).toMatch(/^\?renderer=vulkan ignored/);
  });
});
