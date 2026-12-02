/**
 * The story's still figures (P17.2–P17.5, `figure` steps): the Vetala hanging in the bargad and
 * clinging to the mast (brief P17-T2's poses), Sharda at her microphone and with a finger to her
 * lips (brief P17-T3's). Each model, and the Vetala's face material (painted with radio static).
 */
export const STORY_FIGURES = {
  'vetala-hang': { asset: 'mdl/vetala-hang-01', staticFace: 'vetala-face' },
  'vetala-cling': { asset: 'mdl/vetala-cling-01', staticFace: 'vetala-face' },
  'sharda-mic': { asset: 'mdl/sharda-mic-01', staticFace: null },
  'sharda-hush': { asset: 'mdl/sharda-hush-01', staticFace: null },
} as const;

export type StoryFigureId = keyof typeof STORY_FIGURES;
