/**
 * English UI strings (CONVENTIONS §7). Components read text by key from here, never inline.
 * Other languages mirror this shape (`satisfies StringTable`).
 */
export const en = {
  unsupported: {
    title: 'Dead Signal can’t run in this browser',
    body: 'It needs a few things this browser doesn’t provide:',
    missing: {
      graphics: 'Hardware-accelerated 3D graphics (WebGPU or WebGL 2)',
      wasm: 'WebAssembly',
    },
    hint: 'Try a current version of Chrome, Edge, Firefox or Safari with hardware acceleration turned on.',
  },
  deviceLost: {
    title: 'The graphics device was lost',
    body: 'The browser lost its connection to the graphics card, and recovering didn’t work. Your saved progress is safe.',
    reload: 'Reload',
  },
} as const;

type Shape<T> = { readonly [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

/** The shape every language table must match. */
export type StringTable = Shape<typeof en>;
