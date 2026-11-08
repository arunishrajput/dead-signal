import type { DocumentInput } from '../schemas/document.schema';

/**
 * Papers from Jan Vani (fictional, GDD §14): the state broadcaster's relay at Kalaghat and its
 * monitoring station in Dehradun, where Vikram works night shifts. Typed in English with a Hindi
 * version, as government circulars were; "Sd/-" (ह./-) stands for the signature.
 */
export const STATION: readonly DocumentInput[] = [
  {
    // Monsoon 1997, before Day 0 (GDD §2.3): the dead tower has been on the air at midnight for
    // weeks. The chief's answer is a form: log it, don't listen to it, don't talk about it.
    id: 'doc:monitoring-circular-1008',
    style: 'typed',
    original: 'en',
    title: {
      hi: 'परिपत्र: 1008 किलोहर्ट्ज़ पर वाहक तरंग',
      en: 'Circular: the carrier on 1008 kHz',
    },
    from: {
      hi: 'जन वाणी निगरानी केंद्र, देहरादून',
      en: 'Jan Vani Monitoring Station, Dehradun',
    },
    date: '21 JUL 1997',
    body: {
      en: [
        'Circular No. MON/97/31. To all shift staff.\nSince the night of 2 July a carrier has been logged on 1008 kHz between 23:58 and 00:06 hrs, bearing 112 degrees, consistent with the Kalaghat Relay Station, off the air since August 1986. The relay is not licensed to transmit and has had no power supply since 1986.',
        'Night shifts will log time, signal strength and bearing only. Programme content is not to be transcribed or recorded. Headphones are not to be worn while a receiver is tuned to this frequency.',
        'Reports of voices on the carrier are to be entered in the fault register as “programme breakthrough” and are not to be discussed outside the monitoring room.\nSd/-\n(Jaiswal)\nStation Chief',
      ],
      hi: [
        'परिपत्र सं. MON/97/31। सभी पाली कर्मचारियों के लिए।\n2 जुलाई की रात से 1008 किलोहर्ट्ज़ पर रात 23:58 से 00:06 बजे के बीच एक वाहक तरंग दर्ज की जा रही है, दिशा 112 अंश। यह दिशा कालाघाट रिले केंद्र की है, जो अगस्त 1986 से बंद पड़ा है। इस केंद्र के पास प्रसारण का लाइसेंस नहीं है, और 1986 से इसकी बिजली भी कटी हुई है।',
        'रात की पालियाँ केवल समय, संकेत की शक्ति और दिशा दर्ज करेंगी। कार्यक्रम की सामग्री न लिखी जाए, न रिकॉर्ड की जाए। जब रिसीवर इस आवृत्ति पर हो, तब हेडफ़ोन न लगाए जाएँ।',
        'वाहक पर आवाज़ें सुनाई देने की हर सूचना दोष पंजिका में “कार्यक्रम व्यवधान” के रूप में दर्ज की जाए, और निगरानी कक्ष के बाहर इसकी चर्चा न की जाए।\nह./-\n(जायसवाल)\nकेंद्र प्रमुख',
      ],
    },
  },
];
