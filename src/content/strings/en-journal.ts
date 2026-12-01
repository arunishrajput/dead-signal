/**
 * The journal's strings (P15.1), spread into `en.journal`: Vikram's pocket diary of what he's
 * doing (objectives), the tales he's gathered and the notes he jots. Every objective, tale and
 * note in content has its text here (a content test checks).
 */
export const enJournal = {
  title: 'Diary',
  titleHi: 'डायरी',
  /** The overlay's label for screen readers. */
  label: "Vikram's diary: what to do, the tales, notes",
  tabs: {
    objectives: 'To do',
    objectivesHi: 'करना है',
    tales: 'Tales',
    talesHi: 'कहानियाँ',
    notes: 'Notes',
    notesHi: 'नोट',
  },
  /** Headings inside the objectives page. */
  now: 'Now',
  done: 'Done',
  optional: 'If I can',
  empty: {
    objectives: 'Nothing written yet.',
    tales: 'No tales yet. The radio, old tapes and letters keep them.',
    notes: 'No notes yet.',
  },
  /** "7 of 25". */
  talesCount: '{n} of {total}',
  /** The completion tracker under the tales' heading (P16.7). */
  tracker: { papers: 'Papers', broadcasts: 'Broadcasts', shrines: 'Shrine lamps' },
  /** A tale not found yet: its number only. */
  taleUnknown: '…',
  /** The hint under the tabs. */
  keys: '← → pages · ↑ ↓ entries · J or Esc to close',
  objectives: {
    'objective:prologue.reach-dhaba': {
      title: "Get to Bhola's dhaba",
      detail: 'The jeep is dead at the barricade. The dhaba is down the road, at the junction.',
    },
    'objective:prologue.answer-phone': {
      title: 'Answer the phone',
      detail: 'The PCO phone in the booth is ringing. Nobody else is here to pick it up.',
    },
    'objective:prologue.take-radio': {
      title: 'Take my mother’s radio',
      detail: 'Bhola kept it for eleven years. It’s on the rack in the hall, beside his.',
    },
    'objective:prologue.light-shrine': {
      title: 'Light the lamp at the shrine',
      detail:
        'The Deep Sthaan down the old road, toward the barricade. She always lit it, he says.',
    },
    'objective:prologue.rest': {
      title: 'Sleep in the hall',
      detail: 'On the bench. Bhola won’t open his door. The tower can wait till tomorrow.',
    },
    'objective:n1.reach-relay': {
      title: 'Shut the relay down',
      detail: 'The station is up the service road, on the ridge. Its tower is still on the air.',
    },
    'objective:n1.fix-fuse': {
      title: 'Bring the power back',
      detail: 'Bhola says the line ran from the bazaar transformer. The fuse box is on its pole.',
    },
    'objective:n1.midnight': {
      title: 'Be at the chowk by midnight',
      detail: 'The broadcast comes at midnight. My watch will stop at 11:55 until I get there.',
    },
    'objective:n1.riddle': {
      title: 'Answer the riddle',
      detail: 'It asks, and I answer on the dial: tune to the word and hold it.',
    },
    'objective:n2.letters': {
      title: 'Find where the letters went',
      detail: 'Bhola says everyone wrote to her. The post office is beside the bazaar.',
    },
    'objective:n2.switchboard': {
      title: 'Put the call through',
      detail:
        'The exchange is upstairs. A line on the board has dropped. Someone is still calling.',
    },
    'objective:n2.phc': {
      title: 'The health centre',
      detail: 'The cholera of ’86. The PHC is at the end of the lane past the Talkies.',
    },
    'objective:n2.midnight': {
      title: 'Be at the exchange by midnight',
      detail: 'The phones will ring at midnight. Bhola said he would call.',
    },
    'objective:n2.riddle': {
      title: 'Answer the riddle',
      detail: 'The voices say words on the dial. One of them is the answer.',
    },
    'objective:n3.haveli': {
      title: 'Find Dinesh Rawat',
      detail:
        'She said Dinesh-ji gave her an envelope. The Rawat haveli is up the drive past the post office.',
    },
    'objective:n3.prayer-room': {
      title: 'Open the locked room',
      detail:
        'A brass lock with four wheels, off the inner court. The Thakurs kept something there.',
    },
    'objective:n3.ledger': {
      title: 'Read what they kept',
      detail: 'Whatever the Rawats locked away, it has dates in it.',
    },
    'objective:n3.baoli': {
      title: 'Go down into the baoli',
      detail: 'The stepwell below the terrace, where Kamini drowned. The valves let the water out.',
    },
    'objective:n3.payal': {
      title: 'Give the payal back',
      detail: 'Her daughter’s anklet. Leave it on the baoli’s steps, with a lit lamp.',
    },
    'objective:n3.midnight': {
      title: 'Be at the haveli by midnight',
      detail: 'Dinesh Rawat is hiding in the haveli. Tonight it reads his name.',
    },
    'objective:n3.riddle': {
      title: 'Answer the riddle',
      detail: 'Tune to the word and hold it. A wrong word costs a tale.',
    },
    'objective:n4.ghat': {
      title: 'Go to Kaal Ghat',
      detail:
        'The cremation ground across the iron bridge, where the mast’s copper is buried. The bargad.',
    },
    'objective:n4.bargad': {
      title: 'Face what hangs in the bargad',
      detail: 'Under the great banyan at the ghat. Whatever speaks in her voice is there.',
    },
    'objective:n4.mashaal': {
      title: 'Carry fire',
      detail: 'The Pishach keep back from fire. One pyre at the ghat still smoulders.',
    },
    'objective:n4.midnight': {
      title: 'Be at Kaal Ghat by midnight',
      detail: 'Across the iron bridge, under the bargad.',
    },
    'objective:n4.riddle': {
      title: 'Answer the riddle',
      detail: 'It cannot lie. It must ask.',
    },
    'objective:n5.home': {
      title: 'Go home',
      detail: 'The staff quarters below the station. We lived there, she and I.',
    },
    'objective:n5.power': {
      title: 'Start the generator',
      detail: 'The station’s diesel. It needs fuel, its starting handle, and the knack.',
    },
    'objective:n5.climb': {
      title: 'Climb the mast',
      detail: 'Up to the feeder. If I can cut the tower off, it ends.',
    },
    'objective:n5.midnight': {
      title: 'Be in the studio at midnight',
      detail: 'The last broadcast. Her microphone.',
    },
    'objective:n5.sabotage': {
      title: 'Break its throat',
      detail: 'The tower is its throat. The transmitter’s switch, while it still speaks.',
    },
    'objective:n5.names': {
      title: 'Read the new names',
      detail: 'Her microphone. Names of the living, read into it, and I live.',
    },
    'objective:n5.answer': {
      title: 'Answer it, or don’t',
      detail: 'Some questions are answered by the stories you carry.',
    },
    'objective:story.tales': {
      title: 'Gather the 25 tales',
      detail: 'Every tale gives a name back.',
    },
  },
  /** Who tells each tale (or who it's about) and its title. */
  tales: {
    'tale:01': { teller: 'Gurnam Singh, trucker', title: 'The Truck That Kept Running' },
    'tale:02': { teller: 'The tailor of the bazaar', title: "The Tailor's Measurements" },
    'tale:03': { teller: 'The projectionist, Rajmahal Talkies', title: 'The Last Reel' },
    'tale:04': { teller: 'The boy at the tea stall', title: 'The Glass Left Behind' },
    'tale:05': { teller: 'The postmaster', title: 'Letters Never Sent' },
    'tale:06': { teller: 'The exchange operator', title: 'The Trunk Call' },
    'tale:07': { teller: 'The schoolteacher', title: 'The Bell Tower' },
    'tale:08': { teller: 'The PHC nurse', title: 'No Saline' },
    'tale:09': { teller: 'The bus conductor', title: 'The Last Bus Down' },
    'tale:10': { teller: 'Bisht, the radio repairman', title: 'Valves' },
    'tale:11': { teller: 'The haveli cook', title: 'Salt in Everything' },
    'tale:12': { teller: 'Kamini Rawat', title: 'The Stepwell' },
    'tale:13': { teller: 'The Rawats’ munshi', title: 'One Name a Year' },
    'tale:14': { teller: 'The washerwoman at the baoli', title: 'Clothes That Never Dry' },
    'tale:15': { teller: 'The bride', title: 'The Half-Decorated Mandap' },
    'tale:16': { teller: 'The keeper of the pyres', title: 'Without Rites' },
    'tale:17': { teller: 'The bell-ringer of the mandir', title: 'The Unrung Bell' },
    'tale:18': { teller: 'The boatman', title: 'The River Takes No Fare' },
    'tale:19': { teller: 'A girl who counted names', title: 'Counting' },
    'tale:20': { teller: 'Mohan Negi, lineman', title: 'The Mast' },
    'tale:21': { teller: 'The night engineer', title: 'Dead Air' },
    'tale:22': { teller: 'The announcer before Sharda', title: 'Midnight Letters' },
    'tale:23': { teller: 'Dinesh Rawat', title: 'The Name in the Envelope' },
    'tale:24': { teller: 'Sharda Negi', title: 'A Lullaby with a Rule' },
    'tale:25': { teller: 'The Vetala', title: 'The King Who Did Not Answer' },
  },
  notes: {
    'note:prologue.barricade':
      'Landslide barricade on the old highway. The jeep won’t start. Walking from here.',
    'note:prologue.broadcast': 'The truck’s radio was playing it. 1008. Her voice.',
    'note:n1.gate-chained': 'Relay station gate: chained, padlocked. No power on the line.',
    'note:n1.mast-lights': 'The mast’s red lights are blinking. With no power.',
    'note:n1.fuse-blown':
      'Bazaar transformer, LT fuse box: one carrier’s wire burnt through. Needs fuse wire.',
    'note:n2.letters':
      'The post office: sacks of letters to “Midnight Letters”. Never sent on. Hundreds of names.',
    'note:n2.switchboard':
      'The station’s line was 1. Bhola’s dhaba, 23. She called him every night.',
    'note:n2.bhola-gone': 'Bhola’s line: his chair creaking, then the dial tone. Kaka is gone.',
    'note:n1.power-back': 'Power’s back in the bazaar. Not up at the station. Not that way.',
    'note:n3.dusk':
      'Her last call: “Dinesh-ji gave me an envelope.” Dinesh Rawat. The haveli, past the post office.',
    'note:n3.dinesh':
      'Someone is alive in the haveli. Upstairs, behind a door he won’t open. Dinesh.',
    'note:n3.plaque': 'Thakur Hari Singh Rawat. The famine, सन् १९०२. The year the hill was saved.',
    'note:n3.prayer-open': 'The locked room’s wheels: १९०२. It opened.',
    'note:n3.ledger':
      'A ledger. One name every year since 1902. 1979: Kamini’s daughter. 1981: Mohan Negi. My father.',
    'note:n3.reels': 'The old Thakur on tape: it calls twice. A third call is beyond it.',
    'note:n3.valves': 'The baoli’s valves let the water out, a landing at a time.',
    'note:n3.too-deep': 'The steps go on under black water. Too deep. The valves.',
    'note:n3.third-call':
      'Her lullaby, down at the bottom: the third time, it will be your mother. Not it. Her.',
    'note:n3.payal': 'A child’s payal. लाडो, 1979. Kamini’s girl. It belongs at the baoli.',
    'note:n3.pacified':
      'I left the payal and a lamp on her steps. She sang. She won’t hurt me now.',
    'note:n3.dinesh-gone': 'It read his name. His door stands open. His radio is still on.',
    'note:n4.dusk':
      'The deed: the mast’s copper is buried at Kaal Ghat. Across the iron bridge, under the bargad.',
    'note:n4.bridge': 'Someone tied a letter to the bridge’s railing. The river below, black.',
    'note:n4.mashaal':
      'A mashaal, lit at the pyre that never went out. The Pishach keep back from fire.',
    'note:n4.mashaal-burnt': 'The mashaal has burnt down to the bamboo.',
    'note:n4.pack': 'Kaal Ghat is theirs. The burned without rites. Fire, the beam, salt.',
    'note:n4.vetala':
      'It hangs in the bargad. It speaks in her voice, and it cannot lie. “Your mother gave me a town.”',
    'note:n4.memory':
      'I was there. Nine, burning with fever. Everyone sat by their radios. She saw me through the glass.',
    'note:n4.gap': 'The register: Neelam Negi… Vimla Pant. Between them, me. She skipped one name.',
    'note:n5.dusk':
      'The last night. The relay station on the ridge, and the quarters below it where we lived.',
    'note:n5.home': 'The Negis’ quarter. Our home. I don’t remember any of it.',
    'note:n5.keys': 'Father’s station keys, on their nail by the door. One is for the wicket.',
    'note:n5.no-fuel': 'The generator’s day-tank is dry. There’ll be diesel somewhere.',
    'note:n5.no-crank': 'A diesel with no starting handle. It hangs somewhere near.',
    'note:n5.crank': 'Crank it, and wait for the cough. Crank on the cough.',
    'note:n5.power': 'The generator caught. The station has power for the first time since ’86.',
    'note:n5.feeder':
      'The feeder up the mast was cut. Cut in ’86. The tower speaks with no power at all.',
    'note:n5.studio': 'The studio. Her chair. The microphone is live.',
    'note:any.ears': 'When it reads names: cover your ears (V). Don’t hear yours.',
    'note:any.second-call': 'If it calls twice, don’t answer. Don’t turn around.',
  },
} as const;
