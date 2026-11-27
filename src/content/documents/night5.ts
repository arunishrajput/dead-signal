import type { DocumentInput } from '../schemas/document.schema';

/**
 * Night 5's papers (P17.4, GDD §2.3, §4 "Aadhi Raat", §10): in the Negis' quarter, Mohan's letter
 * the night before his last climb (tale 20) and the height marks on the doorframe with a line of
 * her lullaby in pencil beside them (tale 24, a reading); at the station, the announcer before
 * Sharda leaving *Aadhi Raat* (tale 22), the envelope of 1986 in Dinesh's desk (tale 23, a reading)
 * and the transmitter's log of that night.
 */
export const NIGHT5_PAPERS: readonly DocumentInput[] = [
  {
    // In the Negis' front room, in the almirah's drawer or on its shelf.
    id: 'doc:mohan-letter',
    style: 'handwritten',
    original: 'hi',
    title: { hi: 'मोहन की चिट्ठी', en: 'Mohan’s letter' },
    from: { hi: 'मोहन', en: 'Mohan' },
    date: '१९.८.८१',
    tale: 'tale:20',
    body: {
      hi: [
        'शारदा, कल सुबह मस्तूल पर चढ़ना है। ऊपर की बत्ती फिर बुझी है। दिनेश बाबू कहते हैं, इस बार मैं ही जाऊँ। न जाने क्यों मुझी को भेजते हैं।',
        'कल रात रेडियो में किसी ने मेरा नाम लिया था। चिट्ठियों वाले प्रोग्राम में। मैंने तो कोई चिट्ठी नहीं भेजी।',
        'विक्रम को कहना, पापा बत्ती ठीक करके आएँगे। उसे सोने से पहले वो लोरी सुना देना। और रेडियो बंद कर देना।',
      ],
      en: [
        'Sharda, tomorrow morning I have to climb the mast. The top light has gone out again. Dinesh-babu says I should be the one to go this time. I don’t know why it’s always me they send.',
        'Last night someone on the radio said my name. On the letters programme. I never sent them a letter.',
        'Tell Vikram his papa is going to fix the light and come back. Sing him that lullaby before he sleeps. And switch the radio off.',
      ],
    },
  },
  {
    // The doorframe's pencil marks, read where they are (the `height-marks` spot).
    id: 'doc:height-marks',
    style: 'handwritten',
    original: 'hi',
    title: { hi: 'दरवाज़े की चौखट', en: 'The doorframe' },
    from: { hi: 'शारदा की लिखावट', en: 'In Sharda’s hand' },
    tale: 'tale:24',
    flag: 'flag:n5.marks',
    body: {
      hi: [
        'पेंसिल की तीन लकीरें, हर एक के पास: विक्रम, ७ साल, १९८४। विक्रम, ८ साल, १९८५। विक्रम, ९ साल, सावन १९८६।',
        'लकीरों के बगल में, छोटे अक्षरों में, जैसे कोई बच्चे को याद कराने के लिए लिखे: दो बार पुकारे, तो मत बोलना। तीसरी बार, माँ होगी।',
      ],
      en: [
        'Three pencil lines, a note by each: Vikram, 7, 1984. Vikram, 8, 1985. Vikram, 9, Shravan 1986.',
        'Beside the lines, in small letters, as if written for a child to learn by heart: If it calls you twice, don’t answer. The third time, it will be your mother.',
      ],
    },
  },
  {
    // In the station manager's office: the announcer before Sharda, leaving the programme.
    id: 'doc:announcer-letter',
    style: 'typed',
    original: 'hi',
    title: { hi: 'त्याग-पत्र: आधी रात की चिट्ठियाँ', en: 'Resignation: Midnight Letters' },
    from: { hi: 'पी. सी. जोशी, उद्घोषक', en: 'P. C. Joshi, announcer' },
    date: '२.७.८३',
    tale: 'tale:22',
    body: {
      hi: [
        'केंद्र निदेशक महोदय, मैं “आधी रात की चिट्ठियाँ” के उद्घोषक पद से त्याग-पत्र देता हूँ। उन्नीस साल मैंने श्रोताओं की चिट्ठियाँ पढ़ीं।',
        'हर सावन की अमावस को हवेली से एक बंद लिफ़ाफ़ा आता है, जिसे बिना खोले पढ़ने का आदेश है। जिस-जिस का नाम मैंने उस रात पढ़ा, वो हफ़्ते भर में चल बसा। उन्नीस नाम।',
        'मेरी जगह कोई और पढ़ेगा, यह जानता हूँ। ईश्वर उसे माफ़ करे, और मुझे भी।',
      ],
      en: [
        'Respected Station Director, I resign from my post as announcer of “Midnight Letters”. For nineteen years I have read our listeners’ letters.',
        'Every year on the new moon of Shravan a sealed envelope comes from the haveli, with orders to read it out unopened. Everyone whose name I read on that night was gone within the week. Nineteen names.',
        'I know someone else will read in my place. May God forgive them, and me.',
      ],
    },
  },
  {
    // In Dinesh's desk at the station: the envelope of 1986, opened (a reading).
    id: 'doc:envelope-1986',
    style: 'handwritten',
    original: 'hi',
    title: { hi: 'हवेली का लिफ़ाफ़ा, १९८६', en: 'The haveli’s envelope, 1986' },
    from: { hi: 'रावत हवेली', en: 'Rawat haveli' },
    date: 'श्रावण अमावस, १९८६',
    tale: 'tale:23',
    body: {
      hi: [
        'लाल लाख की मोहर टूटी हुई। अंदर एक पर्ची, ठाकुर की पुरानी लिखावट में, जिसे दिनेश ने आगे बढ़ाया था: इस वर्ष का नाम —',
        'विक्रम नेगी।\n(नीचे, दिनेश के हाथ से, काँपते अक्षरों में:) वो पहले ही मर रहा है। एक नाम से क्या फ़र्क़ पड़ेगा। मुझे माफ़ करना, शारदा।',
      ],
      en: [
        'The red wax seal broken. Inside, one slip in the old Thakur’s hand, carried on by Dinesh: This year’s name —',
        'Vikram Negi.\n(Below, in Dinesh’s hand, shaking:) He is dying already. What difference can one name make. Forgive me, Sharda.',
      ],
    },
  },
  {
    // On the transmitter hall's desk: the log of the night.
    id: 'doc:transmitter-log',
    style: 'handwritten',
    original: 'en',
    title: { hi: 'ट्रांसमीटर लॉग, १४.८.८६', en: 'Transmitter log, 14.8.86' },
    from: { hi: 'ह. नैनवाल, रात्रि अभियंता', en: 'H. Nainwal, night engineer' },
    date: '14.8.86',
    body: {
      hi: [
        '23:58 — कैरियर ऑन। उद्घोषिका: श्रीमती शारदा नेगी। कार्यक्रम: आधी रात की चिट्ठियाँ।\n00:30 — चिट्ठियाँ जारी। कोई ब्रेक नहीं।\n01:45 — ग्रिड बंद (भूस्खलन)। जेनरेटर चालू नहीं किया।',
        '01:46 — कैरियर फिर भी ऑन। मीटर सामान्य। कोई बिजली नहीं।\n03:38 — उद्घोषिका ने अपना नाम पढ़ा। कैरियर बंद। (स्याही बदली हुई:) मैंने स्विच नहीं छुआ।',
      ],
      en: [
        '23:58 — carrier on. Announcer: Smt. Sharda Negi. Programme: Midnight Letters.\n00:30 — letters continuing. No break.\n01:45 — grid down (landslide). Generator not started.',
        '01:46 — carrier still on. Meters normal. No power.\n03:38 — announcer read her own name. Carrier off. (In another ink:) I did not touch the switch.',
      ],
    },
  },
];
