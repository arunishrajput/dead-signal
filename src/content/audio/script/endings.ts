import type { ScriptLineInput } from '../../schemas/voice-script.schema';

/**
 * The finale and the endings (GDD §5): the Third Call (GDD §2.4 rule 3), A: Bujh Gaya, B: Nayi
 * Awaaz, C: Teesri Pukaar with Sharda's memorial broadcast, the secret Haan ending and the
 * post-credits radio.
 */
export const ENDING_LINES: readonly ScriptLineInput[] = [
  // The Third Call: two from the Nishi in her voice (answer either and you die), then hers.
  {
    id: 'line:third-call-1',
    speaker: 'sharda',
    chapter: 'n5',
    hi: 'विक्रम…',
    roman: 'Vikram…',
    en: 'Vikram…',
    direction:
      'The Nishi wearing her voice: perfect, even, from behind. Identical to call 2’s pitch.',
    radio: false,
    use: 'Finale: call 1 in the silence (the Nishi)',
  },
  {
    id: 'line:third-call-2',
    speaker: 'sharda',
    chapter: 'n5',
    hi: 'विक्रम… बेटा।',
    roman: 'Vikram… beta.',
    en: 'Vikram… beta.',
    direction: 'The Nishi again, closer: flawless, unbreathing.',
    radio: false,
    use: 'Finale: call 2 in the silence (the Nishi)',
  },
  {
    id: 'line:third-call-3',
    speaker: 'sharda',
    chapter: 'n5',
    hi: 'विक्रम… बेटा… विक्रम।',
    roman: 'Vikram… beta… Vikram.',
    en: 'Vikram… beta… Vikram.',
    direction:
      'Hers: cracked, alive, a breath between the words, a mother calling her child in from the dark. The only call that isn’t perfect.',
    radio: false,
    use: 'Finale: the third call, the real one (answer it: ending C)',
  },
  {
    id: 'line:sharda-main-hoon',
    speaker: 'sharda',
    chapter: 'epilogue',
    hi: 'मैं हूँ।',
    roman: 'Main hoon.',
    en: 'Here I am.',
    direction: 'To the Vetala, giving herself freely in his place: quiet, certain, unafraid.',
    radio: false,
    use: 'Ending C: Sharda gives herself (GDD §2.4 rule 2)',
  },

  // A: Bujh Gaya. The transmitter sabotaged while it speaks; the lender calls its loan home.
  {
    id: 'line:ending-a-1',
    speaker: 'vetala',
    chapter: 'epilogue',
    hi: 'मेरा गला… तुमने मेरा गला तोड़ दिया।',
    en: 'My throat… you’ve broken my throat.',
    direction: 'Her voice tearing apart into many, out of sync, then thinning.',
    radio: true,
    use: 'Ending A: the transmitter dies mid-broadcast',
  },
  {
    id: 'line:ending-a-2',
    speaker: 'vetala',
    chapter: 'epilogue',
    hi: 'पर उधार… उधार तो लौटाना पड़ता है।',
    en: 'But a loan… a loan must be repaid.',
    direction: 'Fading, still polite (GDD §2.4 rule 6).',
    radio: true,
    use: 'Ending A: the lender’s last act',
  },
  {
    id: 'line:ending-a-3',
    speaker: 'vetala',
    chapter: 'epilogue',
    hi: 'घर आ जाओ, विक्रम।',
    roman: 'Ghar aa jao, Vikram.',
    en: 'Come home, Vikram.',
    direction: 'Dawn, the radio in his lap hissing: in Sharda’s voice, gentle, final.',
    radio: true,
    use: 'Ending A: at the milestone at dawn',
  },

  // B: Nayi Awaaz. He reads the new names; the debt is refinanced.
  {
    id: 'line:ending-b-1',
    speaker: 'vetala',
    chapter: 'epilogue',
    hi: 'माइक तुम्हारा है, शारदा के बेटे। नए नाम पढ़ो, और जियो।',
    en: 'The microphone is yours, son of Sharda. Read new names, and live.',
    direction: 'Generous, delighted, a host handing over the show.',
    radio: true,
    use: 'Ending B: the Vetala offers the microphone',
  },
  {
    id: 'line:ending-b-2',
    speaker: 'vikram',
    chapter: 'epilogue',
    hi: 'पहली चिट्ठी… देहरादून से, जायसवाल जी की।',
    en: 'The first letter… from Dehradun, from Jaiswal-ji.',
    direction: 'Reading the new names: steady, hollow, already falling into his mother’s cadence.',
    radio: true,
    use: 'Ending B: he reads the new names',
  },
  {
    id: 'line:ending-b-3',
    speaker: 'vikram',
    chapter: 'epilogue',
    hi: 'नमस्कार। आधी रात हो गई है। आज की चिट्ठियाँ आई हैं…',
    roman: 'Namaskar. Aadhi raat ho gayi hai. Aaj ki chitthiyan aayi hain…',
    en: 'Good evening. It’s midnight. Today’s letters have arrived…',
    direction:
      'Epilogue, a small relay station somewhere else, a night shift: warm and wry, exactly like his mother.',
    radio: true,
    use: 'Ending B: the epilogue’s last line',
  },

  // C: Teesri Pukaar. He answers the third call; she gives herself; the memorial broadcast.
  {
    id: 'line:ending-c-1',
    speaker: 'vikram',
    chapter: 'epilogue',
    hi: 'हाँ, माँ। मैं यहाँ हूँ।',
    roman: 'Haan, Maa. Main yahan hoon.',
    en: 'Yes, Ma. I’m here.',
    direction: 'Answering the third call: barely a whisper, a child again.',
    radio: false,
    use: 'Ending C: he answers the third call',
  },
  {
    id: 'line:ending-c-2',
    speaker: 'sharda',
    chapter: 'epilogue',
    hi: 'इसे छोड़ दो। मुझे ले लो। मैं अपनी मर्ज़ी से आई हूँ।',
    en: 'Let him go. Take me. I come of my own free will.',
    direction: 'To the Vetala: firm, the voice that read nineteen hundred names without stopping.',
    radio: false,
    use: 'Ending C: Sharda gives herself (before “Main hoon”)',
  },
  {
    id: 'line:ending-c-3',
    speaker: 'sharda',
    chapter: 'epilogue',
    hi: 'नमस्कार, कालाघाट। आज आख़िरी चिट्ठियाँ हैं… सबके नाम, सबकी याद में।',
    en: 'Good evening, Kalaghat. These are the last letters… every name, in memory of everyone.',
    direction: 'Her real on-air voice, free: warm, unhurried, grieving and at peace.',
    radio: true,
    use: 'Ending C: the memorial broadcast of all 1,914 names begins',
  },
  {
    id: 'line:ending-c-4',
    speaker: 'sharda',
    chapter: 'epilogue',
    hi: '…और आख़िरी नाम… विक्रम नेगी। जीते रहो, बेटा।',
    roman: '…aur aakhiri naam… Vikram Negi. Jeete raho, beta.',
    en: '…and the last name… Vikram Negi. Live long, my son.',
    direction:
      'His name as a blessing, a second naamkaran: given, not taken. Dawn; the rain breaks.',
    radio: true,
    use: 'Ending C: the memorial’s last name',
  },

  // Secret: Haan. He answers the Nishi; the Vetala is freed through him.
  {
    id: 'line:ending-secret-1',
    speaker: 'vikram',
    chapter: 'n5',
    hi: 'हाँ?',
    roman: 'Haan?',
    en: 'Yes?',
    direction: 'An ordinary, unguarded “yes?”, as anyone answers a call.',
    radio: false,
    use: 'Secret ending: he answers the Nishi',
  },
  {
    id: 'line:ending-secret-2',
    speaker: 'vetala',
    chapter: 'n5',
    hi: 'शुक्रिया, विक्रम। आख़िर किसी ने जवाब दिया।',
    en: 'Thank you, Vikram. At last, someone answered.',
    direction:
      'Its true voice for the first time: many voices slightly out of sync (layer several takes); delighted, polite.',
    radio: false,
    use: 'Secret ending: the Vetala freed through him',
  },
  {
    id: 'line:post-credits-1',
    speaker: 'vetala',
    chapter: 'epilogue',
    hi: 'आधी रात हो गई है। आज की चिट्ठियाँ… बहुत दूर से आई हैं।',
    en: 'It’s midnight. Today’s letters… have come from very far away.',
    direction:
      'A tea stall radio far away: many voices slightly out of sync (layer several takes). It is free.',
    radio: true,
    use: 'Ending C: post-credits',
  },
];
