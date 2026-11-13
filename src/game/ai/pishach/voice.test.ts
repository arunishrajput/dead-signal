import { PISHACH_SOUNDS as S } from '@content/creatures/pishach';
import { describe, expect, it } from 'vitest';
import { createBodyPose } from '../body/body-pose';
import type { VoiceFalloff } from './voice';
import { createPishachVoice } from './voice';

const FROZEN = 0.9;

function setup() {
  let seed = 0.37;
  const rand = (): number => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  const voice = createPishachVoice(S, rand, FROZEN);
  const heard: { asset: string; gain: number; falloff: VoiceFalloff; atS: number }[] = [];
  const pose = createBodyPose();
  let now = 0;
  const run = (seconds: number): void => {
    for (let i = 0; i < Math.round(seconds * 30); i++) {
      voice.update(pose, now, (asset, gain, falloff) =>
        heard.push({ asset, gain, falloff, atS: now }),
      );
      now += 1 / 30;
    }
  };
  const emit = (asset: string, gain: number, falloff: VoiceFalloff) =>
    heard.push({ asset, gain, falloff, atS: now });
  return { voice, heard, pose, run, emit };
}

describe('the Pishach voice', () => {
  it('screeches once as the screech begins, heard far', () => {
    const v = setup();
    v.run(1);
    expect(v.heard).toEqual([]);
    v.pose.action = 'scream';
    v.run(1.5);
    const screeches = v.heard.filter((h) => S.screech.includes(h.asset));
    expect(screeches).toHaveLength(1);
    expect(screeches[0]?.falloff).toBe('far');
    v.pose.action = 'none';
    v.run(0.2);
    v.pose.action = 'scream';
    v.run(0.2);
    expect(v.heard.filter((h) => S.screech.includes(h.asset))).toHaveLength(2);
  });

  it('snarls as it lunges', () => {
    const v = setup();
    v.run(0.5);
    v.pose.action = 'reach';
    v.run(0.1);
    expect(v.heard.map((h) => h.asset).filter((a) => S.snarls.includes(a))).toHaveLength(1);
  });

  it('snarls now and then while it watches the player close, never in chorus at once', () => {
    const v = setup();
    v.pose.lookAt = { x: 0, y: 1.6, z: -5 };
    v.run(40);
    const snarls = v.heard.filter((h) => S.snarls.includes(h.asset));
    // ~40 s / 6–14 s each.
    expect(snarls.length).toBeGreaterThanOrEqual(3);
    expect(snarls.length).toBeLessThanOrEqual(8);
    for (let i = 1; i < snarls.length; i++) {
      expect((snarls[i]?.atS ?? 0) - (snarls[i - 1]?.atS ?? 0)).toBeGreaterThanOrEqual(
        S.snarlEveryS.min - 1e-6,
      );
    }
    expect(new Set(snarls.map((s) => s.asset)).size).toBeGreaterThan(1);
  });

  it('keeps quiet with the player far, while frozen, or when hidden (far LOD)', () => {
    const far = setup();
    far.pose.lookAt = { x: 0, y: 1.6, z: -(S.snarlWithinM + 2) };
    far.run(30);
    expect(far.heard).toEqual([]);
    const frozen = setup();
    frozen.pose.lookAt = { x: 0, y: 1.6, z: -3 };
    frozen.pose.wrongness = FROZEN;
    frozen.run(30);
    expect(frozen.heard).toEqual([]);
    const hidden = setup();
    hidden.pose.visible = false;
    hidden.pose.action = 'scream';
    hidden.run(2);
    expect(hidden.heard).toEqual([]);
  });

  it('sounds the blow landing', () => {
    const v = setup();
    v.voice.hit(v.emit);
    expect(v.heard).toHaveLength(1);
    expect(S.hit).toContain(v.heard[0]?.asset);
    expect(v.heard[0]?.falloff).toBe('voice');
  });
});
