import type { DocumentInput } from '../schemas/document.schema';

/**
 * Night 2's papers (P16.7, GDD §4 "Chitthiyan", §10): the PHC's files from the cholera of August
 * 1986, the hostel's roll, and from the post office's sacks the letters to *Aadhi Raat ki
 * Chitthiyan* that were never sent on. Forms in the English and Hindi of a 1980s government office;
 * letters in a hill town's own Hindi.
 */
export const NIGHT2_PAPERS: readonly DocumentInput[] = [
  {
    // On the records room's table (GDD §4: the file, RECOVERED in another ink).
    id: 'doc:vikram-file',
    style: 'typed',
    original: 'en',
    title: { hi: 'रोगी फ़ाइल: नेगी, विक्रम', en: 'Patient file: Negi, Vikram' },
    from: { hi: 'प्राथमिक स्वास्थ्य केंद्र, कालाघाट', en: 'Primary Health Centre, Kalaghat' },
    date: '14.8.86',
    flag: 'flag:n2.file-read',
    body: {
      hi: [
        'नाम: नेगी, विक्रम। आयु: 9 वर्ष। पिता: स्व. मोहन नेगी। माता: शारदा नेगी, जन वाणी स्टाफ़ क्वार्टर। भर्ती: 11.8.86, वार्ड 2, बिस्तर 6। निदान: हैज़ा (कॉलरा), तीव्र निर्जलीकरण।',
        'स्थिति: गंभीर। सलाइन: उपलब्ध नहीं। ओ.आर.एस. दिया। (हाथ से:) 14.8, रात 10 बजे — नब्ज़ धीमी, माँ को बुलाया। सुबह तक की उम्मीद नहीं।',
        '(अलग स्याही में, मोहर:) स्वस्थ / RECOVERED — 15.8.86।',
      ],
      en: [
        'Name: Negi, Vikram. Age: 9 yrs. Father: late Mohan Negi. Mother: Sharda Negi, Jan Vani staff quarters. Admitted: 11.8.86, ward 2, bed 6. Diagnosis: cholera, severe dehydration.',
        'Condition: critical. Saline: not available. ORS given. (By hand:) 14.8, 10 pm — pulse weak, mother sent for. Not expected to last till morning.',
        '(In a different ink, a stamp:) RECOVERED — 15.8.86.',
      ],
    },
  },
  {
    // On the doctor's desk: the telegram that came back.
    id: 'doc:saline-telegram',
    style: 'typed',
    original: 'en',
    title: { hi: 'तार: सलाइन', en: 'Telegram: saline' },
    from: { hi: 'मुख्य चिकित्सा अधिकारी, देहरादून', en: 'Chief Medical Officer, Dehradun' },
    date: '13.8.86',
    body: {
      hi: [
        'पी.एच.सी. कालाघाट। आपका तार 11.8 प्राप्त। सलाइन 200 बोतलें भेजी गईं परंतु पुराना हाईवे भूस्खलन से बंद।',
        'आपूर्ति 20 तारीख़ से पहले संभव नहीं। उबला पानी, ओ.आर.एस. जारी रखें। रोग की सूचना प्रतिदिन दें।',
      ],
      en: [
        'PHC KALAGHAT. YOUR WIRE OF 11.8 RECEIVED. 200 BOTTLES SALINE DESPATCHED BUT OLD HIGHWAY CLOSED BY LANDSLIDE.',
        'SUPPLY NOT POSSIBLE BEFORE 20TH. CONTINUE BOILED WATER ORS. REPORT CASES DAILY.',
      ],
    },
  },
  {
    // On the ward's nurse's table: the ward register's last page.
    id: 'doc:ward-register',
    style: 'handwritten',
    original: 'hi',
    title: { hi: 'वार्ड 2 का रजिस्टर', en: 'Ward 2 register' },
    from: { hi: 'सरला डिमरी, नर्स', en: 'Sarla Dimri, nurse' },
    date: '14.8.86',
    body: {
      hi: [
        'बिस्तर 1–9 भरे, बरामदे में चार और। आज भर्ती 6, आज मृत्यु 3। सलाइन: एक बोतल बची है। डॉक्टर साहब कहते हैं, जिसके बचने की उम्मीद ज़्यादा हो, उसे।',
        'बिस्तर 4 की बच्ची को लगा दी। बिस्तर 6, नेगी लड़का: नहीं। उसकी माँ रेडियो स्टेशन गई है, कहती है रात को लौटेगी। रेडियो में आज बहुत चिट्ठियाँ हैं।',
      ],
      en: [
        'Beds 1–9 full, four more on the verandah. Admitted today 6, died today 3. Saline: one bottle left. Doctor-sahib says: to whoever has the better chance.',
        'Gave it to the girl in bed 4. Bed 6, the Negi boy: no. His mother has gone to the radio station; says she’ll be back tonight. There are a lot of letters on the radio tonight.',
      ],
    },
  },
  {
    // On the hostel's teacher's table: the evening roll, and her note.
    id: 'doc:hostel-roll',
    style: 'handwritten',
    original: 'hi',
    title: { hi: 'छात्रावास की शाम की हाज़िरी', en: 'The hostel’s evening roll' },
    from: { hi: 'पुष्पा जोशी, अध्यापिका', en: 'Pushpa Joshi, teacher' },
    date: '14.8.86',
    body: {
      hi: [
        'शाम की हाज़िरी: 23 में से 21 (दो घर गईं, बुख़ार)। कक्षा में आज “श्रावण” पर निबंध। वार्डन जी रेडियो लेकर बैठी हैं।',
        'रात 11:40 — लड़कियों को घंटाघर में ऊपर ले जा रही हूँ, वहाँ रेडियो नहीं है। दरवाज़ा अंदर से बंद रहेगा। कोई पुकारे तो खोलना मत।',
      ],
      en: [
        'Evening roll: 21 of 23 (two gone home, fever). An essay on “Shravan” in class today. The warden is sitting with her radio.',
        '11:40 pm — I am taking the girls up into the bell tower; there is no radio there. The door stays bolted from inside. If anyone calls, don’t open it.',
      ],
    },
  },
  {
    // In the sorting room's sacks: the exchange operator's letter (tale 6, "The Trunk Call").
    id: 'doc:operator-letter',
    style: 'handwritten',
    original: 'hi',
    title: { hi: 'ऑपरेटर की चिट्ठी, “आधी रात” के नाम', en: 'The operator’s letter to “Midnight”' },
    from: { hi: 'कमला, टेलीफ़ोन केंद्र, कालाघाट', en: 'Kamla, telephone exchange, Kalaghat' },
    date: '14.8.86',
    tale: 'tale:06',
    body: {
      hi: [
        'शारदा दीदी,\nमैं वह हूँ जो रात को आपकी लाइन जोड़ती है। स्टेशन की लाइन नंबर एक, भोला दाज्यू का ढाबा तेईस। आप हर रात उन्हें फ़ोन करती हैं, मैं सुनती नहीं, बस जोड़ देती हूँ।',
        'आज रात पूरे कस्बे के फ़ोन बजेंगे, सब आपको सुनना चाहते हैं। अगर मैं सारे प्लग निकाल दूँ तो? किसी की आवाज़ किसी तक नहीं पहुँचेगी। पर तब कोई डॉक्टर को भी नहीं बुला पाएगा।',
        '(नीचे, किसी और हाथ में:) बताओ: जो किसी का बुलावा जोड़ती है, क्या वह उस बुलावे की भागीदार है?',
      ],
      en: [
        'Sharda Didi,\nI am the one who connects your line at night. The station’s line, number one; Bhola Dajyu’s dhaba, twenty-three. You call him every night; I don’t listen, I only connect you.',
        'Tonight every phone in town will ring; everyone wants to hear you. What if I pulled every plug? No one’s voice would reach anyone. But then no one could call the doctor either.',
        '(Below, in another hand:) Tell me: she who connects a call, does she share in what it summons?',
      ],
    },
  },
  {
    // In the sacks: a child's letter to the programme.
    id: 'doc:letter-pinki',
    style: 'handwritten',
    original: 'hi',
    title: { hi: 'एक बच्ची की चिट्ठी', en: 'A little girl’s letter' },
    from: { hi: 'पिंकी, कक्षा 3, बाज़ार मोहल्ला', en: 'Pinki, class 3, Bazaar Mohalla' },
    date: '10.8.86',
    body: {
      hi: [
        'प्यारी शारदा दीदी,\nपरसों मेरा जन्मदिन है।',
        'मम्मी कहती है आप चिट्ठी पढ़ती हो तो नाम रेडियो पर आता है। मेरा नाम भी पढ़ देना। पिंकी। ज़ोर से पढ़ना, मेरी दादी को कम सुनाई देता है।',
      ],
      en: [
        'Dear Sharda Didi,\nMy birthday is the day after tomorrow.',
        'Mummy says when you read a letter, the name comes on the radio. Please read my name too. Pinki. Read it loudly; my grandmother doesn’t hear well.',
      ],
    },
  },
  {
    // In the sacks: a mother's letter.
    id: 'doc:letter-mother',
    style: 'handwritten',
    original: 'hi',
    title: { hi: 'एक माँ की चिट्ठी', en: 'A mother’s letter' },
    from: { hi: 'गंगा देवी, पटवारी गली', en: 'Ganga Devi, Patwari Lane' },
    date: '12.8.86',
    body: {
      hi: [
        'शारदा बहन,\nमेरा बेटा देहरादून में पढ़ता है। हैज़े की ख़बर सुनकर आना चाहता था, सड़क बंद है।',
        'अगर वह रेडियो सुनता हो तो कहना माँ ठीक है, आने की ज़रूरत नहीं। मेरा नाम मत पढ़ना, बस यह बात।',
      ],
      en: [
        'Sister Sharda,\nMy son studies in Dehradun. He heard about the cholera and wanted to come, but the road is closed.',
        'If he listens to the radio, tell him his mother is fine, there’s no need to come. Don’t read my name; just this.',
      ],
    },
  },
  {
    // On the postmaster's desk: the register of what he held back.
    id: 'doc:postmaster-register',
    style: 'handwritten',
    original: 'hi',
    title: { hi: 'रोकी गई डाक का रजिस्टर', en: 'Register of mail held back' },
    from: { hi: 'किशन लाल वर्मा, पोस्टमास्टर', en: 'Kishan Lal Verma, postmaster' },
    date: '1979–1986',
    body: {
      hi: [
        '“आधी रात की चिट्ठियाँ”, जन वाणी के नाम डाक — 1979 से आगे नहीं भेजी। हर साल श्रावण से पहले बोरे भर जाते हैं। जिसकी चिट्ठी पढ़ी जाए, उसका नाम रेडियो पर; और हर साल एक नाम के बाद एक अर्थी।',
        '14.8.86 — आज भी नहीं भेजी। पर आज चिट्ठियों की ज़रूरत ही नहीं, आज नाम कहीं और से आ रहे हैं। बोरे यहीं रहेंगे।',
      ],
      en: [
        'Mail addressed to “Midnight Letters”, Jan Vani — not sent on since 1979. Every year before Shravan the sacks fill up. Whoever’s letter is read hears their name on the radio; and every year after one name, one funeral.',
        '14.8.86 — not sent today either. But today the letters aren’t needed: today the names are coming from somewhere else. The sacks stay here.',
      ],
    },
  },
];
