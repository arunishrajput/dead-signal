import type { DocumentInput } from '../schemas/document.schema';

/**
 * Night 3's papers (P17.1, GDD §2.3, §4 "Kothi", §10): the Rawat haveli's. The pact ledger kept by
 * the family's munshi since 1902 (tale 13, a reading in the prayer room), Kamini's diary of 1979
 * (tale 12), the 1952 deed that gave Jan Vani its land on a condition, the old Thakur's letter to
 * his son Dinesh, Dinesh's note pushed under his door, and the PHC's notice at the baoli. Hindi as a
 * hill family and a 1980s office wrote it; the deed in a registrar's English.
 */
export const NIGHT3_PAPERS: readonly DocumentInput[] = [
  {
    // On the prayer room's lectern: the ledger (read at its spot).
    id: 'doc:pact-ledger',
    style: 'handwritten',
    original: 'hi',
    title: { hi: 'रावत कुल का वचन-खाता', en: 'The Rawats’ ledger of the vow' },
    from: { hi: 'मुंशी, रावत हवेली', en: 'The munshi, Rawat haveli' },
    date: 'सन् १९०२ —',
    tale: 'tale:13',
    flag: 'flag:n3.ledger-read',
    body: {
      hi: [
        'श्रावण अमावस, सन् १९०२। ठाकुर हरि सिंह रावत ने बरगद के नीचे वचन दिया: हर साल एक नाम, कहा जाए और अपने मालिक के कानों से सुना जाए। बदले में पहाड़ पर न अकाल पड़े, न महामारी फैले।',
        '१९०२ — गंगू, मुनादी वाला।\n१९०३ — रामी, धोबन।\n१९०४ — केसर सिंह, चौकीदार।\n(पन्ने पर पन्ना, हर साल एक पंक्ति, हर पंक्ति के आगे एक छोटा सा निशान।)\n१९५२ — रिज पर स्टेशन बना। अब से नाम रेडियो पर पढ़ा जाएगा, “आधी रात की चिट्ठियाँ” में।\n१९५३ — मोती लाल, डाकिया।',
        '१९७९ — लाडो, कामिनी बहू की बेटी (नामकरण से पहले)।\n(उसी पंक्ति के नीचे, दूसरी स्याही में:) बहू, बावड़ी में।\n१९८१ — मोहन नेगी, लाइनमैन, रिले स्टेशन।\n१९८२ — बिशन सिंह, ग्वाला।\n१९८५ — पार्वती, रसोई।',
        '१९८६ — लिफ़ाफ़ा स्टेशन भेजा, दिनेश के हाथ।\n(इसके आगे कोई निशान नहीं। बाक़ी पन्ने ख़ाली।)',
      ],
      en: [
        'Shravan Amavasya, 1902. Thakur Hari Singh Rawat gave his word beneath the bargad: one name each year, spoken aloud and heard by its owner’s own ears. In return, no famine shall fall on the hill and no epidemic spread.',
        '1902 — Gangu, the town crier.\n1903 — Rami, washerwoman.\n1904 — Kesar Singh, watchman.\n(Page after page, one line a year, a small tick beside every line.)\n1952 — the station built on the ridge. From now on the name is read on the radio, in “Midnight Letters”.\n1953 — Moti Lal, postman.',
        '1979 — Lado, daughter-in-law Kamini’s girl (before her naming).\n(Under the same line, in another ink:) The bride, in the baoli.\n1981 — Mohan Negi, lineman, relay station.\n1982 — Bishan Singh, cowherd.\n1985 — Parvati, kitchen.',
        '1986 — the envelope sent to the station, by Dinesh’s hand.\n(No tick beside it. The pages after are blank.)',
      ],
    },
  },
  {
    // On Kamini's dressing table in the zenana.
    id: 'doc:kamini-diary',
    style: 'handwritten',
    original: 'hi',
    title: { hi: 'कामिनी की डायरी', en: 'Kamini’s diary' },
    from: { hi: 'कामिनी रावत', en: 'Kamini Rawat' },
    date: '१९७९',
    tale: 'tale:12',
    flag: 'flag:n3.diary-read',
    body: {
      hi: [
        'माघ, १९७९। लाडो आज पंद्रह दिन की हुई। बाबूजी कहते हैं, नामकरण सावन के बाद करेंगे। सावन के बाद क्यों? पूछो तो घर में सब चुप हो जाते हैं। बाबूजी पूजा-घर में ताला लगाकर रखते हैं। रुक्मिणी कहती है, उसके पहिए उस साल पर लगे हैं जिस साल यह पहाड़ ख़रीदा गया था। अकाल वाला साल। बैठक में बड़े ठाकुर की तस्वीर के नीचे लिखा है।',
        'सावन। मैंने खाता देख लिया। इस साल की पंक्ति में मेरी बच्ची का नाम लिखा है। मेरी लाडो का। वो तो अभी बोलती भी नहीं।',
        'मैंने बाबूजी के पैर पकड़े। बोले, रावत वचन नहीं तोड़ते। अमावस की रात मुझे रसोई में बंद कर दिया और उसके पालने के पास रेडियो रख दिया। सुबह कहा, बुख़ार था।',
        'बावड़ी का पानी बहुत शांत है। रात को वहाँ से कोई लोरी गाता है। मैं उसे ढूँढने जा रही हूँ।',
      ],
      en: [
        'Magh, 1979. Lado is fifteen days old today. Babuji says her naming will be after Shravan. Why after Shravan? Ask, and the whole house goes quiet. Babuji keeps the prayer room locked. Rukmini says its wheels are set to the year this hill was bought. The famine year. It is written under the old Thakur’s portrait in the baithak.',
        'Shravan. I have seen the ledger. On this year’s line is my baby’s name. My Lado’s. She can’t even talk yet.',
        'I held Babuji’s feet. He said Rawats do not break their word. On the night of the new moon they locked me in the kitchen and put a radio beside her cradle. In the morning they said: a fever.',
        'The water in the baoli is very still. At night someone sings a lullaby down there. I am going to look for her.',
      ],
    },
  },
  {
    // On the baithak's takht: the deed that gave the station its land.
    id: 'doc:station-deed',
    style: 'typed',
    original: 'en',
    title: { hi: 'दान-पत्र: कालाघाट रिज की भूमि', en: 'Deed of gift: land on Kalaghat ridge' },
    from: { hi: 'उप-निबंधक कार्यालय, कालाघाट', en: 'Office of the Sub-Registrar, Kalaghat' },
    date: '3.3.1952',
    body: {
      hi: [
        'यह दान-पत्र 3 मार्च 1952 को रावत हवेली, कालाघाट के ठाकुर भैरव सिंह रावत (दाता) और केंद्र सरकार की प्रसारण सेवा जन वाणी (आदाता) के बीच किया गया।',
        'दाता आदाता को उत्तरी रिज पर रिले स्टेशन और उसके मस्तूल के लिए 6 एकड़ भूमि देता है, और काल घाट पर वह पट्टी जिसमें मस्तूल के अर्थ रेडियल दबाए जाएँगे।',
        'शर्त 7। आदाता हर वर्ष श्रावण अमावस की रात, स्टेशन के देर रात के कार्यक्रम में, दाता परिवार के नाम से एक पत्र बिना किसी बदलाव के पढ़कर प्रसारित करेगा। यह शर्त भूमि के साथ चलेगी।',
      ],
      en: [
        'THIS DEED OF GIFT is made on the third day of March 1952 between Thakur Bhairav Singh Rawat of Rawat Haveli, Kalaghat (the Donor) and the broadcasting service of the Union Government, Jan Vani (the Donee).',
        'The Donor gives the Donee six acres on the north ridge for a relay station and its mast, and the strip at Kaal Ghat in which the mast’s earth radials shall be buried.',
        'CONDITION 7. The Donee shall broadcast, every year on the night of Shravan Amavasya, in the station’s late programme, one letter in the name of the Donor’s family, read without alteration. This condition runs with the land.',
      ],
    },
  },
  {
    // On the safe in the prayer room: the old Thakur's letter to his son.
    id: 'doc:bhairav-letter',
    style: 'handwritten',
    original: 'hi',
    title: { hi: 'ठाकुर साहब का पत्र', en: 'A letter from the Thakur' },
    from: { hi: 'तुम्हारा पिता, भैरव सिंह रावत', en: 'Your father, Bhairav Singh Rawat' },
    date: 'श्रावण, १९८४',
    body: {
      hi: [
        'दिनेश, इस साल का लिफ़ाफ़ा हमेशा की तरह भेज रहा हूँ। इसे खोलना मत। शारदा से पढ़वाना। लोग उसकी आवाज़ पर कान लगाते हैं, और नाम का सुना जाना ज़रूरी है।',
        'मैंने भी यही किया, मेरे पिता ने भी। पहाड़ हरा है, बीमारी दूर है। हिसाब सीधा है। याद रखना, वह दो ही बार पुकार सकता है।',
      ],
      en: [
        'Dinesh, I am sending this year’s envelope as always. Do not open it. Have Sharda read it. People put their ears to her voice, and the name must be heard.',
        'I did the same, and my father before me. The hill is green, the sickness far away. The arithmetic is simple. Remember: it can only call twice.',
      ],
    },
  },
  {
    // On the stool outside Dinesh's barricaded door, by his tape recorder.
    id: 'doc:dinesh-note',
    style: 'handwritten',
    original: 'hi',
    title: { hi: 'दरवाज़े के नीचे से', en: 'Pushed under the door' },
    from: { hi: 'दिनेश', en: 'Dinesh' },
    body: {
      hi: [
        'जो भी हो, रेडियो बंद रखना। वो आवाज़ शारदा की नहीं है। शारदा कभी इतनी मीठी नहीं बोलती थी।',
        'मैंने सिर्फ़ लिफ़ाफ़ा दिया था। टेप सुन लो, सब उसमें है। दरवाज़ा मत खटखटाना।',
      ],
      en: [
        'Whoever you are, keep your radio off. That voice isn’t Sharda’s. Sharda never spoke that sweetly.',
        'All I did was hand over the envelope. Listen to the tape, it’s all on it. Don’t knock.',
      ],
    },
  },
  {
    // Nailed in the baoli's top niche: the PHC's notice of August 1986.
    id: 'doc:baoli-notice',
    style: 'printed',
    original: 'hi',
    title: { hi: 'सूचना: बावड़ी का पानी', en: 'Notice: the stepwell’s water' },
    from: { hi: 'चिकित्सा अधिकारी, प्रा. स्वा. केंद्र कालाघाट', en: 'Medical Officer, PHC Kalaghat' },
    date: '9.8.86',
    body: {
      hi: [
        'सूचना। रावत हवेली की बावड़ी का पानी पीने, नहाने या कपड़े धोने के काम में न लें। पानी में हैज़ा पाया गया है।',
        'पानी उबालकर पिएँ। दस्त होने पर तुरंत स्वास्थ्य केंद्र आएँ। आदेश से।',
      ],
      en: [
        'NOTICE. Do not use the water of the Rawat haveli’s stepwell for drinking, bathing or washing clothes. Cholera has been found in it.',
        'Boil all drinking water. Come to the health centre at once with diarrhoea. By order.',
      ],
    },
  },
];
