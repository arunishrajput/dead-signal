import { PROTECTION_TUNING } from '@content/tuning/protections';
import type { CreatureRuntime } from '@game/ai/creature-runtime';
import { createGameEvents } from '@game/events';
import { describe, expect, it } from 'vitest';
import { registerBells } from './bells';

describe('temple bells (GDD §7.6)', () => {
  it('stun creatures near once per bell per night, and are always heard', () => {
    const events = createGameEvents();
    const stuns: { x: number; z: number; r: number; s: number }[] = [];
    const runtime = {
      stunNear: (x: number, z: number, r: number, s: number) => {
        stuns.push({ x, z, r, s });
        return 2;
      },
    } as unknown as CreatureRuntime;
    let night = 1;
    registerBells({ events, creatures: { current: runtime }, night: () => night });
    const noises: number[] = [];
    const rung: { stuns: boolean; stunned: number }[] = [];
    events.on('noise:emitted', (e) => noises.push(e.radius));
    events.on('bell:rung', (e) => rung.push({ stuns: e.stuns, stunned: e.stunned }));
    const ring = (id: string): void =>
      events.emit('interactable:used', { id, kind: 'use', tag: 'bell', pos: { x: 3, y: 0, z: 4 } });
    ring('poi:mandir/spot:bell-1');
    ring('poi:mandir/spot:bell-1');
    ring('poi:mandir/spot:bell-2');
    events.emit('interactable:used', {
      id: 'x',
      kind: 'use',
      tag: 'phone',
      pos: { x: 0, y: 0, z: 0 },
    });
    night = 2;
    ring('poi:mandir/spot:bell-1');
    const b = PROTECTION_TUNING.bell;
    expect(stuns).toEqual([
      { x: 3, z: 4, r: b.stunM, s: b.stunS },
      { x: 3, z: 4, r: b.stunM, s: b.stunS },
      { x: 3, z: 4, r: b.stunM, s: b.stunS },
    ]);
    expect(rung).toEqual([
      { stuns: true, stunned: 2 },
      { stuns: false, stunned: 0 },
      { stuns: true, stunned: 2 },
      { stuns: true, stunned: 2 },
    ]);
    expect(noises).toEqual([b.heardM, b.heardM, b.heardM, b.heardM]);
  });
});
