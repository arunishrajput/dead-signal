import { GREYBOX } from '@content/levels/greybox';
import { OPEN_WORLD } from '@content/levels/world';
import { KALAGHAT } from '@content/world/layout';
import { describe, expect, it } from 'vitest';
import { resolveLevel } from './levels';

describe('resolveLevel', () => {
  it('defaults to the open world without a flag', () => {
    const { level, world, warning } = resolveLevel(undefined);
    expect(level.id).toBe(OPEN_WORLD.id);
    expect(world?.layout).toBe(KALAGHAT);
    expect(warning).toBeNull();
  });

  it('accepts the short name and the full id', () => {
    expect(resolveLevel('greybox').level).toBe(GREYBOX);
    expect(resolveLevel('level:greybox').level).toBe(GREYBOX);
  });

  it('falls back to the default with a warning for unknown levels', () => {
    const resolved = resolveLevel('moon-base');
    expect(resolved.level.id).toBe(OPEN_WORLD.id);
    expect(resolved.warning).toContain('moon-base');
  });

  it('builds the open world and puts a marker on the terrain for every POI', () => {
    const { level, world, warning } = resolveLevel('world');
    expect(warning).toBeNull();
    if (!world) throw new Error('no world');
    expect(world.layout).toBe(KALAGHAT);
    expect(Object.keys(level.markers)).toHaveLength(KALAGHAT.pois.length + 1);
    const [x, y, z] = level.markers.bazaar ?? [];
    expect([x, z]).toEqual([0, 0]);
    expect(y).toBeCloseTo(0, 6);
    expect(level.markers['relay-station']?.[1]).toBeCloseTo(120, 6);
    for (const [name, [mx, my, mz]] of Object.entries(level.markers)) {
      expect(my, name).toBeCloseTo(world.terrain.height(mx, mz), 9);
    }
  });

  it('spawns at the layout’s spawn POI, facing into the valley', () => {
    const { level } = resolveLevel('world');
    expect(level.spawn.position).toEqual(level.markers.dhaba);
    expect(level.spawn.yawDeg).toBe(KALAGHAT.spawn.yawDeg);
  });

  it('spawns at another POI with ?spawn=, facing the bazaar', () => {
    const { level, warning } = resolveLevel('world', { spawn: 'haveli' });
    expect(warning).toBeNull();
    expect(level.spawn.position).toEqual(level.markers.haveli);
    expect(level.markers.spawn).toEqual(level.markers.haveli);
    // Yaw 0 faces −z, positive turns left: from (620, 260) the bazaar lies at −x, −z.
    const yaw = (level.spawn.yawDeg * Math.PI) / 180;
    const [hx = 0, , hz = 0] = level.markers.haveli ?? [];
    expect(-Math.sin(yaw)).toBeCloseTo(-hx / Math.hypot(hx, hz), 6);
    expect(-Math.cos(yaw)).toBeCloseTo(-hz / Math.hypot(hx, hz), 6);
    expect(resolveLevel('world', { spawn: 'poi:haveli' }).level.spawn).toEqual(level.spawn);
  });

  it('warns about an unknown ?spawn= and keeps the spawn', () => {
    const resolved = resolveLevel('world', { spawn: 'atlantis' });
    expect(resolved.warning).toContain('atlantis');
    expect(resolved.level.spawn.position).toEqual(resolved.level.markers.dhaba);
  });

  it('builds the world from ?seed=, keeping the pinned heights', () => {
    const base = resolveLevel('world');
    const reseeded = resolveLevel('world', { seed: 7 });
    expect(reseeded.world?.spec.seed).toBe(7);
    expect(reseeded.level.markers.bazaar?.[1]).toBeCloseTo(0, 6);
    expect(reseeded.world?.terrain.naturalHeight(-500, 300)).not.toBe(
      base.world?.terrain.naturalHeight(-500, 300),
    );
  });
});
