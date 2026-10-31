import type { PoiPrefabInput } from '@content/schemas/prefab.schema';
import { doorLocalId, PoiPrefabSchema } from '@content/schemas/prefab.schema';
import { describe, expect, it } from 'vitest';

// The prefab schema's defaults and cross-field rules (content/schemas/prefab.schema.ts; tests
// live here because content may import zod alone).

type BuildingInput = NonNullable<PoiPrefabInput['buildings']>[number];

const building = (over: Partial<BuildingInput> = {}): BuildingInput => ({
  id: 'house',
  position: [0, 0, 0],
  footprint: [6, 4],
  storeys: [{ openings: { front: [{ kind: 'door', x: 2.5, width: 1 }] } }],
  roof: { style: 'tin' },
  paint: { color: '#86a9c2' },
  ...over,
});

const prefab = (over: Partial<PoiPrefabInput> = {}): PoiPrefabInput => ({
  id: 'prefab:sample',
  poi: 'poi:sample',
  buildings: [building()],
  ...over,
});

/** The first issue's message and path, or undefined when it parses. */
function problem(input: unknown): { message: string; path: string } | undefined {
  const r = PoiPrefabSchema.safeParse(input);
  if (r.success) return undefined;
  const first = r.error.issues[0];
  return { message: first?.message ?? '', path: (first?.path ?? []).join('.') };
}

describe('PoiPrefabSchema', () => {
  it('parses a small prefab and fills in the defaults', () => {
    const p = PoiPrefabSchema.parse(
      prefab({
        props: [{ asset: 'mdl/charpai-01', position: [1, 0, 1] }],
        lights: [{ id: 'bulb', position: [3, 2.6, 2], kind: 'bulb' }],
        markers: { door: { position: [3, 0, 5] } },
      }),
    );
    const b = p.buildings[0];
    expect(b?.yawDeg).toBe(0);
    expect(b?.balconies).toEqual([]);
    expect(b?.stairs).toEqual([]);
    expect(b?.paint.peel).toBe(0);
    const s = b?.storeys[0];
    expect(s?.enterable).toBe(false);
    expect(s?.floor).toBe('concrete');
    expect(s?.reverb).toBe('room');
    expect(s?.partitions).toEqual([]);
    expect(s?.openings.back).toBeUndefined();
    expect(p.pieces).toEqual([]);
    expect(p.props[0]).toMatchObject({ yawDeg: 0, scale: 1, collider: 'box', interior: false });
    expect(p.lights[0]).toMatchObject({ on: true, interior: true });
    expect(p.markers.door?.yawDeg).toBe(0);
    for (const list of [p.hideSpots, p.interactables, p.triggers, p.audioZones, p.colliders]) {
      expect(list).toEqual([]);
    }
    const withDoor = PoiPrefabSchema.parse(
      prefab({
        buildings: [
          building({
            storeys: [{ openings: { front: [{ kind: 'door', x: 1, width: 1, door: {} }] } }],
          }),
        ],
      }),
    );
    expect(withDoor.buildings[0]?.storeys[0]?.openings.front?.[0]?.door).toEqual({
      state: 'closed',
      hinge: 'left',
    });
  });

  it('names doors by building, storey, wall and order, unless they have an id', () => {
    expect(doorLocalId('house', 1, 'front', 0)).toBe('house-1-front-0');
    expect(doorLocalId('house', 0, 'p2', 1)).toBe('house-0-p2-1');
    expect(doorLocalId('house', 0, 'front', 0, 'kitchen')).toBe('kitchen');
  });

  it('rejects malformed ids and assets', () => {
    expect(problem(prefab({ id: 'sample' as `prefab:${string}` }))?.message).toMatch(/prefab:/);
    expect(problem(prefab({ poi: 'bazaar' as `poi:${string}` }))?.message).toMatch(/poi:/);
    expect(
      problem(prefab({ props: [{ asset: 'tex/brick-01', position: [0, 0, 0] }] }))?.message,
    ).toMatch(/mdl\//);
    expect(problem(prefab({ buildings: [building({ id: 'House 1' })] }))?.path).toBe(
      'buildings.0.id',
    );
  });

  it.each([
    ['buildings', { buildings: [building(), building()] }],
    [
      'lights',
      {
        lights: [
          { id: 'a', position: [0, 2, 0], kind: 'bulb' },
          { id: 'a', position: [1, 2, 0], kind: 'tube' },
        ],
      },
    ],
    [
      'props',
      {
        props: [
          { id: 'cot', asset: 'mdl/charpai-01', position: [0, 0, 0] },
          { id: 'cot', asset: 'mdl/charpai-01', position: [2, 0, 0] },
        ],
      },
    ],
    [
      'hideSpots',
      {
        hideSpots: [
          { id: 'h', kind: 'almirah', position: [0, 0, 0] },
          { id: 'h', kind: 'woodpile', position: [1, 0, 0] },
        ],
      },
    ],
    [
      'interactables',
      {
        interactables: [
          { id: 'i', kind: 'phone', position: [0, 1, 0] },
          { id: 'i', kind: 'radio', position: [1, 1, 0] },
        ],
      },
    ],
    [
      'triggers',
      {
        triggers: [
          { id: 't', center: [0, 1, 0], half: [1, 1, 1] },
          { id: 't', center: [3, 1, 0], half: [1, 1, 1] },
        ],
      },
    ],
    [
      'audioZones',
      {
        audioZones: [
          { id: 'a', center: [0, 1, 0], half: [1, 1, 1], sound: 'amb:x' },
          { id: 'a', center: [3, 1, 0], half: [1, 1, 1], sound: 'amb:y' },
        ],
      },
    ],
  ])('rejects duplicate %s ids', (list, over) => {
    const p = problem(prefab(over as unknown as Partial<PoiPrefabInput>));
    expect(p?.message).toMatch(/duplicate .*id "/);
    expect(p?.path).toBe(`${list}.1.id`);
  });

  it('rejects two doors with one EntityId', () => {
    const p = problem(
      prefab({
        buildings: [
          building({
            storeys: [
              {
                openings: {
                  front: [{ kind: 'door', x: 1, width: 1, door: { id: 'main' } }],
                  back: [{ kind: 'door', x: 1, width: 1, door: { id: 'main' } }],
                },
              },
            ],
          }),
        ],
      }),
    );
    expect(p?.message).toMatch(/duplicate door id "poi:sample\/door:main"/);
    // An open doorway has no door, so no id to clash.
    expect(
      problem(
        prefab({
          buildings: [
            building({
              storeys: [
                {
                  openings: {
                    front: [{ kind: 'door', x: 1, width: 1, door: { id: 'main' } }],
                    back: [{ kind: 'door', x: 1, width: 1, door: { id: 'main', state: 'none' } }],
                  },
                },
              ],
            }),
          ],
        }),
      ),
    ).toBeUndefined();
  });

  const storey = (front: unknown[], extra: Record<string, unknown> = {}) =>
    prefab({ buildings: [building({ storeys: [{ openings: { front }, ...extra }] as never })] });

  it.each([
    [
      'an opening past the wall’s end',
      [{ kind: 'window', x: 5.5, width: 1 }],
      /past the wall's end \(6\.5 > 6 m\)/,
      'buildings.0.storeys.0.openings.front.0',
    ],
    [
      'an opening taller than the wall',
      [{ kind: 'door', x: 1, width: 1, height: 3.2 }],
      /taller than the wall \(3\.2 > 3 m\)/,
      'buildings.0.storeys.0.openings.front.0',
    ],
    [
      'overlapping openings',
      [
        { kind: 'window', x: 2.5, width: 1 },
        { kind: 'door', x: 1, width: 2 },
      ],
      /openings 1 and 0 overlap at x = 2\.5 m/,
      'buildings.0.storeys.0.openings.front.0',
    ],
    [
      'a door on a window',
      [{ kind: 'window', x: 1, width: 1, door: {} }],
      /a window can't have a door/,
      'buildings.0.storeys.0.openings.front.0',
    ],
    [
      'a rolling shutter on a door',
      [{ kind: 'door', x: 1, width: 1, rolling: 0.5 }],
      /a door can't have a rolling shutter/,
      'buildings.0.storeys.0.openings.front.0',
    ],
    [
      'an awning above the wall',
      [{ kind: 'window', x: 1, width: 1, sill: 1.75, awning: true }],
      /awning stands above the wall/,
      'buildings.0.storeys.0.openings.front.0',
    ],
  ])('rejects %s', (_, front, message, path) => {
    const p = problem(storey(front));
    expect(p?.message).toMatch(message);
    expect(p?.path).toBe(path);
  });

  it('measures openings against the storey’s own height', () => {
    expect(problem(storey([{ kind: 'door', x: 1, width: 1, height: 3.2 }], { height: 3.5 }))).toBe(
      undefined,
    );
  });

  it.each([
    ['off the grid', { from: [2.5, 0], to: [2.5, 4] }, /1 m grid/],
    ['diagonal', { from: [0, 0], to: [3, 4] }, /along x or z/],
    ['without a length', { from: [2, 1], to: [2, 1] }, /along x or z/],
    ['outside the footprint', { from: [7, 0], to: [7, 4] }, /inside the footprint/],
    [
      'with a door too tall for under the slab',
      { from: [3, 0], to: [3, 4], openings: [{ kind: 'door', x: 1, width: 1, height: 2.9 }] },
      /taller than the wall \(2\.9 > 2\.85 m\)/,
    ],
  ])('rejects a partition %s', (_, partition, message) => {
    const p = problem(
      prefab({
        buildings: [
          building({ storeys: [{ partitions: [partition as never] }, {}], roof: { style: 'tin' } }),
        ],
      }),
    );
    expect(p?.message).toMatch(message);
    expect(p?.path).toMatch(/^buildings\.0\.storeys\.0\.partitions\.0/);
  });

  it('rejects a roof the kit can’t build', () => {
    expect(
      problem(prefab({ buildings: [building({ roof: { style: 'rcc', shape: 'gable' } })] })),
    ).toEqual({
      message: "a rcc roof can't be gable (RCC roofs, and only they, are flat)",
      path: 'buildings.0.roof',
    });
    expect(
      problem(prefab({ buildings: [building({ roof: { style: 'slate', shape: 'flat' } })] })),
    ).toBeDefined();
  });

  it('rejects balconies and stairs that don’t fit', () => {
    const two = [{}, {}];
    expect(
      problem(
        prefab({
          buildings: [
            building({
              storeys: two,
              balconies: [{ storey: 2, edge: 'front', x: 0, width: 2, depth: 1 }],
            }),
          ],
        }),
      ),
    ).toEqual({
      message: 'no storey 2 to put a balcony on',
      path: 'buildings.0.balconies.0.storey',
    });
    expect(
      problem(
        prefab({
          buildings: [
            building({
              storeys: two,
              balconies: [{ storey: 1, edge: 'left', x: 2, width: 3, depth: 1 }],
            }),
          ],
        }),
      )?.message,
    ).toMatch(/balcony runs past the wall's end/);
    expect(
      problem(
        prefab({
          buildings: [building({ storeys: two, stairs: [{ storey: 2, edge: 'back', x: 0 }] })],
        }),
      )?.message,
    ).toBe('no storey 2 to climb from');
    // 3 m up at 1.5 m per metre: 4.5 m of run along a 6 m wall.
    const flight = (x: number, climbs: 'left' | 'right') =>
      problem(
        prefab({
          buildings: [building({ storeys: two, stairs: [{ storey: 0, edge: 'back', x, climbs }] })],
        }),
      );
    expect(flight(1, 'left')).toBeUndefined();
    expect(flight(2, 'left')?.message).toMatch(
      /flight runs past the wall's end \(its top at x = 6\.5 m\)/,
    );
    expect(flight(4.5, 'right')).toBeUndefined();
    expect(flight(4, 'right')?.message).toMatch(/its top at x = -0\.5 m/);
  });

  it('checks a free wall piece’s openings too', () => {
    const p = problem(
      prefab({
        pieces: [
          {
            spec: {
              kind: 'wall',
              width: 3,
              openings: [
                { kind: 'window', x: 0.5, width: 1 },
                { kind: 'window', x: 1, width: 1 },
              ],
            },
            position: [0, 0, 0],
          },
        ],
      }),
    );
    expect(p?.message).toMatch(/overlap/);
    expect(p?.path).toBe('pieces.0.spec.openings.1');
  });

  it('rejects an unknown reverb space', () => {
    expect(
      problem(prefab({ buildings: [building({ storeys: [{ reverb: 'cathedral' as never }] })] }))
        ?.path,
    ).toBe('buildings.0.storeys.0.reverb');
  });

  it('parses decals with their defaults and checks them (P10.6)', () => {
    const p = PoiPrefabSchema.parse(
      prefab({
        decals: [
          { kind: 'board', position: [1, 2, 0], sizeM: [1.8, 0.5] },
          {
            id: 'calendar',
            kind: 'calendar',
            position: [0, 1.6, 2],
            yawDeg: 90,
            sizeM: [0.4, 0.6],
            art: 'lotus',
            month: '1986-08',
            interior: true,
            lines: [{ text: 'पंत किराना भंडार', size: 0.8 }],
          },
        ],
      }),
    );
    expect(p.decals[0]).toMatchObject({ yawDeg: 0, lines: [], interior: false });
    expect(p.decals[0]?.art).toBeUndefined();
    expect(p.decals[1]).toMatchObject({ art: 'lotus', month: '1986-08', interior: true });
    // No decals: an empty list.
    expect(PoiPrefabSchema.parse(prefab()).decals).toEqual([]);

    const decal = { kind: 'poster' as const, position: [0, 1, 0] as [number, number, number] };
    expect(
      problem(prefab({ decals: [{ ...decal, sizeM: [0.6, 0.8], art: 'deity' as never }] }))?.path,
    ).toBe('decals.0.art');
    expect(problem(prefab({ decals: [{ ...decal, sizeM: [0, 0.8] }] }))?.path).toBe(
      'decals.0.sizeM.0',
    );
    expect(
      problem(prefab({ decals: [{ ...decal, sizeM: [0.6, 0.8], kind: 'mural' as never }] }))?.path,
    ).toBe('decals.0.kind');
    expect(
      problem(
        prefab({ decals: [{ ...decal, sizeM: [0.6, 0.8], lines: [{ text: 'x', size: 1.5 }] }] }),
      )?.path,
    ).toBe('decals.0.lines.0.size');
    expect(
      problem(
        prefab({
          decals: [
            { ...decal, id: 'a', sizeM: [0.6, 0.8] },
            { ...decal, id: 'a', sizeM: [0.6, 0.8] },
          ],
        }),
      )?.message,
    ).toBe('duplicate decal id "a"');
    expect(
      problem(prefab({ decals: [{ ...decal, sizeM: [0.6, 0.8], month: '1997-08' }] }))?.message,
    ).toBe("a poster can't show a month (calendars only)");
    expect(
      problem(
        prefab({ decals: [{ ...decal, kind: 'calendar', sizeM: [0.4, 0.6], month: '1997-13' }] }),
      )?.path,
    ).toBe('decals.0.month');
  });
});
