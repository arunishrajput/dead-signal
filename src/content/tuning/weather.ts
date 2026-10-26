import type { WeatherTuning } from '../schemas/weather.schema';

/**
 * The monsoon's weather states (P7.1, GDD §6.3, §13): what each does to the sky, the light, rain,
 * wetness, fog, wind and lightning. Validated by `WeatherTuningSchema` in tests. The schedule of
 * which night has which weather is `content/world/weather.ts`. Tweak live with `?debug` (the
 * Weather folder), then copy here.
 */
export const WEATHER_TUNING: WeatherTuning = {
  states: {
    // Rare and precious (Night 3's gibbous moon): thin cloud, the ground still damp.
    clear: {
      cloudCover: 0.15,
      light: 1,
      rain: 0,
      wetness: 0.15,
      fogDensity: 0.0041,
      fogLayer: 0,
      fogLayerHeightM: 20,
      wind: 0.25,
      lightning: 0,
    },
    overcast: {
      cloudCover: 0.85,
      light: 0.35,
      rain: 0,
      wetness: 0.3,
      fogDensity: 0.005,
      fogLayer: 0.004,
      fogLayerHeightM: 20,
      wind: 0.4,
      lightning: 0,
    },
    drizzle: {
      cloudCover: 0.92,
      light: 0.28,
      rain: 0.25,
      wetness: 0.65,
      fogDensity: 0.0065,
      fogLayer: 0.008,
      fogLayerHeightM: 20,
      wind: 0.35,
      lightning: 0,
    },
    rain: {
      cloudCover: 1,
      light: 0.2,
      rain: 0.7,
      wetness: 0.9,
      fogDensity: 0.0085,
      fogLayer: 0.01,
      fogLayerHeightM: 20,
      wind: 0.6,
      lightning: 0.2,
    },
    // Night 5's mast climb.
    storm: {
      cloudCover: 1,
      light: 0.12,
      rain: 1,
      wetness: 1,
      fogDensity: 0.01,
      fogLayer: 0.01,
      fogLayerHeightM: 20,
      wind: 1.1,
      lightning: 4,
    },
    // A bank of cloud sitting in the valley: no rain, the light gone milky, the floor drowned.
    'fog-bank': {
      cloudCover: 0.7,
      light: 0.4,
      rain: 0,
      wetness: 0.45,
      fogDensity: 0.0055,
      fogLayer: 0.06,
      fogLayerHeightM: 18,
      wind: 0.1,
      lightning: 0,
    },
  },
  windows: {
    cloudCover: [0, 0.7],
    light: [0.3, 1],
    rain: [0.35, 1],
    wetness: [0.35, 1],
    fogDensity: [0, 1],
    fogLayer: [0, 1],
    fogLayerHeightM: [0, 1],
    wind: [0, 0.8],
    lightning: [0.6, 1],
  },
  defaultBlendS: 90,
  wetPerS: 1 / 45,
  wetBase: 0.15,
  dryPerS: 1 / 600,
};
