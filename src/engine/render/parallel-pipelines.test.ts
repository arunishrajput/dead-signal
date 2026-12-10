import { describe, expect, it } from 'vitest';
import { compileInParallel, parallelPipelines } from './parallel-pipelines';

type Sink = { push(p: Promise<unknown>): number };

/**
 * A stand-in for three's pipeline cache: `getForRender` with a list starts a compile that settles
 * when the test says so, and pushes its promise; without one it compiles at once.
 */
function fakeRenderer() {
  const resolvers: (() => void)[] = [];
  let synchronous = 0;
  class Pipelines {
    getForRender(_renderObject: unknown, promises: Sink | null = null): void {
      if (!promises) {
        synchronous++;
        return;
      }
      promises.push(new Promise<void>((resolve) => resolvers.push(resolve)));
    }
    updateForRender(renderObject: unknown): void {
      this.getForRender(renderObject);
    }
  }
  const pipelines = new Pipelines();
  return {
    renderer: { _pipelines: pipelines },
    pipelines,
    resolvers,
    synchronous: () => synchronous,
  };
}

/** Lets pending promise callbacks run. */
const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('compileInParallel', () => {
  it('hands every pipeline the compile asks for to one list, then waits for them all', async () => {
    const { renderer, pipelines, resolvers } = fakeRenderer();
    const perObject: number[] = [];
    let done = false;
    // compileAsync's shape: each object's own list, awaited before the next object.
    const compiling = compileInParallel(renderer, async () => {
      for (let i = 0; i < 3; i++) {
        const own: Promise<unknown>[] = [];
        pipelines.getForRender({ i }, own);
        perObject.push(own.length);
        await Promise.all(own);
      }
    }).then(() => {
      done = true;
    });
    await flush();
    // The walk went through without waiting on any one compile.
    expect(perObject).toEqual([0, 0, 0]);
    expect(resolvers).toHaveLength(3);
    expect(done).toBe(false);
    resolvers[0]?.();
    resolvers[1]?.();
    await flush();
    expect(done).toBe(false);
    resolvers[2]?.();
    await compiling;
    expect(done).toBe(true);
  });

  it('puts three’s own method back, even when the compile throws', async () => {
    const { renderer, pipelines } = fakeRenderer();
    await expect(
      compileInParallel(renderer, async () => {
        throw new Error('compile failed');
      }),
    ).rejects.toThrow('compile failed');
    expect(Object.hasOwn(pipelines, 'getForRender')).toBe(false);
  });

  it('leaves draws (no list) compiling as before', async () => {
    const { renderer, pipelines, synchronous } = fakeRenderer();
    await compileInParallel(renderer, async () => {
      pipelines.updateForRender({});
    });
    expect(synchronous()).toBe(1);
  });

  it('just runs the compile on a renderer without a pipeline cache', async () => {
    let ran = false;
    await compileInParallel({}, async () => {
      ran = true;
    });
    expect(ran).toBe(true);
  });
});

describe('parallelPipelines', () => {
  it('compiles what draws meet without blocking, counts them, and restores', async () => {
    const { renderer, pipelines, resolvers, synchronous } = fakeRenderer();
    const parallel = parallelPipelines(renderer);
    pipelines.updateForRender({});
    pipelines.updateForRender({});
    expect(parallel.pending()).toBe(2);
    expect(synchronous()).toBe(0);
    resolvers[0]?.();
    await flush();
    expect(parallel.pending()).toBe(1);
    parallel.restore();
    expect(Object.hasOwn(pipelines, 'updateForRender')).toBe(false);
    pipelines.updateForRender({});
    expect(synchronous()).toBe(1);
  });
});
