/**
 * `?debug` chunk map: a small canvas (top left, under the stats-gl graphs) with every chunk
 * coloured by its streaming state (`ChunkStreamer.snapshot`), colliders outlined, and the focus
 * with its view direction. Debug-only UI, drawn a few times a second, so it may allocate.
 */
import { CHUNK_STATES } from './chunk-streamer';

export type GridOverlay = {
  /** Redraws from a snapshot; the focus is in world meters, the view a unit vector (x, z). */
  draw(snapshot: Uint8Array, focusX: number, focusZ: number, viewX: number, viewZ: number): void;
  dispose(): void;
};

/** State colours, indexed like CHUNK_STATES (unloaded is transparent). */
const COLORS: Readonly<Record<(typeof CHUNK_STATES)[number], string>> = {
  unloaded: 'rgb(0 0 0 / 0)',
  requested: '#c9a227',
  generating: '#d9731f',
  generated: '#3a7bd5',
  active: '#3f9a4f',
};

const STYLE = [
  'position:fixed',
  'left:8px',
  'top:64px',
  'z-index:10000',
  'background:rgb(0 0 0 / 0.55)',
  'image-rendering:pixelated',
  'pointer-events:none',
].join(';');

export function createGridOverlay(options: {
  readonly chunksPerSide: number;
  readonly halfExtentM: number;
  /** Canvas pixels per chunk. */
  readonly cellPx?: number;
}): GridOverlay {
  const { chunksPerSide: side, halfExtentM } = options;
  const cell = options.cellPx ?? 6;
  const canvas = document.createElement('canvas');
  canvas.width = side * cell;
  canvas.height = side * cell;
  canvas.setAttribute('style', STYLE);
  canvas.dataset.testid = 'chunk-grid';
  canvas.title = CHUNK_STATES.join(' · ');
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  // North (+z) is up, like the world preview: row cz is drawn at the bottom for cz = 0.
  const px = (x: number): number => ((x + halfExtentM) / (2 * halfExtentM)) * canvas.width;
  const pz = (z: number): number => ((halfExtentM - z) / (2 * halfExtentM)) * canvas.height;

  return {
    draw(snapshot, focusX, focusZ, viewX, viewZ) {
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (let cz = 0; cz < side; cz++) {
        for (let cx = 0; cx < side; cx++) {
          const value = snapshot[cz * side + cx] ?? 0;
          const state = CHUNK_STATES[value & 7] ?? 'unloaded';
          if (state === 'unloaded') continue;
          const x = cx * cell;
          const y = (side - 1 - cz) * cell;
          ctx.fillStyle = COLORS[state];
          ctx.fillRect(x, y, cell - 1, cell - 1);
          if (value & 8) {
            ctx.strokeStyle = '#f2f2f2';
            ctx.strokeRect(x + 0.5, y + 0.5, cell - 2, cell - 2);
          }
        }
      }
      const fx = px(focusX);
      const fz = pz(focusZ);
      ctx.fillStyle = '#ff4d4d';
      ctx.beginPath();
      ctx.arc(fx, fz, 2.5, 0, 2 * Math.PI);
      ctx.fill();
      ctx.strokeStyle = '#ff4d4d';
      ctx.beginPath();
      ctx.moveTo(fx, fz);
      ctx.lineTo(fx + viewX * cell * 2, fz - viewZ * cell * 2);
      ctx.stroke();
    },
    dispose() {
      canvas.remove();
    },
  };
}
