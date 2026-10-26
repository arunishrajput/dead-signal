import type { WeatherSchedule } from '../schemas/weather.schema';

/**
 * Each night's weather (P7.1, GDD §4, §6.3): the monsoon leans to drizzle, rain and fog banks;
 * Night 3 clears for its gibbous moon (rare and precious), Night 4 (the new moon) sinks into river
 * mist, and Night 5 builds to the storm of the mast climb. Night 0 is the Prologue's dusk drive.
 * Each night starts at dusk (18:30); its last entry lasts through the skipped day. Blends are real
 * seconds. Validated by `WeatherScheduleSchema` in tests. The Director can override any of it.
 */
export const WEATHER_SCHEDULE: WeatherSchedule = [
  // Prologue (Sanket): rain on the dhaba's tin roof.
  [
    { at: '18:30', weather: 'drizzle' },
    { at: '20:00', weather: 'rain', blendS: 120 },
    { at: '22:30', weather: 'drizzle', blendS: 120 },
    { at: '02:00', weather: 'fog-bank', blendS: 180 },
  ],
  // Night 1 (Shor): the walk into the bazaar.
  [
    { at: '18:30', weather: 'overcast' },
    { at: '19:30', weather: 'drizzle', blendS: 90 },
    { at: '21:00', weather: 'rain', blendS: 120 },
    { at: '23:30', weather: 'drizzle', blendS: 90 },
    { at: '02:30', weather: 'fog-bank', blendS: 180 },
  ],
  // Night 2 (Chitthiyan): fog in the lanes, then rain.
  [
    { at: '18:30', weather: 'fog-bank' },
    { at: '21:00', weather: 'drizzle', blendS: 120 },
    { at: '22:30', weather: 'rain', blendS: 120 },
    { at: '01:30', weather: 'overcast', blendS: 180 },
  ],
  // Night 3 (Kothi): the clouds part for the gibbous moon.
  [
    { at: '18:30', weather: 'overcast' },
    { at: '20:00', weather: 'clear', blendS: 180 },
    { at: '02:00', weather: 'fog-bank', blendS: 240 },
  ],
  // Night 4 (Kaal Ghat): the new moon, pitch black, mist off the river.
  [
    { at: '18:30', weather: 'drizzle' },
    { at: '20:30', weather: 'overcast', blendS: 120 },
    { at: '22:00', weather: 'fog-bank', blendS: 180 },
  ],
  // Night 5 (Aadhi Raat): the storm.
  [
    { at: '18:30', weather: 'overcast' },
    { at: '19:30', weather: 'rain', blendS: 120 },
    { at: '21:00', weather: 'storm', blendS: 180 },
  ],
];
