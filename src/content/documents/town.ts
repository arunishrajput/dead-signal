import type { DocumentInput } from '../schemas/document.schema';

/**
 * The town's papers from the Prologue and Night 1 (P16.7, GDD §10): what the barricade, the
 * junction, the bazaar, the Talkies and the bus stand still hold. Hindi as a Kumaon hill town wrote
 * it in the 1980s and '90s (forms half in English, as they were); the English is the sense.
 */
export const TOWN_PAPERS: readonly DocumentInput[] = [
  {
    // On the jeep's seat (the Prologue): why he drove up. Typed at the monitoring station.
    id: 'doc:vikram-log',
    style: 'typed',
    original: 'en',
    title: { hi: 'निगरानी लॉग, जन वाणी देहरादून', en: 'Monitoring log, Jan Vani Dehradun' },
    from: { hi: 'वी. नेगी, प्रशिक्षु तकनीशियन', en: 'V. Negi, apprentice technician' },
    date: '9.8.97',
    body: {
      hi: [
        'रात की पाली। 23:58 — 1008 किलोहर्ट्ज़ पर वाहक (कैरियर)। स्रोत: दिशा-खोज से उत्तर-उत्तर-पूर्व, कालाघाट रिले केंद्र (1986 से बंद, अभिलेख के अनुसार बिजली नहीं)। 00:00 — महिला की आवाज़: “आधी रात की चिट्ठियाँ”। नामों का पाठ।',
        '00:03 — नाम पढ़ा गया: “विक्रम नेगी”। (प्रविष्टि दोबारा जाँची। वही।) 00:05 — वाहक बंद। जायसवाल जी को सूचना नहीं दी। पाली छोड़ रहा हूँ। जीप स्टेशन की है, सुबह तक लौटा दूँगा।',
      ],
      en: [
        'Night shift. 23:58 — carrier on 1008 kHz. Source by direction-finding: NNE, Kalaghat relay station (closed since 1986; no power, per records). 00:00 — a woman’s voice: “Midnight Letters.” Names read.',
        '00:03 — name read: “Vikram Negi.” (Entry checked twice. Same.) 00:05 — carrier off. Jaiswal-ji not informed. Leaving the shift. The jeep is the station’s; will return it by morning.',
      ],
    },
  },
  {
    // By the open cab door of the truck at the junction: Gurnam's trip sheet, his own hand on the
    // printed form, and a last line.
    id: 'doc:gurnam-trip-sheet',
    style: 'handwritten',
    original: 'hi',
    title: { hi: 'गुरनाम सिंह की ट्रिप शीट', en: 'Gurnam Singh’s trip sheet' },
    from: { hi: 'गुरनाम सिंह संधू, ड्राइवर', en: 'Gurnam Singh Sandhu, driver' },
    date: '6.8.97',
    body: {
      hi: [
        'ट्रिप शीट — गाड़ी: UP-07 सी 4419। मार्ग: देहरादून → कालाघाट (पुराना हाईवे)। माल: सीमेंट, 40 बोरी। डीज़ल: 60 ली.। भोले के ढाबे पर चाय — 2 रु.। सड़क टूटी है, टनल वाला रास्ता ठीक।',
        'रात 12 बजे केबिन का रेडियो अपने-आप चला। शारदा जी की आवाज़। मेरा नाम पढ़ा: “गुरनाम सिंह संधू, ट्रक ड्राइवर।” ग्यारह साल पहले उस रात मैं टेप सुन रहा था, रेडियो नहीं। आज भी टेप डाल दिया है। इंजन बंद नहीं करूँगा।',
      ],
      en: [
        'Trip sheet — vehicle UP-07 C 4419. Route: Dehradun → Kalaghat (old highway). Load: cement, 40 bags. Diesel: 60 l. Tea at Bhola’s dhaba — Rs 2. Road broken; the tunnel road is fine.',
        'At midnight the cab radio came on by itself. Sharda-ji’s voice. It read my name: “Gurnam Singh Sandhu, truck driver.” Eleven years ago that night I was listening to a tape, not the radio. Today too I’ve put the tape in. I won’t switch the engine off.',
      ],
    },
  },
  {
    // On Bisht's workbench (Night 1): his repair register, the week of the Night.
    id: 'doc:bisht-register',
    style: 'handwritten',
    original: 'hi',
    title: { hi: 'बिष्ट रेडियो सर्विस — मरम्मत रजिस्टर', en: 'Bisht Radio Service — repair register' },
    from: { hi: 'बिष्ट रेडियो सर्विस, बाज़ार', en: 'Bisht Radio Service, the bazaar' },
    date: 'अगस्त 1986',
    body: {
      hi: [
        '11.8 — हरीश चंद्र तिवारी, ट्रांज़िस्टर, बैंड स्विच — ठीक, 6 रु.। 12.8 — कमला देवी बिष्ट, वाल्व सेट, आवाज़ धीमी — वाल्व बदला, 15 रु.। 13.8 — गोविंद राम आर्य, बस अड्डा, ट्रांज़िस्टर — एरियल जोड़ा, 3 रु.। 13.8 — टॉकीज़, प्रोजेक्टर का एम्प्लीफ़ायर — कल।',
        '14.8 — आज सबने रेडियो वापस माँगे, “आधी रात” सुनना है, आज चिट्ठियाँ ज़्यादा हैं। सब सेट दे दिए, उधार पर भी। (हाशिये पर:) एक हज़ार आठ पर अपना सेट नहीं लगाऊँगा। दुकान का रेडियो बंद। —बिष्ट',
      ],
      en: [
        '11.8 — Harish Chandra Tiwari, transistor, band switch — fixed, Rs 6. 12.8 — Kamla Devi Bisht, valve set, sound low — valve replaced, Rs 15. 13.8 — Govind Ram Arya, bus stand, transistor — aerial joined, Rs 3. 13.8 — the Talkies, the projector’s amplifier — tomorrow.',
        '14.8 — Everyone asked for their radios back today: they want to hear “Midnight”, there are more letters than usual tonight. Gave out every set, on credit too. (In the margin:) I won’t tune my own set to one thousand and eight. The shop radio stays off. —Bisht',
      ],
    },
  },
  {
    // On the tea stall's counter (Night 1): the credit book, its last page.
    id: 'doc:tea-udhaar',
    style: 'handwritten',
    original: 'hi',
    title: { hi: 'चाय की दुकान का उधार खाता', en: 'The tea stall’s credit book' },
    from: { hi: 'मोहन टी स्टॉल, चौक', en: 'Mohan’s tea stall, the chowk' },
    date: '14.8.86',
    body: {
      hi: [
        'उधार — पांडे जी (कपड़ा) 18 रु.। पंत जी (किराना) 7 रु.। डाकिया जी 4 रु.। स्टेशन — शारदा दीदी, 14 चाय (लड़का ऊपर ले गया)। ड्राइवर गुरनाम 3 रु. — अगले चक्कर में।',
        'आज दुकान जल्दी बंद। सबको रेडियो के पास बैठना है। लड़का गिलास वहीं छोड़कर घर भाग गया, कहता है माँ ने बुलाया। कल हिसाब।',
      ],
      en: [
        'Credit — Pandey-ji (cloth) Rs 18. Pant-ji (grocery) Rs 7. The postman Rs 4. The station — Sharda Didi, 14 teas (the boy took them up). Driver Gurnam Rs 3 — next run.',
        'Shop closing early today. Everyone wants to sit by the radio. The boy left the glasses right there and ran home, says his mother called him. Accounts tomorrow.',
      ],
    },
  },
  {
    // In the Talkies' projection room (Night 1): the last show's report.
    id: 'doc:talkies-show-report',
    style: 'handwritten',
    original: 'hi',
    title: { hi: 'राजमहल टॉकीज़ — शो रिपोर्ट', en: 'Rajmahal Talkies — show report' },
    from: { hi: 'प्रोजेक्शन रूम', en: 'The projection room' },
    date: '14.8.86',
    body: {
      hi: [
        'नौ बजे का शो — “रात का मुसाफ़िर”। टिकट: बालकनी 31, स्टॉल 181। रील 1 से 7। बिजली ठीक, कार्बन नए। एम्प्लीफ़ायर बिष्ट से वापस आ गया।',
        'रील 7 ख़त्म होने से पहले रील 1 फिर चढ़ा दी। आवाज़ पूरी खोल दी ताकि बाहर का रेडियो किसी को सुनाई न दे। किसी ने शिकायत नहीं की। पिछली क़तार में एक ट्रांज़िस्टर चल पड़ा। फिर भी चलाता रहा।',
      ],
      en: [
        'The nine o’clock show — “Raat Ka Musafir.” Tickets: balcony 31, stalls 181. Reels 1 to 7. Power fine, new carbons. The amplifier came back from Bisht.',
        'Before reel 7 ran out I laced reel 1 again. Turned the sound right up so no one could hear the radio outside. Nobody complained. In the back row a transistor came on. I kept running it anyway.',
      ],
    },
  },
  {
    // In the Talkies' lobby (Night 1): the film's printed handbill.
    id: 'doc:musafir-handbill',
    style: 'printed',
    original: 'hi',
    title: { hi: 'रात का मुसाफ़िर — हैंडबिल', en: 'Raat Ka Musafir — handbill' },
    from: { hi: 'राजमहल टॉकीज़, कालाघाट', en: 'Rajmahal Talkies, Kalaghat' },
    date: 'अगस्त 1986',
    body: {
      hi: [
        'आज से रोज़ तीन शो — 3 · 6 · 9। पहाड़ों की रात, एक अनजान मुसाफ़िर, और एक गाना जो कोई भूल नहीं पाया। “रात का मुसाफ़िर” — रंगीन, सिनेमास्कोप। बालकनी 5/-, स्टॉल 3/-।',
        'श्रावण में विशेष: अमावस की रात आख़िरी शो देर तक। परिवार सहित पधारें।',
      ],
      en: [
        'Three shows daily from today — 3 · 6 · 9. A night in the hills, a stranger on the road, and a song nobody could forget. “Raat Ka Musafir” — in colour, CinemaScope. Balcony 5/-, stalls 3/-.',
        'A Shravan special: on the new-moon night the last show runs late. Bring the whole family.',
      ],
    },
  },
  {
    // In the bus stand's booth (Night 2's tale is the conductor's; the waybill is found any night).
    id: 'doc:bus-waybill',
    style: 'handwritten',
    original: 'hi',
    title: { hi: 'आख़िरी बस का वे-बिल', en: 'The last bus’s waybill' },
    from: { hi: 'कालाघाट मोटर सर्विस, कंडक्टर', en: 'Kalaghat Motor Service, conductor' },
    date: '14.8.86',
    body: {
      hi: [
        'कालाघाट → देहरादून, रात 8:30। सवारियाँ 11, टिकट 11। छत पर सामान: 6 बक्से, 2 गठरी। ड्राइवर: ख़ुद मालिक।',
        '8:40 — मोड़ के आगे सड़क खिसक गई, बस नहीं निकली। सवारियाँ बैठी रहीं, कहती हैं सुबह खुलेगी। ड्राइवर ने रेडियो चला दिया, आज “आधी रात” में ढेर चिट्ठियाँ हैं। मैं भी बैठा हूँ।',
      ],
      en: [
        'Kalaghat → Dehradun, 8:30 pm. Passengers 11, tickets 11. On the roof: 6 trunks, 2 bundles. Driver: the owner himself.',
        '8:40 — The road slid away past the bend; the bus couldn’t go. The passengers stayed in their seats, saying it’ll open by morning. The driver switched on the radio: there are heaps of letters on “Midnight” tonight. I’m sitting too.',
      ],
    },
  },
  {
    // In Bisht's shop (Night 1): Jan Vani's printed handbill for Sharda's programme.
    id: 'doc:aadhi-raat-handbill',
    style: 'printed',
    original: 'hi',
    title: { hi: 'आधी रात की चिट्ठियाँ — जन वाणी', en: 'Midnight Letters — Jan Vani' },
    from: { hi: 'जन वाणी, कालाघाट रिले केंद्र', en: 'Jan Vani, Kalaghat relay station' },
    date: '1985',
    body: {
      hi: [
        'हर रात साढ़े ग्यारह बजे, मीडियम वेव एक हज़ार आठ किलोहर्ट्ज़ पर: “आधी रात की चिट्ठियाँ”, आपकी उद्घोषिका शारदा नेगी के साथ। गीत, कहानियाँ, और आपकी चिट्ठियाँ — आपके नाम के साथ।',
        'अपनी चिट्ठी भेजें: “आधी रात की चिट्ठियाँ”, जन वाणी, कालाघाट। अपना नाम और मोहल्ला साफ़ लिखें। जिसकी चिट्ठी पढ़ी जाएगी, उसका नाम रेडियो पर।',
      ],
      en: [
        'Every night at half past eleven, on medium wave, one thousand and eight kilohertz: “Midnight Letters”, with your announcer Sharda Negi. Songs, stories, and your letters — with your name.',
        'Send your letter: “Midnight Letters”, Jan Vani, Kalaghat. Write your name and your mohalla clearly. Whoever’s letter is read will hear their name on the radio.',
      ],
    },
  },
];
