import { describe, expect, it } from 'vitest';
import { pinSceneContext, SCENE_PASS_DEPTH } from './scene-context';

/** A stand-in for three's render contexts: records each lookup's arguments. */
function fakeRenderer() {
  const calls: [unknown, unknown, number][] = [];
  const contexts = {
    get(renderTarget: unknown = null, mrt: unknown = null, callDepth = 0) {
      calls.push([renderTarget, mrt, callDepth]);
      return `${String(renderTarget)}:${String(mrt)}:${callDepth}`;
    },
  };
  return { renderer: { _renderContexts: contexts }, contexts, calls };
}

describe('pinSceneContext', () => {
  it("looks up the pinned target at the scene pass's depth, however deep the render is", () => {
    const { renderer, contexts } = fakeRenderer();
    const target = { name: 'scene' };
    pinSceneContext(renderer, () => target);
    // compileAsync: no depth (0); a draw nested in the post graph: depth 2.
    expect(contexts.get(target, 'mrt')).toBe(contexts.get(target, 'mrt', 2));
    expect(contexts.get(target, 'mrt', 2)).toBe(`[object Object]:mrt:${SCENE_PASS_DEPTH}`);
  });

  it('leaves clears, other targets and the canvas alone', () => {
    const { renderer, contexts, calls } = fakeRenderer();
    const target = { name: 'scene' };
    pinSceneContext(renderer, () => target);
    contexts.get(target, null, -1);
    contexts.get({ name: 'bloom' }, null, 1);
    contexts.get(null, null, 0);
    expect(calls.map((c) => c[2])).toEqual([-1, 1, 0]);
  });

  it('follows the current target (a rebuilt pass) and stops once unpinned', () => {
    const { renderer, contexts, calls } = fakeRenderer();
    let target = { name: 'first' };
    const unpin = pinSceneContext(renderer, () => target);
    target = { name: 'second' };
    contexts.get(target, null, 2);
    unpin();
    contexts.get(target, null, 2);
    expect(calls.map((c) => c[2])).toEqual([SCENE_PASS_DEPTH, 2]);
  });

  it('wraps a renderer once for several pipelines, unpinned in any order', () => {
    const { renderer, contexts, calls } = fakeRenderer();
    const a = { name: 'a' };
    const b = { name: 'b' };
    const unpinA = pinSceneContext(renderer, () => a);
    const unpinB = pinSceneContext(renderer, () => b);
    unpinA();
    contexts.get(a, null, 1);
    contexts.get(b, null, 1);
    unpinB();
    contexts.get(b, null, 1);
    expect(calls.map((c) => c[2])).toEqual([1, SCENE_PASS_DEPTH, 1]);
  });

  it('does nothing on a renderer without render contexts', () => {
    expect(() => pinSceneContext({}, () => null)()).not.toThrow();
  });
});
