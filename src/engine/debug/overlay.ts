import { formatEntry, log } from '@engine/core/log';
import type { Scheduler } from '@engine/core/scheduler';
import { PHASES } from '@engine/core/scheduler';
import type { PerfSnapshot } from './frame-stats';

/** The `?debug` overlay: stats-gl graphs on top, a text block with timings and the log tail. */
export type DebugOverlay = {
  mountStats(dom: HTMLElement): void;
  setText(text: string): void;
  dispose(): void;
};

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
  let stats: HTMLElement | null = null;
  return {
    mountStats(dom) {
      stats = dom;
      document.body.appendChild(dom);
    },
    setText(value) {
      text.textContent = value;
    },
    dispose() {
      text.remove();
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
