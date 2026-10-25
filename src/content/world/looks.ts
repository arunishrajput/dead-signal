/**
 * Art-direction colours (GDD §13) for procedural materials, as sRGB `#rrggbb`: the pastel
 * lime-washes, plaster, slate-grey stone, tin, monsoon soil, and the colours weathering grows.
 */
export const LOOKS = {
  limewash: { skyBlue: '#86a9c2', mint: '#9cc3a8', pink: '#d0a2a4', white: '#d8d2c4' },
  plaster: '#b3a28a',
  stone: '#6e7175',
  tin: '#8a9096',
  soil: '#5c4c3b',
  rust: { dark: '#3a1d0f', light: '#8f4b21' },
  moss: { dark: '#2e3a1d', light: '#5a6a30' },
  grime: '#3a3128',
  /** Flat terrain colours per ground material (the untextured terrain, and texture tints). */
  ground: { grass: '#4b5a33', forestFloor: '#3b3326', mud: '#4a3a2b', gravel: '#77736c' },
} as const;
