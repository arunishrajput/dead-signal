import { ScareLibrarySchema } from '../schemas/scare.schema';

/**
 * The scare library (P14.3, GDD §9.1): the Horror Director picks from these by class, pacing,
 * context tags and budgets (`game/ai/director/`). Every sound is a recording already in the
 * asset pipeline or one of the ambience's calls; more recordings (a dog that stops, a bicycle
 * bell, weeping) can join later. Fear spikes in BPM; stingers only where something is seen.
 */
export const SCARES = ScareLibrarySchema.parse([
  // --- ambient: small sounds, safe exploration --------------------------------------------------
  {
    id: 'scare:distant-crying',
    class: 'ambient',
    fear: 6,
    note: "A baby's cry far off in the dark: there are no babies here.",
    forbids: ['indoors'],
    actions: [
      {
        kind: 'sound',
        asset: 'sfx/chudail-lure-cry-01',
        place: { at: 'around', distanceM: [55, 80] },
        falloff: 'far',
        gain: 0.55,
      },
    ],
  },
  {
    id: 'scare:tin-roof-steps',
    class: 'ambient',
    fear: 10,
    note: 'Someone walks across a tin roof above, slowly, and stops.',
    actions: [
      {
        kind: 'sound',
        asset: 'sfx/step-tin-01',
        place: { at: 'above', distanceM: [4, 7] },
        heightM: 4,
        repeat: 2,
        intervalS: 0.9,
        falloff: 'near',
      },
      {
        kind: 'sound',
        delayS: 2.1,
        asset: 'sfx/step-tin-03',
        place: { at: 'above', distanceM: [3, 5] },
        heightM: 4,
        repeat: 2,
        intervalS: 1.1,
        falloff: 'near',
      },
    ],
  },
  {
    id: 'scare:dog-stops',
    class: 'ambient',
    fear: 4,
    note: 'A dog barks somewhere in the empty town, then stops all at once.',
    requires: ['night'],
    actions: [{ kind: 'ambience', shot: 'shot:dog' }],
  },
  {
    id: 'scare:jackals',
    class: 'ambient',
    fear: 4,
    note: 'Jackals howl across the valley.',
    requires: ['night', 'outdoors'],
    actions: [{ kind: 'ambience', shot: 'shot:jackals' }],
  },
  {
    id: 'scare:owl',
    class: 'ambient',
    fear: 2,
    weight: 0.6,
    note: 'An owl, close.',
    requires: ['night', 'outdoors'],
    actions: [{ kind: 'ambience', shot: 'shot:owl' }],
  },
  {
    id: 'scare:timber-creak',
    class: 'ambient',
    fear: 5,
    note: 'Wood creaks behind you, as if under a weight.',
    actions: [
      {
        kind: 'sound',
        asset: 'sfx/creak-wood-01',
        place: { at: 'behind', distanceM: [3, 6] },
        falloff: 'near',
      },
    ],
  },
  {
    id: 'scare:latch',
    class: 'ambient',
    fear: 7,
    note: "A latch lifts on a door near you. Nobody's there.",
    requires: ['door-near'],
    actions: [
      {
        kind: 'sound',
        asset: 'sfx/latch-metal-01',
        place: { at: 'door', distanceM: [0, 0], withinM: 20 },
        falloff: 'near',
      },
    ],
  },
  {
    id: 'scare:pages',
    class: 'ambient',
    fear: 6,
    note: 'Pages turn in an empty room.',
    requires: ['indoors'],
    actions: [
      {
        kind: 'sound',
        asset: 'sfx/page-turn-02',
        place: { at: 'side', distanceM: [3, 6] },
        repeat: 2,
        intervalS: 1.4,
        falloff: 'near',
      },
    ],
  },
  {
    id: 'scare:cloth',
    class: 'ambient',
    fear: 9,
    note: 'Cloth rustles right behind your shoulder, a sari brushing past.',
    actions: [
      {
        kind: 'sound',
        asset: 'sfx/cloth-02',
        place: { at: 'behind', distanceM: [1.2, 2] },
        falloff: 'near',
        gain: 0.8,
      },
    ],
  },
  // --- environmental: the world moves ----------------------------------------------------------
  {
    id: 'scare:door-slam',
    class: 'environmental',
    major: true,
    fear: 22,
    stinger: 'hit',
    note: 'A door near you slams shut.',
    requires: ['door-open-near'],
    actions: [{ kind: 'door', action: 'slam', withinM: 25 }],
  },
  {
    id: 'scare:door-opens',
    class: 'environmental',
    fear: 12,
    note: 'A shut door swings open by itself, slowly, creaking.',
    requires: ['door-shut-near'],
    actions: [
      { kind: 'door', action: 'open', withinM: 18 },
      {
        kind: 'sound',
        delayS: 0.3,
        asset: 'sfx/creak-wood-02',
        place: { at: 'door', distanceM: [0, 0], withinM: 18 },
        falloff: 'near',
      },
    ],
  },
  {
    id: 'scare:lights-die',
    class: 'environmental',
    major: true,
    fear: 20,
    stinger: 'rise',
    note: 'The streetlights die one after another toward you.',
    requires: ['night', 'outdoors', 'lamplit'],
    actions: [{ kind: 'lights', radiusM: 70, intervalS: 0.8 }],
  },
  {
    id: 'scare:lightning-near',
    class: 'environmental',
    fear: 12,
    note: 'Lightning strikes close: for a moment everything is lit.',
    requires: ['outdoors'],
    forbids: ['weather:clear', 'weather:overcast', 'weather:fog-bank'],
    actions: [{ kind: 'lightning', distanceM: [120, 220] }],
  },
  {
    id: 'scare:radio-on',
    class: 'environmental',
    fear: 14,
    note: 'A radio in a shut shop switches on by itself: a voice, then nothing.',
    requires: ['radio-near'],
    actions: [
      {
        kind: 'voice',
        line: 'line:test-backup',
        place: { at: 'radio', distanceM: [0, 0], withinM: 40 },
      },
    ],
  },
  {
    id: 'scare:thunder-far',
    class: 'environmental',
    fear: 4,
    note: 'Thunder rolls far off over the ridges.',
    requires: ['outdoors'],
    forbids: ['weather:clear'],
    actions: [{ kind: 'lightning', distanceM: [900, 1600] }],
  },
  // --- apparitions: what's there and isn't -------------------------------------------------------
  {
    id: 'scare:sharda-far',
    class: 'apparition',
    fear: 16,
    stinger: 'rise',
    note: 'A woman at the end of the road, never fully lit. Gone when you look too long.',
    actions: [
      { kind: 'apparition', figure: 'sharda', place: { at: 'ahead', distanceM: [22, 34] } },
    ],
  },
  {
    id: 'scare:child',
    class: 'apparition',
    fear: 16,
    stinger: 'rise',
    note: 'A child in a school uniform standing off to the side.',
    actions: [
      {
        kind: 'apparition',
        figure: 'child',
        place: { at: 'side', distanceM: [12, 20] },
        vanishM: 8,
      },
    ],
  },
  {
    id: 'scare:shade-standing',
    class: 'apparition',
    fear: 14,
    note: 'A Listener stands where none was.',
    actions: [{ kind: 'apparition', figure: 'shade', place: { at: 'ahead', distanceM: [14, 22] } }],
  },
  {
    id: 'scare:figure-behind',
    class: 'apparition',
    fear: 20,
    stinger: 'none',
    note: "Someone stands behind you. When you turn, they're there a moment, then not.",
    actions: [
      {
        kind: 'sound',
        asset: 'sfx/cloth-04',
        place: { at: 'behind', distanceM: [5, 7] },
        falloff: 'near',
      },
      {
        kind: 'apparition',
        figure: 'sharda',
        place: { at: 'behind', distanceM: [6, 9] },
        gazeS: 0.6,
        stingOnSight: true,
        lifeS: 15,
      },
    ],
  },
  // --- audio-psych ---------------------------------------------------------------------------
  {
    id: 'scare:echo-steps',
    class: 'audio-psych',
    fear: 18,
    note: 'Your footsteps go on a few steps after you stop.',
    actions: [{ kind: 'echo-steps', steps: 3 }],
  },
  {
    id: 'scare:knocks',
    class: 'audio-psych',
    fear: 14,
    note: 'Three knocks on a door near you. Then three more, closer.',
    requires: ['door-near'],
    actions: [
      {
        kind: 'sound',
        asset: 'sfx/door-close-04',
        place: { at: 'door', distanceM: [0, 0], withinM: 25 },
        repeat: 3,
        intervalS: 0.55,
        gain: 0.5,
        falloff: 'near',
      },
      {
        kind: 'sound',
        delayS: 4,
        asset: 'sfx/door-close-04',
        place: { at: 'behind', distanceM: [3, 4] },
        repeat: 3,
        intervalS: 0.55,
        gain: 0.6,
        falloff: 'near',
      },
    ],
  },
  {
    id: 'scare:breath-behind',
    class: 'audio-psych',
    fear: 15,
    note: "A creak, then cloth, right behind you: something leaning close. Nothing's there.",
    actions: [
      {
        kind: 'sound',
        asset: 'sfx/creak-wood-03',
        place: { at: 'behind', distanceM: [1, 1.6] },
        falloff: 'near',
        gain: 0.6,
      },
      {
        kind: 'sound',
        delayS: 0.8,
        asset: 'sfx/cloth-01',
        place: { at: 'behind', distanceM: [0.8, 1.2] },
        falloff: 'near',
        gain: 0.7,
      },
    ],
  },
  // --- object-memory -------------------------------------------------------------------------
  {
    id: 'scare:kettle-moved',
    class: 'object-memory',
    fear: 12,
    note: 'A kettle sits on the ground behind you. Look away again and it has moved.',
    actions: [
      { kind: 'object', model: 'mdl/kettle-01', place: { at: 'behind', distanceM: [4, 6] } },
    ],
  },
  {
    id: 'scare:lantern-moved',
    class: 'object-memory',
    fear: 12,
    note: "A hurricane lantern where you just walked. It wasn't there.",
    actions: [
      {
        kind: 'object',
        model: 'mdl/lantern-hurricane-01',
        place: { at: 'behind', distanceM: [3, 5] },
      },
    ],
  },
  {
    id: 'scare:stool-moved',
    class: 'object-memory',
    fear: 10,
    note: 'A stool set out behind you, as if for someone to sit and watch.',
    requires: ['indoors'],
    actions: [
      { kind: 'object', model: 'mdl/stool-wood-01', place: { at: 'behind', distanceM: [2.5, 4] } },
    ],
  },
  // --- jump (rare) ---------------------------------------------------------------------------
  {
    id: 'scare:chudail-drop',
    class: 'jump',
    major: true,
    fear: 45,
    stinger: 'hit',
    note: 'The Chudail drops into the path ahead, screams, and is gone.',
    requires: ['night', 'outdoors'],
    actions: [
      { kind: 'creature', creature: 'chudail', place: { at: 'ahead', distanceM: [7, 10] } },
    ],
  },
  {
    id: 'scare:face-close',
    class: 'jump',
    major: true,
    fear: 40,
    stinger: 'none',
    note: "Turn round: a woman's shape right there, an arm's length off, then nothing.",
    actions: [
      {
        kind: 'apparition',
        figure: 'sharda',
        place: { at: 'behind', distanceM: [1.4, 2] },
        vanishM: 0.6,
        gazeS: 0.35,
        stingOnSight: true,
        lifeS: 20,
      },
    ],
  },
  // --- meta (very rare) ------------------------------------------------------------------------
  {
    id: 'scare:dial-drift',
    class: 'meta',
    fear: 0,
    weight: 0.3,
    cooldownS: 3600,
    note: "The next time you pause, the menu's dial drifts to 1008 kHz.",
    actions: [{ kind: 'meta', what: 'dial', dialKhz: 1008 }],
  },
  {
    id: 'scare:slot-name',
    class: 'meta',
    fear: 0,
    weight: 0.3,
    cooldownS: 3600,
    note: 'The next time you look at your saves, a slot\'s name flickers to "VIKRAM NEGI — 1986".',
    actions: [{ kind: 'meta', what: 'slot' }],
  },
]);
