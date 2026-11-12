import { formatEntry, log } from '@engine/core/log';
import type { Scheduler } from '@engine/core/scheduler';
import { PHASES } from '@engine/core/scheduler';
import type { PerfSnapshot } from './frame-stats';

/** The `?debug` overlay: stats-gl graphs on top, a text block with timings and the log tail. */
export type DebugOverlay = {
  mountStats(dom: HTMLElement): void;
  setText(text: string): void;
  /** Samples every registered graph once and redraws them (at the overlay's rate). */
  drawGraphs(): void;
  dispose(): void;
};

/** A time graph on the overlay (P14.1: fear; P14.2: the Director's tension). */
export type OverlayGraph = {
  readonly label: string;
  readonly min: number;
  readonly max: number;
  /** Each line's colour (CSS) and how to read it now. */
  readonly series: readonly { readonly name: string; readonly color: string; get(): number }[];
  /** Faint horizontal lines at these values (thresholds). */
  readonly guides?: readonly number[];
  /** Samples kept (one per overlay refresh: 480 at 4 Hz is two minutes). */
  readonly samples?: number;
  /** Background bands: `get` returns an index into `colors` per sample (e.g. a pacing state). */
  readonly bands?: { readonly colors: readonly string[]; get(): number };
};

const GRAPH_W = 300;
const GRAPH_H = 64;
const GRAPH_STYLE = [
  'display:block',
  `width:${GRAPH_W}px`,
  `height:${GRAPH_H}px`,
  'margin-top:4px',
  'background:rgb(0 0 0 / 0.6)',
].join(';');
// Top, right of stats-gl's meters (top-left) and clear of the leva panel (right).
const GRAPHS_STYLE = [
  'position:fixed',
  'left:290px',
  'top:4px',
  'z-index:10000',
  'pointer-events:none',
].join(';');

const graphs = new Map<string, OverlayGraph>();

/** Adds a graph to the overlay; returns a function that removes it. */
export function registerOverlayGraph(key: string, graph: OverlayGraph): () => void {
  graphs.set(key, graph);
  return () => {
    if (graphs.get(key) === graph) graphs.delete(key);
  };
}

type GraphView = {
  readonly graph: OverlayGraph;
  readonly canvas: HTMLCanvasElement;
  readonly data: Float32Array[];
  readonly bands: Int8Array;
  count: number;
  head: number;
};

function drawGraph(v: GraphView): void {
  const ctx = v.canvas.getContext('2d');
  if (!ctx) return;
  const { graph } = v;
  const n = v.data[0]?.length ?? 0;
  const dpr = v.canvas.width / GRAPH_W;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, GRAPH_W, GRAPH_H);
  const x = (i: number): number => GRAPH_W - ((v.count - 1 - i) / Math.max(1, n - 1)) * GRAPH_W;
  const y = (value: number): number =>
    GRAPH_H - ((value - graph.min) / (graph.max - graph.min)) * (GRAPH_H - 12) - 2;
  if (graph.bands) {
    for (let i = 0; i < v.count; i++) {
      const color = graph.bands.colors[v.bands[(v.head - v.count + i + n) % n] ?? 0];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x(i), 0, GRAPH_W / Math.max(1, n - 1) + 1, GRAPH_H);
    }
  }
  ctx.strokeStyle = 'rgb(255 255 255 / 0.15)';
  for (const g of graph.guides ?? []) {
    ctx.beginPath();
    ctx.moveTo(0, y(g));
    ctx.lineTo(GRAPH_W, y(g));
    ctx.stroke();
  }
  graph.series.forEach((series, k) => {
    const data = v.data[k];
    if (!data) return;
    ctx.strokeStyle = series.color;
    ctx.beginPath();
    for (let i = 0; i < v.count; i++) {
      const value = data[(v.head - v.count + i + n) % n] ?? 0;
      if (i === 0) ctx.moveTo(x(i), y(value));
      else ctx.lineTo(x(i), y(value));
    }
    ctx.stroke();
  });
  ctx.font = '10px ui-monospace,Menlo,monospace';
  let lx = 4;
  ctx.fillStyle = '#d6d3c4';
  ctx.fillText(graph.label, lx, 10);
  lx += ctx.measureText(graph.label).width + 8;
  graph.series.forEach((series, k) => {
    const data = v.data[k];
    const last = data && v.count > 0 ? (data[(v.head - 1 + n) % n] ?? 0) : 0;
    const text = `${series.name} ${last.toFixed(last >= 10 ? 0 : 2)}`;
    ctx.fillStyle = series.color;
    ctx.fillText(text, lx, 10);
    lx += ctx.measureText(text).width + 8;
  });
}

// Debug-only UI, so inline styles instead of a CSS module. Bottom-left keeps it clear of the
// leva panel (top-right) and the stats-gl graphs (top-left).
const STYLE = [
  'position:fixed',
  'left:8px',
  'bottom:8px',
  'z-index:10000',
  'margin:0',
  'padding:6px 8px',
  'max-width:min(560px,calc(100vw - 16px))',
  'font:11px/1.35 ui-monospace,SFMono-Regular,Menlo,monospace',
  'color:#d6d3c4',
  'background:rgb(0 0 0 / 0.6)',
  'white-space:pre-wrap',
  'pointer-events:none',
].join(';');

export function createDebugOverlay(): DebugOverlay {
  const text = document.createElement('pre');
  text.setAttribute('style', STYLE);
  text.dataset.testid = 'debug-overlay';
  document.body.appendChild(text);
  const graphBox = document.createElement('div');
  graphBox.setAttribute('style', GRAPHS_STYLE);
  document.body.appendChild(graphBox);
  const views = new Map<string, GraphView>();
  let stats: HTMLElement | null = null;
  return {
    mountStats(dom) {
      stats = dom;
      document.body.appendChild(dom);
    },
    setText(value) {
      text.textContent = value;
    },
    drawGraphs() {
      for (const [key, view] of views) {
        if (graphs.get(key) === view.graph) continue;
        view.canvas.remove();
        views.delete(key);
      }
      for (const [key, graph] of graphs) {
        let view = views.get(key);
        if (!view) {
          const canvas = document.createElement('canvas');
          const dpr = Math.min(2, window.devicePixelRatio || 1);
          canvas.width = GRAPH_W * dpr;
          canvas.height = GRAPH_H * dpr;
          canvas.setAttribute('style', GRAPH_STYLE);
          canvas.dataset.testid = `debug-graph-${key}`;
          graphBox.appendChild(canvas);
          const n = graph.samples ?? 480;
          view = {
            graph,
            canvas,
            data: graph.series.map(() => new Float32Array(n)),
            bands: new Int8Array(n),
            count: 0,
            head: 0,
          };
          views.set(key, view);
        }
        const n = view.data[0]?.length ?? 0;
        graph.series.forEach((series, k) => {
          const data = view.data[k];
          if (data) data[view.head] = series.get();
        });
        if (graph.bands) view.bands[view.head] = graph.bands.get();
        view.head = (view.head + 1) % n;
        view.count = Math.min(n, view.count + 1);
        drawGraph(view);
      }
    },
    dispose() {
      text.remove();
      graphBox.remove();
      stats?.remove();
    },
  };
}

const ms = (value: number): string => value.toFixed(2).padStart(6);

const extraLines = new Map<string, () => string>();

/**
 * Adds a line to the overlay (after the timings), e.g. the player's stamina and noise. Called at
 * the overlay's refresh rate, so it may allocate. Returns a function that removes it.
 */
export function registerOverlayLine(key: string, line: () => string): () => void {
  extraLines.set(key, line);
  return () => {
    if (extraLines.get(key) === line) extraLines.delete(key);
  };
}

/** The overlay's extra lines as they read now (the hitch log's context, P8.5). */
export function overlayLines(): string[] {
  return [...extraLines.values()].map((line) => line());
}

/** The overlay's text: frame summary, per-phase ms, the slowest systems and the log tail. */
export function formatOverlay(scheduler: Scheduler, perf: PerfSnapshot, logLines = 5): string {
  const lines = [
    `fps ${perf.fps.toFixed(0)}  frame ${perf.frameMs.toFixed(1)} ms  p95 ${perf.p95Ms.toFixed(1)}  max ${perf.maxMs.toFixed(1)}  calls ${perf.drawCalls} +${perf.postDrawCalls} post  tris ${(perf.triangles / 1000).toFixed(1)}k`,
    `substeps ${scheduler.ctx.substeps}  dropped ${scheduler.droppedS.toFixed(2)} s${scheduler.paused ? '  PAUSED' : ''}`,
  ];
  let cpu = 0;
  const phases: string[] = [];
  for (let i = 0; i < PHASES.length; i++) {
    const value = scheduler.phaseMs[i] ?? 0;
    cpu += value;
    phases.push(`${PHASES[i]} ${ms(value)}`);
  }
  lines.push(`cpu ${cpu.toFixed(2)} ms │ ${phases.join(' │ ')}`);
  const slowest = scheduler
    .systems()
    .filter((s) => s.enabled)
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 4)
    .map((s) => `${s.id} ${s.ms.toFixed(2)}`);
  if (slowest.length > 0) lines.push(`top: ${slowest.join('  ')}`);
  for (const line of extraLines.values()) lines.push(line());
  const tail = log.tail(logLines);
  if (tail.length > 0) lines.push('', ...tail.map(formatEntry));
  return lines.join('\n');
}
