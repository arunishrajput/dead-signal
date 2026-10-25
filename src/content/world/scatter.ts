import { ScatterRulesSchema } from '../schemas/scatter.schema';

/**
 * What grows and lies in Kalaghat (GDD §6.1, §13; P5.2). Kumaon hill forest: banj oak in the damp
 * valley bottom, chir pine on the dry middle slopes, deodar higher up and in the sacred grove round
 * the Bhairav Mandir; ferns on the forest floor, bushes at the edges, rocks thickest on slopes and
 * the landslide scar, logs, stumps and roots in the forest. Heights are relative to the chowk
 * (river ≈ −20 m, valley floor ≈ 0–20 m, ridges ≈ 100 m, rim 240–330 m).
 */
export const KALAGHAT_SCATTER = ScatterRulesSchema.parse({
  world: 'world:kalaghat',
  layers: [
    {
      id: 'trees',
      spacingM: 4.5,
      biomes: { forest: 0.8, grove: 0.95, meadow: 0.05, town: 0.03, terraces: 0.03, scar: 0.02 },
      height: { min: -100, max: 320, fade: 40 },
      slope: { min: 0, max: 0.26, fade: 0.06 },
      clearance: { roadM: 1.5, channelM: 2, padM: 5 },
      variants: [
        {
          id: 'oak',
          weight: 1,
          biomes: { grove: 0.1 },
          height: { min: -100, max: 40, fade: 40 },
          ground: { 'forest-floor': 1, mud: 0.8, grass: 0.5, gravel: 0.2 },
          scale: [0.8, 1.2],
        },
        {
          id: 'pine',
          weight: 1,
          biomes: { grove: 0.1 },
          height: { min: 10, max: 180, fade: 40 },
          slope: { min: 0.03, max: 1, fade: 0.05, floor: 0.4 },
          scale: [0.85, 1.2],
        },
        {
          id: 'deodar',
          weight: 1,
          // Rare low down (the floor), except in the grove, where the ×20 wins.
          biomes: { grove: 20 },
          height: { min: 50, max: 500, fade: 50, floor: 0.05 },
          scale: [0.8, 1.25],
        },
      ],
    },
    {
      id: 'undergrowth',
      spacingM: 1.7,
      biomes: { forest: 0.55, grove: 0.3, meadow: 0.12, town: 0.04, terraces: 0.08, scar: 0.12 },
      slope: { min: 0, max: 0.4, fade: 0.08 },
      clearance: { roadM: 0.2, channelM: 0, padM: 1.5 },
      avoid: [{ layer: 'trees', radiusM: 1 }],
      variants: [
        {
          id: 'fern',
          weight: 1,
          ground: { 'forest-floor': 1, mud: 0.8, grass: 0.3 },
          scale: [0.7, 1.3],
        },
        {
          id: 'bush',
          weight: 0.6,
          biomes: { meadow: 2, town: 2 },
          ground: { grass: 1, 'forest-floor': 0.6, mud: 0.4, gravel: 0.2 },
          scale: [0.6, 1.2],
        },
      ],
    },
    {
      id: 'rocks',
      spacingM: 3,
      biomes: { forest: 0.1, grove: 0.06, meadow: 0.05, town: 0.02, terraces: 0.03, scar: 0.5 },
      slope: { min: 0.12, max: 1, fade: 0.12, floor: 0.35 },
      clearance: { roadM: 0.1, channelM: -3, padM: 0.5 },
      avoid: [{ layer: 'trees', radiusM: 1 }],
      variants: [
        { id: 'rock', weight: 1, scale: [0.35, 1] },
        {
          id: 'boulder',
          weight: 0.15,
          slope: { min: 0.1, max: 1, fade: 0.1, floor: 0.2 },
          scale: [0.7, 1.5],
        },
      ],
    },
    {
      id: 'debris',
      spacingM: 7,
      biomes: { forest: 0.18, grove: 0.12, scar: 0.15, meadow: 0.02 },
      slope: { min: 0, max: 0.3, fade: 0.06 },
      clearance: { roadM: 1, channelM: 1, padM: 3 },
      avoid: [
        { layer: 'trees', radiusM: 2.5 },
        { layer: 'rocks', radiusM: 1.5 },
      ],
      variants: [
        { id: 'log', weight: 1, scale: [0.8, 1.2] },
        { id: 'stump', weight: 0.7, scale: [0.8, 1.2] },
        { id: 'roots', weight: 0.5, scale: [0.7, 1.1] },
      ],
    },
  ],
});
