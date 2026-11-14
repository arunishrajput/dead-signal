import { AUDIO_TUNING } from '@content/tuning/audio';

type Placeholder = typeof AUDIO_TUNING.voice.placeholder;

/** Which register a speaker's blips sit in (P15.8b). */
export function speakerPitch(
  speaker: string,
  t: Placeholder = AUDIO_TUNING.voice.placeholder,
): number {
  if (speaker === 'child-vikram' || speaker === 'ghost-child') return t.pitchHz.child;
  if (speaker === 'sharda' || speaker === 'vetala' || speaker === 'kamini' || speaker === 'ghost') {
    return t.pitchHz.high;
  }
  if (speaker === 'bhola' || speaker === 'bhairav' || speaker === 'ghost-man') return t.pitchHz.low;
  return t.pitchHz.mid;
}

/** How long a placeholder for this subtitle lasts, s: about the time it takes to say. */
export function placeholderSeconds(
  text: string,
  t: Placeholder = AUDIO_TUNING.voice.placeholder,
): number {
  return Math.min(t.maxS, Math.max(t.minS, t.baseS + text.length * t.perCharS));
}

/** A small deterministic hash of a line's id (its blips' jitter). */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Placeholder audio for a line with no recording yet (pure, P15.8b; BUILD_PLAN "synth beeps plus
 * subtitles"): soft sine blips at a speaking rhythm, a pause at each word gap, a falling contour
 * per phrase, in the speaker's register; deterministic per line. Mono samples at `sampleRate`.
 */
export function placeholderSamples(
  lineId: string,
  text: string,
  speaker: string,
  sampleRate: number,
  t: Placeholder = AUDIO_TUNING.voice.placeholder,
): Float32Array<ArrayBuffer> {
  const seconds = placeholderSeconds(text, t);
  const out = new Float32Array(Math.ceil(seconds * sampleRate));
  const base = speakerPitch(speaker, t);
  const words = text.split(/\s+/).filter((w) => w.length > 0);
  let seed = hash(lineId);
  const rand = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const blipN = Math.round(t.blipS * sampleRate);
  // Syllables: about one per three letters of each word; a word gap is half a syllable.
  let at = 0.08;
  const end = seconds - 0.2;
  outer: for (const word of words) {
    const syllables = Math.max(1, Math.round(word.length / 3));
    for (let k = 0; k < syllables; k++) {
      if (at >= end) break outer;
      const contour = 1.08 - 0.16 * (at / seconds);
      const hz = base * contour * (0.94 + 0.12 * rand());
      const start = Math.floor(at * sampleRate);
      for (let i = 0; i < blipN && start + i < out.length; i++) {
        const u = i / blipN;
        const env = Math.sin(Math.PI * u) ** 2;
        out[start + i] = t.peak * env * Math.sin((2 * Math.PI * hz * i) / sampleRate);
      }
      at += t.syllableS * (0.85 + 0.3 * rand());
    }
    at += t.syllableS * 0.5;
  }
  return out;
}
