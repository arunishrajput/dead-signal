import type { DocumentInput } from '../schemas/document.schema';

/**
 * Night 4's papers (P17.2, GDD §2.3, §4 "Kaal Ghat", §10): the boatman's letter tied to the iron
 * bridge's railing (tale 18) and, in the keeper's hut at the ghat, his register of the burned in
 * August 1986: the week the wood and the prayers ran short (the Pishach's origin, GDD §8.2).
 */
export const NIGHT4_PAPERS: readonly DocumentInput[] = [
  {
    // Tied to the iron bridge's railing at mid-span.
    id: 'doc:boatman-letter',
    style: 'handwritten',
    original: 'hi',
    title: { hi: 'मल्लाह की चिट्ठी', en: 'The boatman’s letter' },
    from: { hi: 'तेरा बाप, केसरी मल्लाह', en: 'Your father, Kesari the boatman' },
    date: '१३.८.८६',
    tale: 'tale:18',
    body: {
      hi: [
        'बेटा रमेश, पुल बना तो लोग कहते थे अब मल्लाह का क्या काम। पुल ज़िंदों के लिए है, बेटा। मुर्दे अब भी मेरी नाव से घाट जाते हैं, ऐसा रिवाज है।',
        'इस हफ़्ते मैंने इतने पार किए कि गिनती छोड़ दी। नदी किराया नहीं लेती। मैंने भी नहीं लिया।',
        'आज रात सब कहते हैं रेडियो पर शारदा जी बहुत चिट्ठियाँ पढ़ेंगी। मैं नाव में ही सोऊँगा। पानी पर रेडियो की आवाज़ नहीं पहुँचती। तू शहर में ही रहना।',
      ],
      en: [
        'Ramesh, my son. When the bridge was built people said, now what use is a boatman. The bridge is for the living, son. The dead still go to the ghat in my boat; that is the custom.',
        'This week I have taken so many across that I stopped counting. The river takes no fare. Neither did I.',
        'Tonight everyone says Sharda-ji will read many letters on the radio. I will sleep in the boat. A radio’s voice doesn’t carry over the water. You stay in the city.',
      ],
    },
  },
  {
    // On the shelf in the keeper's hut: the register of the burned.
    id: 'doc:pyre-register',
    style: 'handwritten',
    original: 'hi',
    title: { hi: 'घाट का रजिस्टर', en: 'The ghat’s register' },
    from: { hi: 'रामदीन, घाट', en: 'Ramdeen, the ghat' },
    date: 'अगस्त १९८६',
    body: {
      hi: [
        '१०.८ — १२ दाह। लकड़ी ठीक। पंडित जी आए।\n११.८ — २७ दाह। पंडित जी बीमार।\n१२.८ — ४१। लकड़ी कम। एक चिता पर तीन।',
        '१३.८ — ६३। कोई पंडित नहीं, कोई मंत्र नहीं। मैंने अपने मुँह से जो याद था बोल दिया। आधी चिताएँ पूरी नहीं जलीं।',
        '१४.८ — गिनना छोड़ दिया। रात को घाट पर कोई चलता है, चार पैरों पर। अमावस है। सब घर पर रेडियो सुन रहे हैं।',
      ],
      en: [
        '10.8 — 12 cremations. Wood enough. Pandit-ji came.\n11.8 — 27. Pandit-ji ill.\n12.8 — 41. Wood short. Three to a pyre.',
        '13.8 — 63. No priest, no mantras. I said what I remembered with my own mouth. Half the pyres didn’t burn through.',
        '14.8 — stopped counting. At night something walks the ghat, on all fours. It is the new moon. Everyone is at home, listening to the radio.',
      ],
    },
  },
];
