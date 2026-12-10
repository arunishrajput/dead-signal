import { mkdir, writeFile } from 'node:fs/promises';
import { test } from './fixtures.ts';

// The frame-delivery control (P18.8): the perf route's long frames, without the game. A blank
// page draws one full-screen WebGPU shader every frame at a set GPU load and logs every frame's
// interval; trains of frames over 50 ms here come from the machine or the browser, not the game.
// P18.8 found Dev's trains of 66–100 ms frames (0 ms blocking, the GPU and the browser's GPU
// process both near idle through them, about 30 s apart) on this page as in the game.
// `pnpm perf:control` (playwright.perf.config.ts: one worker, 1920×1080, local only). Env:
// `CONTROL_LOAD` the shader's loop count (230 ≈ 45% of the M4 Pro's GPU at 60 fps, about what the
// game takes on High; 0 draws nothing), `CONTROL_SECONDS` (168), `CONTROL_RUNS` (3).

const LOAD = Number(process.env.CONTROL_LOAD ?? 230);
const SECONDS = Number(process.env.CONTROL_SECONDS ?? 168);
const RUNS = Number(process.env.CONTROL_RUNS ?? 3);
const HITCH_MS = 50;
/** Long frames closer together than this are one train. */
const TRAIN_GAP_S = 1.5;
const OUT = 'test-results/frame-control.json';

const PAGE =
  '<!doctype html><meta charset="utf-8"><title>frame control</title><body style="margin:0;background:#000">';

type Train = { atS: number; frames: number[] };
const results: { load: number; seconds: number; frames: number; long: number; trains: Train[] }[] =
  [];

for (let run = 0; run < RUNS; run++) {
  test(`frame control: load ${LOAD}, run ${run + 1}`, async ({ page, renderer }) => {
    test.skip(!!process.env.CI, 'frame delivery is measured on Dev hardware');
    test.skip(renderer !== 'webgpu', 'the control draws with WebGPU');
    test.setTimeout((SECONDS + 60) * 1000);
    await page.route('**/frame-control.html', (route) =>
      route.fulfill({ contentType: 'text/html', body: PAGE }),
    );
    await page.goto('/frame-control.html');
    const dts = await page.evaluate(
      async ([load, seconds]) => {
        const canvas = document.createElement('canvas');
        canvas.width = 1920;
        canvas.height = 1080;
        document.body.appendChild(canvas);
        let draw = (): void => {};
        if (load > 0) {
          const adapter = await navigator.gpu?.requestAdapter();
          if (!adapter) throw new Error('no WebGPU adapter');
          const device = await adapter.requestDevice();
          const context = canvas.getContext('webgpu') as GPUCanvasContext;
          const format = navigator.gpu.getPreferredCanvasFormat();
          context.configure({ device, format });
          const module = device.createShaderModule({
            code: `
              struct U { t: f32 };
              @group(0) @binding(0) var<uniform> u: U;
              @vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
                let p = array(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3));
                return vec4f(p[i], 0, 1);
              }
              @fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
                var c = vec3f(pos.xy / vec2f(1920, 1080), u.t);
                for (var k = 0; k < ${load}; k++) {
                  c = fract(sin(c * 12.9898 + c.yzx * 78.233 + f32(k)) * 43758.5453);
                }
                return vec4f(c, 1);
              }`,
          });
          const pipeline = device.createRenderPipeline({
            layout: 'auto',
            vertex: { module, entryPoint: 'vs' },
            fragment: { module, entryPoint: 'fs', targets: [{ format }] },
          });
          const uniforms = device.createBuffer({
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
          });
          const group = device.createBindGroup({
            layout: pipeline.getBindGroupLayout(0),
            entries: [{ binding: 0, resource: { buffer: uniforms } }],
          });
          const time = new Float32Array(4);
          draw = () => {
            time[0] = performance.now() / 1000;
            device.queue.writeBuffer(uniforms, 0, time);
            const encoder = device.createCommandEncoder();
            const pass = encoder.beginRenderPass({
              colorAttachments: [
                {
                  view: context.getCurrentTexture().createView(),
                  loadOp: 'clear',
                  storeOp: 'store',
                },
              ],
            });
            pass.setPipeline(pipeline);
            pass.setBindGroup(0, group);
            pass.draw(3);
            pass.end();
            device.queue.submit([encoder.finish()]);
          };
        }
        const intervals: number[] = [];
        const start = performance.now();
        let last = start;
        for (;;) {
          const t = await new Promise<number>((resolve) => requestAnimationFrame(resolve));
          if (performance.now() - start > seconds * 1000) break;
          draw();
          intervals.push(Math.round((t - last) * 10) / 10);
          last = t;
        }
        return intervals;
      },
      [LOAD, SECONDS] as const,
    );

    let elapsed = 0;
    const trains: Train[] = [];
    let lastLongS = Number.NEGATIVE_INFINITY;
    for (const ms of dts) {
      elapsed += ms / 1000;
      if (ms <= HITCH_MS) continue;
      const current = trains[trains.length - 1];
      if (current && elapsed - lastLongS < TRAIN_GAP_S) current.frames.push(ms);
      else trains.push({ atS: Math.round(elapsed * 10) / 10, frames: [ms] });
      lastLongS = elapsed;
    }
    const long = trains.reduce((n, t) => n + t.frames.length, 0);
    results.push({ load: LOAD, seconds: SECONDS, frames: dts.length, long, trains });
    console.log(
      `frame control (load ${LOAD}): ${dts.length} frames, ${long} over ${HITCH_MS} ms in ${trains.length} trains` +
        trains
          .map((t) => `\n  at ${t.atS} s: ${t.frames.length} frames [${t.frames.join(', ')}]`)
          .join(''),
    );
  });
}

test.afterAll(async () => {
  if (results.length === 0) return;
  await mkdir('test-results', { recursive: true });
  await writeFile(OUT, JSON.stringify({ date: new Date().toISOString(), results }, null, 2));
});
