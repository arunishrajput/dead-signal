import { describe, expect, it } from 'vitest';
import { DEBUG_ONLY_FLAGS, parseFlags } from './flags';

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

  describe('in a release build', () => {
    const debugOnly =
      '?level=kalaghat&spawn=bazaar&time=23:45&weather=storm&seed=42&nocreatures&renderer=webgl&quality=low&skipintro';

    it('ignores the debug-only flags without ?debug, one warning each', () => {
      const { flags, warnings } = parseFlags(debugOnly, { release: true });
      expect(flags).toEqual({
        debug: false,
        renderer: 'webgl',
        quality: 'low',
        level: undefined,
        spawn: undefined,
        time: undefined,
        weather: undefined,
        seed: undefined,
        nocreatures: false,
        skipintro: true,
      });
      expect(warnings).toEqual(
        DEBUG_ONLY_FLAGS.map((key) => `?${key} ignored: a release build needs ?debug for it`),
      );
    });

    it('honours them with ?debug', () => {
      const { flags, warnings } = parseFlags(`${debugOnly}&debug`, { release: true });
      expect(warnings).toEqual([]);
      expect(flags).toMatchObject({
        debug: true,
        spawn: 'bazaar',
        time: '23:45',
        nocreatures: true,
      });
    });

    it('treats ?debug=0 as no debug', () => {
      const { flags } = parseFlags('?debug=0&spawn=bazaar', { release: true });
      expect(flags.spawn).toBeUndefined();
    });

    it('stays quiet when no debug-only flag is given', () => {
      expect(parseFlags('?renderer=webgpu', { release: true }).warnings).toEqual([]);
    });
  });
});
