import type { DocumentInput } from '../schemas/document.schema';

/**
 * Printed paper: cuttings from *Devdar Darpan* (देवदार दर्पण, "the Deodar Mirror"), a fictional
 * Hindi weekly of the hills (GDD §14), posters and notices. A cutting's title is its headline.
 */
export const PRESS: readonly DocumentInput[] = [
  {
    // The official story (GDD §2.3): "landslide evacuation; residents relocated". The cutting
    // repeats it and, without saying so, doesn't believe it. The boy is Vikram (GDD §3).
    id: 'doc:darpan-kalaghat-emptied',
    style: 'printed',
    original: 'hi',
    title: {
      hi: 'भूस्खलन के बाद कालाघाट रातोंरात ख़ाली',
      en: 'Kalaghat emptied overnight after landslides',
    },
    from: { hi: 'देवदार दर्पण', en: 'Devdar Darpan' },
    date: '28.8.1986',
    body: {
      hi: [
        'कालाघाट, 27 अगस्त (निज संवाददाता)। लगातार वर्षा और भूस्खलनों से कटे कालाघाट कस्बे को प्रशासन ने रातोंरात ख़ाली करा दिया है। ज़िला प्रशासन के अनुसार सभी निवासियों को सुरक्षित स्थानों पर पहुँचा दिया गया है। पुराने राजमार्ग पर आवागमन अगले आदेश तक बंद रहेगा।',
        'राहत शिविरों के बारे में पूछे जाने पर अधिकारियों ने कोई जानकारी नहीं दी। नीचे के गाँवों के लोगों का कहना है कि उस रात कस्बे की ओर से कोई गाड़ी नहीं उतरी। जन वाणी का कालाघाट रिले केंद्र भी तब से चुप है।',
        'इस बीच, राजमार्ग पर अकेला भटकता मिला एक नौ वर्षीय बालक ज़िला चिकित्सालय में भर्ती है। उसके हाथ में एक ट्रांज़िस्टर रेडियो था। बालक को कुछ याद नहीं है। उसे पहचानने वाले कृपया चिकित्सालय से संपर्क करें।',
      ],
      en: [
        'Kalaghat, 27 August (Our Correspondent). The administration has emptied the town of Kalaghat overnight, after continuous rain and landslides cut it off. The district administration says every resident has been taken to safety. The old highway stays closed to traffic until further orders.',
        'Officials gave no details when asked about the relief camps. People in the villages below say no vehicle came down from the town that night. Jan Vani’s Kalaghat relay has been silent since.',
        'Meanwhile, a nine-year-old boy found wandering alone on the highway has been admitted to the district hospital. He was holding a transistor radio. The boy remembers nothing. Anyone who can identify him is requested to contact the hospital.',
      ],
    },
  },
];
