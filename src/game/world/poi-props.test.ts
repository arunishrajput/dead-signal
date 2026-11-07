import { PoiPrefabSchema, PREFAB_DEFAULTS } from '@content/schemas/prefab.schema';
import { BUILDINGS_TUNING } from '@content/tuning/buildings';
import type { LoadedModel } from '@engine/assets';
import type { PoiBuild } from '@game/buildings/prefab-builder';
import { buildPoi } from '@game/buildings/prefab-builder';
import type { PrefabProp } from '@game/buildings/prefab-expand';
import { uniform } from 'three/tsl';
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import type { BakedProp } from './poi-props';
import {
  bakePropModel,
  createPropMaterial,
  loadPropModels,
  mergePoiProps,
  propCastsShadow,
  withPropBounds,
} from './poi-props';

/**
 * A fake P10.7 prop: a wooden box 1 × 0.5 × 0.4 m standing on its origin, vertex-coloured
 * (quantized like meshopt output), and an uncoloured metal triangle on top.
 */
function fakeModel(): LoadedModel {
  const scene = new Group();
  const wood = new BufferGeometry();
  // Four corners of the box's diagonal plane are enough for bounds and merging.
  wood.setAttribute(
    'position',
    new BufferAttribute(
      new Float32Array([-0.5, 0, -0.2, 0.5, 0, -0.2, 0.5, 0.5, 0.2, -0.5, 0.5, 0.2]),
      3,
    ),
  );
  wood.setAttribute(
    'normal',
    new BufferAttribute(
      new Float32Array(12).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)),
      3,
    ),
  );
  // Uint8 normalized colours: 255 → 1.
  wood.setAttribute(
    'color',
    new BufferAttribute(
      new Uint8Array([255, 128, 0, 255, 128, 0, 255, 255, 255, 0, 0, 255]),
      3,
      true,
    ),
  );
  wood.setIndex([0, 1, 2, 0, 2, 3]);
  const woodMat = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0 });
  woodMat.name = 'wood';
  woodMat.color.setRGB(0.5, 0.5, 0.5);
  scene.add(new Mesh(wood, woodMat));
  const metal = new BufferGeometry();
  metal.setAttribute(
    'position',
    new BufferAttribute(new Float32Array([0, 0.5, 0, 0.1, 0.5, 0, 0, 0.6, 0]), 3),
  );
  metal.setAttribute(
    'normal',
    new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3),
  );
  const metalMat = new MeshStandardMaterial({ roughness: 0.4, metalness: 1 });
  metalMat.name = 'metal';
  metalMat.color.setRGB(0.2, 0.3, 0.4);
  const top = new Mesh(metal, metalMat);
  top.position.set(0, 0.1, 0); // a node transform, baked in
  scene.add(top);
  return { scene, lods: [scene], animations: [] };
}

const prop = (asset: string, matrix: Matrix4, interior: boolean): PrefabProp => ({
  asset,
  matrix,
  interior,
  collider: 'box',
});

function drain<T>(job: Generator<void, T, void>): T {
  for (;;) {
    const r = job.next();
    if (r.done) return r.value;
  }
}

describe('poi props', () => {
  it('bakes a model into parts by material with its bounds', () => {
    const baked = bakePropModel(fakeModel());
    expect(baked.parts.map((p) => p.name)).toEqual(['wood', 'metal']);
    const [wood, metal] = baked.parts;
    expect(wood?.color?.[0]).toBeCloseTo(1, 5);
    expect(wood?.color?.[1]).toBeCloseTo(128 / 255, 5);
    expect(wood?.look.color[0]).toBeCloseTo(0.5, 5);
    expect(metal?.color).toBeNull();
    expect(metal?.look).toMatchObject({ roughness: 0.4, metalness: 1 });
    // The metal's node offset is in its positions.
    expect(metal?.position[1]).toBeCloseTo(0.6, 5);
    expect(baked.box?.center[0]).toBeCloseTo(0, 5);
    expect(baked.box?.center[1]).toBeCloseTo(0.35, 5);
    expect(baked.box?.half).toEqual([
      expect.closeTo(0.5, 5),
      expect.closeTo(0.35, 5),
      expect.closeTo(0.2, 5),
    ]);
  });

  it('merges the same geometry whatever its steps, pausing within a large model', () => {
    const models = new Map<string, BakedProp>([['mdl/a', bakePropModel(fakeModel())]]);
    const props = [0, 1, 2, 3, 4, 5].map((i) =>
      prop('mdl/a', new Matrix4().makeTranslation(i, 0, 0), false),
    );
    const steps = (job: Generator<void, unknown, void>): number => {
      let n = 0;
      while (!job.next().done) n++;
      return n;
    };
    expect(steps(mergePoiProps(props, models, 2))).toBeGreaterThan(
      steps(mergePoiProps(props, models)),
    );
    const whole = drain(mergePoiProps(props, models));
    const sliced = drain(mergePoiProps(props, models, 2));
    expect(sliced.triangles).toBe(whole.triangles);
    sliced.meshes.forEach((mesh, i) => {
      const other = whole.meshes[i]?.geometry;
      for (const name of ['position', 'normal', 'color']) {
        expect(mesh.geometry.getAttribute(name).array).toEqual(other?.getAttribute(name).array);
      }
      expect(mesh.geometry.getIndex()?.array).toEqual(other?.getIndex()?.array);
      expect(mesh.geometry.boundingSphere?.radius).toBe(other?.boundingSphere?.radius);
    });
  });

  it('merges placed props per layer and material, in world space, colours × factors', () => {
    const models = new Map<string, BakedProp>([['mdl/a', bakePropModel(fakeModel())]]);
    const turned = new Matrix4()
      .makeTranslation(0, 0, 5)
      .multiply(new Matrix4().makeRotationY(Math.PI / 2));
    const merged = drain(
      mergePoiProps(
        [
          prop('mdl/a', new Matrix4().makeTranslation(10, 0, 0), false),
          prop('mdl/a', turned, true),
          prop('mdl/a', new Matrix4().makeTranslation(-3, 0, 0), true),
          prop('mdl/missing', new Matrix4(), true),
        ],
        models,
      ),
    );
    expect(merged.missing).toBe(1);
    expect(merged.meshes.map((m) => `${m.layer}:${m.name}`).sort()).toEqual([
      'exterior:metal',
      'exterior:wood',
      'interior:metal',
      'interior:wood',
    ]);
    const mesh = (key: string) => merged.meshes.find((m) => `${m.layer}:${m.name}` === key);
    const exterior = mesh('exterior:wood')?.geometry;
    const p = exterior?.getAttribute('position');
    expect(p?.getX(0)).toBeCloseTo(9.5, 5);
    // Colour × factor: (1, 0.5, 0) × 0.5.
    const c = exterior?.getAttribute('color');
    expect(c?.getX(0)).toBeCloseTo(0.5, 5);
    expect(c?.getY(0)).toBeCloseTo((128 / 255) * 0.5, 5);
    // An uncoloured part is its factor.
    const m = mesh('interior:metal')?.geometry.getAttribute('color');
    expect([m?.getX(0), m?.getY(0), m?.getZ(0)]).toEqual([
      expect.closeTo(0.2, 5),
      expect.closeTo(0.3, 5),
      expect.closeTo(0.4, 5),
    ]);
    // Two interior props in one mesh: the second's indices are offset past the first's vertices.
    const interior = mesh('interior:wood')?.geometry;
    expect(interior?.getAttribute('position').count).toBe(8);
    expect(interior?.getIndex()?.count).toBe(12);
    expect(interior?.getIndex()?.getX(6)).toBe(4);
    // The turned prop: its local +x runs along world −z; normals turn with it.
    expect(interior?.getAttribute('position').getZ(0)).toBeCloseTo(5 + 0.5, 5);
    const n = new Vector3().fromBufferAttribute(
      interior?.getAttribute('normal') as BufferAttribute,
      0,
    );
    expect(n.y).toBeCloseTo(1, 5);
    expect(merged.triangles).toBe(2 * 3 + 1 * 3);
    expect(merged.bytes).toBeGreaterThan(0);
    expect(merged.looks.get('wood')?.roughness).toBeCloseTo(0.8, 5);
  });

  it('swaps placeholder prop boxes for the model’s bounds, keeping given boxes', () => {
    const prefab = PoiPrefabSchema.parse({
      id: 'prefab:props',
      poi: 'poi:props',
      props: [
        { asset: 'mdl/a', position: [1, 0, 2], yawDeg: 90, scale: 2 },
        {
          asset: 'mdl/a',
          position: [5, 0, 0],
          box: { center: [0, 0.1, 0], half: [0.1, 0.1, 0.1] },
        },
        { asset: 'mdl/a', position: [8, 0, 0], collider: 'none' },
        { asset: 'mdl/missing', position: [9, 0, 0] },
      ],
      colliders: [{ center: [0, 1, -5], half: [3, 1, 0.2], surface: 'stone' }],
    });
    const build: PoiBuild = drain(buildPoi(prefab, { x: 100, y: 10, z: 50, yawDeg: 0 }));
    const models = new Map<string, BakedProp>([['mdl/a', bakePropModel(fakeModel())]]);
    const before = build.colliders;
    const after = withPropBounds(build, prefab, models);
    expect(after).toHaveLength(before.length);
    // The prefab's extra box stays last and unchanged.
    expect(after.at(-1)).toEqual(before.at(-1));
    // The first prop's placeholder (a 0.5 m cube × 2) becomes the model's bounds × 2, turned 90°.
    const placeholder = PREFAB_DEFAULTS.propBoxM / 2;
    const first = before.length - 1 - 3;
    expect(before[first]?.half).toEqual([placeholder * 2, placeholder * 2, placeholder * 2]);
    const swapped = after[first];
    expect(swapped?.half).toEqual([
      expect.closeTo(1, 5),
      expect.closeTo(0.7, 5),
      expect.closeTo(0.4, 5),
    ]);
    expect(swapped?.center).toEqual([
      expect.closeTo(101, 5),
      expect.closeTo(10 + 0.7, 5),
      expect.closeTo(52, 5),
    ]);
    // Turned 90° about +y.
    expect(Math.abs(swapped?.rotation[1] ?? 0)).toBeCloseTo(Math.SQRT1_2, 5);
    // The given box and the missing model's placeholder stay.
    expect(after[first + 1]).toEqual(before[first + 1]);
    expect(after[first + 2]).toEqual(before[first + 2]);
  });

  it('loads each model once, reports failures and releases what it holds', async () => {
    const released: string[] = [];
    const errors: string[] = [];
    const load = loadPropModels(
      ['mdl/a', 'mdl/bad'],
      (id) => (id === 'mdl/bad' ? Promise.reject(new Error('404')) : Promise.resolve(fakeModel())),
      (id) => released.push(id),
      (id) => errors.push(id),
    );
    expect(load.settled).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(load.settled).toBe(true);
    expect([...load.models.keys()]).toEqual(['mdl/a']);
    expect(load.failed).toEqual(['mdl/bad']);
    expect(errors).toEqual(['mdl/bad']);
    load.release();
    load.release();
    expect(released).toEqual(['mdl/a']);
  });

  it('releases a model that arrives after release', async () => {
    const released: string[] = [];
    let resolve: (m: LoadedModel) => void = () => {};
    const load = loadPropModels(
      ['mdl/a'],
      () =>
        new Promise<LoadedModel>((r) => {
          resolve = r;
        }),
      (id) => released.push(id),
      () => {},
    );
    load.release();
    resolve(fakeModel());
    await new Promise((r) => setTimeout(r, 0));
    expect(released).toEqual(['mdl/a']);
    expect(load.models.size).toBe(0);
  });

  it('makes one material per name for both layers: wet by userData.wet, faded by userData.fade', () => {
    const look = { color: [1, 1, 1] as const, opacity: 0.3, roughness: 0.5, metalness: 0 };
    const flame = uniform(6);
    const base = { look, tuning: BUILDINGS_TUNING.props, flame, wetness: uniform(0.5) };
    const wood = createPropMaterial({ ...base, name: 'wood' });
    expect(wood.name).toBe('prop:wood');
    expect(wood.maskNode).not.toBeNull();
    expect(wood.colorNode).not.toBeNull();
    const glass = createPropMaterial({ ...base, name: 'glass' });
    expect(glass.transparent).toBe(true);
    expect(glass.depthWrite).toBe(false);
    expect(propCastsShadow('glass')).toBe(false);
    const fire = createPropMaterial({ ...base, name: 'flame' });
    expect(fire.type).toBe('MeshBasicNodeMaterial');
    expect(fire.maskNode).not.toBeNull();
    expect(propCastsShadow('flame')).toBe(false);
    expect(propCastsShadow('wood')).toBe(true);
    for (const m of [wood, glass, fire]) m.dispose();
  });
});
