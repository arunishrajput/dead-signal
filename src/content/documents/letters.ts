import type { DocumentInput } from '../schemas/document.schema';

/**
 * Letters by hand (GDD §10). Written in the hand and the Hindi of a Kumaon hill town in the 1980s:
 * "दाज्यू" (elder brother) for a friend older than you, "ठहरा" in the Kumaoni way. The English is
 * a translation of the sense, not of the words.
 */
export const LETTERS: readonly DocumentInput[] = [
  {
    // Before the Night (GDD §2.3, §3): Sharda, the voice of Aadhi Raat ki Chitthiyan since 1984,
    // to Bhola at the junction dhaba. Warm and wry; Vikram is nine.
    id: 'doc:sharda-to-bhola',
    style: 'handwritten',
    original: 'hi',
    title: { hi: 'भोला दाज्यू के नाम शारदा की चिट्ठी', en: 'Sharda’s letter to Bhola' },
    from: { hi: 'शारदा', en: 'Sharda' },
    date: '19.7.86',
    body: {
      hi: [
        'भोला दाज्यू,\nनमस्ते। तुम्हारी चाय की चर्चा अब रेडियो तक पहुँच गई है। पिछले हफ़्ते एक ट्रक वाले की चिट्ठी आई थी, लिखता है कि कालाघाट के मोड़ पर तुम्हारी अदरक वाली चाय पिए बिना उसकी आँख ही नहीं खुलती। मैंने वह चिट्ठी रेडियो पर पढ़ भी दी। अब इसी बात पर दाम मत बढ़ा देना।',
        'विक्रम आजकल हर बात में गुरनाम सिंह की नक़ल करता है। मुँह से हॉर्न बजाता है, “हॉर्न ओके प्लीज़” बोलता है, और कहता है कि बड़ा होकर ट्रक ही चलाएगा। उसे ज़रा समझाना कि ढाबे पर बैठकर पराठे खाना ड्राइवरी नहीं होती। और इस शनिवार उसे अपने पास मत रोक लेना, स्कूल का काम पड़ा है।',
        'और दाज्यू, रात को रेडियो बंद करके सोया करो। मुझे पता है, तुम सुनते-सुनते बोतल के साथ ही सो जाते हो। पिछली बार सुबह तक मेरी आवाज़ तुम्हारी ख़ाली दुकान में बोलती रही। भोले तो तुम बस नाम के ठहरे। बारिश इस बार जल्दी आ गई है, मोड़ वाली सड़क फिर खिसक रही है। अपना ख़याल रखना।',
      ],
      en: [
        'Bhola Dajyu,\nYour tea has made it onto the radio. A truck driver wrote in last week: on the Kalaghat bend, he says, his eyes won’t stay open without your ginger chai. I read his letter out on air, so don’t you go raising your prices over it.',
        'These days Vikram copies Gurnam Singh in everything. He honks with his mouth, says “Horn OK Please” and announces that he will drive a truck when he grows up. Do explain to him that eating parathas at a dhaba is not the same as driving. And don’t keep him with you this Saturday; he has school work.',
        'And Dajyu, switch the radio off before you sleep. I know you nod off listening, with the bottle for company. Last time my voice went on talking in your empty shop till morning. Bhola, the innocent one: in name only. The rains came early this year and the road at the bend is slipping again. Look after yourself.',
      ],
    },
  },
];
