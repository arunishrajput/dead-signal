import type { SpeakerId, VoiceCast } from '../schemas/voice-script.schema';
import { VoicesSchema } from '../schemas/voice-script.schema';

/**
 * The casting table (P15.8, ADR-0009): speaker → ElevenLabs voice, model and settings, so every
 * line regenerates identically. Voices from the ElevenLabs Voice Library, found with
 * `node scripts/audio/vo-voices.ts --language hi …` on 2026-11-14; no cloned real people (the
 * account's own cloned voices are never used). The owner approves the casting (MANUAL_SETUP M15.1).
 *
 * Eleven v4 has no style or speed control ("Style and Speed sliders are not available"), so style
 * stays 0 and delivery is directed by each line's audio tags; stability is kept to 0, 0.5 or 1.0
 * (Eleven v3's three modes), which every model accepts.
 */
export const VOICES: Readonly<Record<SpeakerId, VoiceCast>> = VoicesSchema.parse({
  sharda: {
    voiceId: 'CjPc03RwvecE9KrYONtU',
    voiceName: 'Ritu Rathore - Soulful, Expressive',
    model: 'eleven_v4',
    settings: { stability: 0.5, similarityBoost: 0.8, style: 0, speakerBoost: true },
    note: 'Warm, clear standard Hindi storyteller, middle-aged: the late-night voice of Aadhi Raat (GDD §3: warm, wry, devastated). Alternative for the audition: "Kahani - Deep, Calm and Serious" (ZthnDvLLxYzM9qeFVSJe), older and more maternal.',
  },
  vetala: {
    voiceId: 'CjPc03RwvecE9KrYONtU',
    voiceName: 'Ritu Rathore - Soulful, Expressive',
    model: 'eleven_v4',
    settings: { stability: 0, similarityBoost: 0.95, style: 0, speakerBoost: true },
    note: "Sharda's own voice: the Vetala wears it (GDD §3), so the player can't tell them apart by timbre. Stability 0 lets the delivery drift a little too smooth, too even; similarity 0.95 keeps the mask perfect. The slight doubling of GDD §12 belongs to the game's mix.",
  },
  bhola: {
    voiceId: 'iBRcUZbbi4hxPMzDCm71',
    voiceName: 'Grandpa Danish - Rasped and Nostalgic',
    model: 'eleven_v4',
    settings: { stability: 0.5, similarityBoost: 0.75, style: 0, speakerBoost: true },
    note: "Old Hindi male with a gentle rasp: Bhola Kaka, 70, the dhaba owner who drinks and remembers (GDD §3). Listen for warmth under the gruffness; he's Sharda's friend and Vikram's only ally.",
  },
  jaiswal: {
    voiceId: 'r4w9F7WTUMdlJZ7AGzNU',
    voiceName: 'UmeshRana - Mature, Clear',
    model: 'eleven_v4',
    settings: { stability: 0.5, similarityBoost: 0.75, style: 0, speakerBoost: true },
    note: 'Mature, clear, authoritative Hindi male: the station chief in Dehradun, brisk and official on a trunk line, worried underneath.',
  },
  vikram: {
    voiceId: 'ITmeaielDhvl5crAIo41',
    voiceName: 'Aditya Rathore - Soulful, Expressive',
    model: 'eleven_v4',
    settings: { stability: 0.5, similarityBoost: 0.75, style: 0, speakerBoost: true },
    note: 'Young, calm, soft-spoken Hindi male: Vikram, 20, quiet and practical, who mutters short lines to himself (GDD §3). Also the Nishi in his own voice on later nights.',
  },
  'child-vikram': {
    voiceId: 'Pbk8E6dlpCANrnpOLIns',
    voiceName: 'Mishi - Children Animation videos',
    model: 'eleven_v4',
    settings: { stability: 0.5, similarityBoost: 0.75, style: 0, speakerBoost: true },
    note: "A soft, natural child's voice (adult-performed, gender-neutral) for Vikram at 9, fevered, on Shravan Amavasya 1986 (GDD §4, Night 4). Chosen over the bubbly cartoon voices: he is ill and frightened.",
  },
  dinesh: {
    voiceId: 'SdEzf4T2Rt3V64Z91nLJ',
    voiceName: 'Kunal Agarwal - Narrator',
    model: 'eleven_v4',
    settings: { stability: 0, similarityBoost: 0.75, style: 0, speakerBoost: true },
    note: 'Expressive Hindi male with dramatic range: Dinesh Rawat, the station manager who has hidden in the haveli for eleven years, half mad (GDD §3). Stability 0 for the fraying edges; his 1986 tapes are steadier.',
  },
  announcer: {
    voiceId: 'iLpGCYkFnnGoa4bBSlqm',
    voiceName: 'Nazir Qureshi - Senior Matured Narrator',
    model: 'eleven_v4',
    settings: { stability: 1, similarityBoost: 0.75, style: 0, speakerBoost: true },
    note: "A seasoned narrator's voice with radio and theatre in it: the Jan Vani announcer of the 1960s-80s, formal and even (stability 1).",
  },
  ghost: {
    voiceId: 'NU0iY2ULYR4TzJYPOm31',
    voiceName: 'Manoj Kumari - Mature',
    model: 'eleven_v4',
    settings: { stability: 0.5, similarityBoost: 0.75, style: 0, speakerBoost: true },
    note: "A natural, unperformed Hindi woman of about fifty: the town's women on the ghost broadcasts and the phones (the schoolteacher, the nurse, the operator).",
  },
  kamini: {
    voiceId: 'oHNJagRZ2LQEfZb2CEkb',
    voiceName: 'Roohi - Breathy, Soft and Whisper',
    model: 'eleven_v4',
    settings: { stability: 0, similarityBoost: 0.75, style: 0, speakerBoost: true },
    note: 'A young, breathy, whispering Hindi woman: Kamini, the Chudail, luring and grieving her daughter (GDD §3, §8.1). Played with care: a mother first, a monster second.',
  },
  'ghost-man': {
    voiceId: '6sr4YqJdI4ZmHVkYiuso',
    voiceName: 'Das - Hindi',
    model: 'eleven_v4',
    settings: { stability: 0.5, similarityBoost: 0.75, style: 0, speakerBoost: true },
    note: "Plain, conversational North Indian male Hindi: the town's men on the ghost broadcasts and tapes (the tailor, the projectionist, the postmaster, Gurnam).",
  },
  'ghost-child': {
    voiceId: 'VOGEEZj2Kly5dP9LrQy8',
    voiceName: 'Munni - Animated Kid Character',
    model: 'eleven_v4',
    settings: { stability: 0.5, similarityBoost: 0.75, style: 0, speakerBoost: true },
    note: "A real-sounding child, stumbles and all: the town's children on the dial and the phones.",
  },
  bhairav: {
    voiceId: '6Z5iST9MV6ETJweKYiob',
    voiceName: 'Ajay - Wise, Intense, Calm',
    model: 'eleven_v4',
    settings: { stability: 0.5, similarityBoost: 0.75, style: 0, speakerBoost: true },
    note: "Deep, intense and calm: Thakur Bhairav Singh Rawat on his private recordings, keeping the pact as if it were a ledger's arithmetic. Menace through calm, never shouting.",
  },
});
