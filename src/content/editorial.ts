// Gitazen editorial text: chapter introductions, key teachings and daily practices.
// This is our own explanatory writing, shown with the label "Gitazen notes" and kept
// separate from the scripture and from the published translations. Verse references
// use the standard 700-verse numbering.

export type Motif =
  | 'chariot'
  | 'flame'
  | 'yajna'
  | 'sun'
  | 'lotus'
  | 'lamp'
  | 'pearls'
  | 'om'
  | 'offering'
  | 'mountain'
  | 'cosmos'
  | 'devotion'
  | 'field'
  | 'strands'
  | 'tree'
  | 'paths'
  | 'faith'
  | 'conch';

export type Teaching = { ref: string; en: string; hi: string };

export type ChapterEditorial = {
  id: number;
  name: string;
  meaning: string;
  meaningHi: string;
  motif: Motif;
  accent: string;
  intro: string;
  introHi: string;
  teachings: Teaching[];
  practice: string;
  practiceHi: string;
};

export const CHAPTERS: ChapterEditorial[] = [
  {
    id: 1,
    name: 'Arjuna Vishada Yoga',
    meaning: "The Yoga of Arjuna's Despondency",
    meaningHi: 'अर्जुन के विषाद का योग',
    motif: 'chariot',
    accent: '#B5714A',
    intro:
      'On the field of Kurukshetra, two armies of one family face each other. Arjuna asks Krishna to drive his chariot between them, sees teachers, cousins and friends on the other side, and lays down his bow, overcome by grief and doubt. The Gita begins here, in a moment of crisis.',
    introHi:
      'कुरुक्षेत्र में एक ही कुल की दो सेनाएँ आमने-सामने हैं। अर्जुन श्रीकृष्ण से रथ को दोनों सेनाओं के बीच ले चलने को कहते हैं। सामने गुरुओं, भाइयों और मित्रों को देखकर वे शोक और संशय से भर जाते हैं और धनुष रख देते हैं। गीता संकट के इसी क्षण से आरंभ होती है।',
    teachings: [
      { ref: '1.28', en: 'Even the bravest can be overwhelmed by grief and doubt.', hi: 'सबसे वीर व्यक्ति भी शोक और संशय से घिर सकता है।' },
      { ref: '1.31', en: 'Attachment clouds our sense of what is right.', hi: 'आसक्ति उचित-अनुचित की समझ को धुँधला कर देती है।' },
      { ref: '1.47', en: 'Arjuna sets down his bow. Every real question begins with honesty.', hi: 'अर्जुन धनुष रख देते हैं। हर सच्चा प्रश्न ईमानदारी से शुरू होता है।' },
    ],
    practice: 'When you feel stuck, name the fear honestly before you look for an answer.',
    practiceHi: 'जब आप उलझन में हों, उत्तर खोजने से पहले अपने डर को ईमानदारी से पहचानें।',
  },
  {
    id: 2,
    name: 'Sankhya Yoga',
    meaning: 'The Yoga of Knowledge',
    meaningHi: 'ज्ञान का योग',
    motif: 'flame',
    accent: '#C08A3E',
    intro:
      'Arjuna asks Krishna to be his teacher. Krishna answers with the heart of the Gita: the Self is eternal and cannot be slain; one must do one’s duty without clinging to results; and the wise stay steady in joy and in sorrow.',
    introHi:
      'अर्जुन श्रीकृष्ण से गुरु बनने की प्रार्थना करते हैं। श्रीकृष्ण गीता का सार बताते हैं: आत्मा नित्य है, उसे कोई मार नहीं सकता; फल की आसक्ति छोड़कर अपना कर्तव्य करना चाहिए; और ज्ञानी सुख-दुःख में समान रहता है।',
    teachings: [
      { ref: '2.20', en: 'The Self is never born and never dies.', hi: 'आत्मा न कभी जन्म लेती है, न कभी मरती है।' },
      { ref: '2.47', en: 'Your right is to the work alone, never to its fruits.', hi: 'तुम्हारा अधिकार केवल कर्म पर है, उसके फल पर कभी नहीं।' },
      { ref: '2.48', en: 'Evenness of mind is yoga.', hi: 'मन की समता ही योग है।' },
      { ref: '2.56', en: 'The wise are unshaken by sorrow and free from craving, fear and anger.', hi: 'ज्ञानी दुःख में विचलित नहीं होता और लालसा, भय व क्रोध से मुक्त रहता है।' },
    ],
    practice: 'Choose one task today. Give it your full care, and let go of how it turns out.',
    practiceHi: 'आज एक काम चुनें। उसे पूरे मन से करें और परिणाम की चिंता छोड़ दें।',
  },
  {
    id: 3,
    name: 'Karma Yoga',
    meaning: 'The Yoga of Action',
    meaningHi: 'कर्म का योग',
    motif: 'yajna',
    accent: '#C0703A',
    intro:
      'If knowledge is higher, why act at all? Krishna explains that no one can live without acting, and that work done as an offering, free of selfish desire, purifies the heart and keeps the world in balance.',
    introHi:
      'यदि ज्ञान श्रेष्ठ है तो कर्म क्यों करें? श्रीकृष्ण समझाते हैं कि कोई भी कर्म किए बिना नहीं रह सकता, और स्वार्थ छोड़कर यज्ञ-भाव से किया गया कर्म हृदय को शुद्ध करता है और संसार का संतुलन बनाए रखता है।',
    teachings: [
      { ref: '3.5', en: 'No one can stay without action, even for a moment.', hi: 'कोई भी क्षण भर भी कर्म किए बिना नहीं रह सकता।' },
      { ref: '3.8', en: 'Do your duty; action is better than inaction.', hi: 'अपना कर्तव्य करो; कर्म न करने से कर्म करना श्रेष्ठ है।' },
      { ref: '3.9', en: 'Work done as an offering does not bind.', hi: 'यज्ञ-भाव से किया गया कर्म बंधन नहीं बनता।' },
      { ref: '3.35', en: 'Better your own path, imperfectly walked, than another’s done well.', hi: 'दूसरे का धर्म अच्छी तरह निभाने से अपना धर्म अधूरा निभाना भी श्रेष्ठ है।' },
    ],
    practice: 'Do one piece of work today as a quiet gift, expecting nothing back.',
    practiceHi: 'आज एक काम बिना किसी अपेक्षा के, मौन भेंट की तरह करें।',
  },
  {
    id: 4,
    name: 'Jnana Karma Sannyasa Yoga',
    meaning: 'The Yoga of Knowledge and Renunciation of Action',
    meaningHi: 'ज्ञान और कर्म-संन्यास का योग',
    motif: 'sun',
    accent: '#C9963F',
    intro:
      'Krishna reveals that he taught this yoga long ago, and that he comes age after age to protect goodness. He shows how to see action in inaction, and how the fire of knowledge burns away the bonds of karma.',
    introHi:
      'श्रीकृष्ण बताते हैं कि यह योग उन्होंने प्राचीन काल में सिखाया था और वे हर युग में धर्म की रक्षा के लिए प्रकट होते हैं। वे कर्म में अकर्म देखने की कला और ज्ञान की अग्नि से कर्म-बंधन जलने की बात समझाते हैं।',
    teachings: [
      { ref: '4.7', en: 'Whenever goodness declines, I come forth.', hi: 'जब-जब धर्म की हानि होती है, मैं प्रकट होता हूँ।' },
      { ref: '4.18', en: 'See inaction in action, and action in inaction.', hi: 'कर्म में अकर्म और अकर्म में कर्म देखो।' },
      { ref: '4.34', en: 'Learn from the wise with humility, questions and service.', hi: 'विनम्रता, प्रश्न और सेवा से ज्ञानियों से सीखो।' },
      { ref: '4.38', en: 'Nothing in this world purifies like knowledge.', hi: 'इस संसार में ज्ञान के समान पवित्र कुछ नहीं है।' },
    ],
    practice: 'Ask someone wiser than you one sincere question this week.',
    practiceHi: 'इस सप्ताह अपने से अधिक ज्ञानी व्यक्ति से एक सच्चा प्रश्न पूछें।',
  },
  {
    id: 5,
    name: 'Karma Sannyasa Yoga',
    meaning: 'The Yoga of Renunciation',
    meaningHi: 'संन्यास का योग',
    motif: 'lotus',
    accent: '#B88A57',
    intro:
      'Is it better to renounce action or to act? Krishna says both lead to freedom, but selfless action is the easier road. Whoever works without attachment stays untouched, like a lotus leaf on water.',
    introHi:
      'कर्म छोड़ना श्रेष्ठ है या कर्म करना? श्रीकृष्ण कहते हैं दोनों मुक्ति की ओर ले जाते हैं, पर निःस्वार्थ कर्म सरल मार्ग है। आसक्ति रहित होकर काम करने वाला जल में कमल-पत्र की तरह अछूता रहता है।',
    teachings: [
      { ref: '5.2', en: 'Renunciation and selfless action both lead to the highest good.', hi: 'संन्यास और निःस्वार्थ कर्म दोनों परम कल्याण देते हैं।' },
      { ref: '5.10', en: 'Untouched by wrong, like a lotus leaf by water.', hi: 'जैसे कमल-पत्र जल से, वैसे ही वह पाप से अछूता रहता है।' },
      { ref: '5.18', en: 'The wise see the same Self in a scholar, a cow and an outcast.', hi: 'ज्ञानी विद्वान, गाय और चांडाल में एक ही आत्मा देखते हैं।' },
      { ref: '5.29', en: 'Peace comes from knowing the Lord as the friend of all beings.', hi: 'भगवान को सब प्राणियों का मित्र जानकर शांति मिलती है।' },
    ],
    practice: 'Notice one person you usually overlook, and treat them as you would a guest.',
    practiceHi: 'किसी ऐसे व्यक्ति पर ध्यान दें जिसे आप अक्सर अनदेखा करते हैं, और उससे अतिथि जैसा व्यवहार करें।',
  },
  {
    id: 6,
    name: 'Dhyana Yoga',
    meaning: 'The Yoga of Meditation',
    meaningHi: 'ध्यान का योग',
    motif: 'lamp',
    accent: '#A98A54',
    intro:
      'Krishna describes meditation: a quiet place, a steady posture, a balanced life and a mind gathered inward. The mind is restless, he admits, but practice and detachment can tame it.',
    introHi:
      'श्रीकृष्ण ध्यान का वर्णन करते हैं: शांत स्थान, स्थिर आसन, संतुलित जीवन और भीतर की ओर एकत्र मन। वे मानते हैं कि मन चंचल है, पर अभ्यास और वैराग्य से वश में आता है।',
    teachings: [
      { ref: '6.5', en: 'Lift yourself by yourself; the mind can be your friend or your enemy.', hi: 'अपने द्वारा अपना उद्धार करो; मन ही मित्र है और मन ही शत्रु।' },
      { ref: '6.17', en: 'Yoga is for one who is moderate in food, rest, work and sleep.', hi: 'योग उसके लिए है जो आहार, विहार, कर्म और नींद में संयमी है।' },
      { ref: '6.19', en: 'A steady mind is like a lamp in a windless place.', hi: 'स्थिर मन वायु रहित स्थान में रखे दीपक की तरह है।' },
      { ref: '6.35', en: 'The mind is restless, but it is mastered by practice and detachment.', hi: 'मन चंचल है, पर अभ्यास और वैराग्य से वश में होता है।' },
    ],
    practice: 'Sit quietly for five minutes. When the mind wanders, gently bring it back.',
    practiceHi: 'पाँच मिनट शांत बैठें। मन भटके तो धीरे से उसे वापस लाएँ।',
  },
  {
    id: 7,
    name: 'Jnana Vijnana Yoga',
    meaning: 'The Yoga of Knowledge and Realisation',
    meaningHi: 'ज्ञान और विज्ञान का योग',
    motif: 'pearls',
    accent: '#9E8A66',
    intro:
      'Krishna speaks of his lower and higher natures, and how everything rests in him like pearls strung on a thread. Few seek him, fewer know him truly, and the wise devotee is dearest of all.',
    introHi:
      'श्रीकृष्ण अपनी अपरा और परा प्रकृति के बारे में बताते हैं, और कैसे सब कुछ उनमें धागे में पिरोई मणियों की तरह स्थित है। कुछ ही उन्हें खोजते हैं, उससे भी कम उन्हें सच में जानते हैं, और ज्ञानी भक्त उन्हें सबसे प्रिय है।',
    teachings: [
      { ref: '7.7', en: 'All this is strung on Me like pearls on a thread.', hi: 'यह सब मुझमें धागे में मणियों की तरह पिरोया है।' },
      { ref: '7.8', en: 'I am the taste in water and the light of the sun and moon.', hi: 'मैं जल में रस हूँ, सूर्य और चंद्रमा का प्रकाश हूँ।' },
      { ref: '7.14', en: 'My divine illusion is hard to cross; those who take refuge in Me cross it.', hi: 'मेरी दैवी माया दुस्तर है; जो मेरी शरण लेते हैं, वे इसे पार कर जाते हैं।' },
      { ref: '7.16', en: 'Four kinds of people turn to the Divine.', hi: 'चार प्रकार के लोग भगवान की ओर आते हैं।' },
    ],
    practice: 'In one ordinary thing today — water, light, a meal — look for the sacred.',
    practiceHi: 'आज किसी साधारण चीज़ में — जल, प्रकाश, भोजन — पवित्रता देखें।',
  },
  {
    id: 8,
    name: 'Akshara Brahma Yoga',
    meaning: 'The Yoga of the Imperishable Brahman',
    meaningHi: 'अक्षर ब्रह्म का योग',
    motif: 'om',
    accent: '#8F8A72',
    intro:
      'Arjuna asks about Brahman, the Self and the moment of death. Krishna teaches that whatever one remembers at the end, one attains. So remember the Divine at all times, and keep doing your work.',
    introHi:
      'अर्जुन ब्रह्म, आत्मा और मृत्यु के क्षण के बारे में पूछते हैं। श्रीकृष्ण सिखाते हैं कि अंत समय जिसका स्मरण होता है, वही प्राप्त होता है। इसलिए सदा भगवान का स्मरण करते हुए अपना कर्म करते रहो।',
    teachings: [
      { ref: '8.6', en: 'Whatever one remembers at the end, that one attains.', hi: 'अंत समय जिसका स्मरण होता है, वही प्राप्त होता है।' },
      { ref: '8.7', en: 'Remember Me at all times, and fight.', hi: 'हर समय मेरा स्मरण करो और युद्ध करो।' },
      { ref: '8.13', en: 'Om, the single syllable, is the way to the highest.', hi: 'एकाक्षर ॐ परम गति का मार्ग है।' },
      { ref: '8.15', en: 'Those who reach Me are not born again into sorrow.', hi: 'मुझे पाने वाले दुःखों के घर इस जन्म में फिर नहीं आते।' },
    ],
    practice: 'Begin and end your day with one minute of remembrance.',
    practiceHi: 'दिन की शुरुआत और अंत एक मिनट के स्मरण से करें।',
  },
  {
    id: 9,
    name: 'Raja Vidya Raja Guhya Yoga',
    meaning: 'The Yoga of Royal Knowledge and Royal Secret',
    meaningHi: 'राजविद्या और राजगुह्य का योग',
    motif: 'offering',
    accent: '#B07B52',
    intro:
      'Krishna shares the most secret knowledge: he pervades the universe yet is not bound by it. Whatever is offered with love — even a leaf, a flower, a fruit or a little water — reaches him.',
    introHi:
      'श्रीकृष्ण परम गुह्य ज्ञान बताते हैं: वे पूरे जगत में व्याप्त हैं, फिर भी उससे बँधे नहीं। प्रेम से अर्पित कुछ भी — एक पत्ता, फूल, फल या थोड़ा जल — उन तक पहुँचता है।',
    teachings: [
      { ref: '9.4', en: 'This whole world is pervaded by Me.', hi: 'यह सारा जगत मुझसे व्याप्त है।' },
      { ref: '9.22', en: 'I bring what they lack and keep what they have.', hi: 'मैं उनके अभाव पूरे करता हूँ और जो उनके पास है उसकी रक्षा करता हूँ।' },
      { ref: '9.26', en: 'A leaf, a flower, a fruit or water, offered with love, I accept.', hi: 'प्रेम से अर्पित पत्र, पुष्प, फल या जल मैं स्वीकार करता हूँ।' },
      { ref: '9.31', en: 'My devotee never perishes.', hi: 'मेरा भक्त कभी नष्ट नहीं होता।' },
    ],
    practice: 'Offer something small today — a flower, a kind word, your full attention.',
    practiceHi: 'आज कुछ छोटा अर्पित करें — एक फूल, एक मीठा शब्द, अपना पूरा ध्यान।',
  },
  {
    id: 10,
    name: 'Vibhuti Yoga',
    meaning: 'The Yoga of Divine Glories',
    meaningHi: 'विभूति का योग',
    motif: 'mountain',
    accent: '#8E8F7A',
    intro:
      'To help Arjuna recognise him everywhere, Krishna names his glories: among mountains the Himalaya, among rivers the Ganga, among trees the sacred fig. Whatever is glorious springs from a spark of his splendour.',
    introHi:
      'अर्जुन उन्हें हर जगह पहचान सकें, इसके लिए श्रीकृष्ण अपनी विभूतियाँ बताते हैं: पर्वतों में हिमालय, नदियों में गंगा, वृक्षों में पीपल। जो कुछ भी महिमामय है, वह उनके तेज के एक अंश से उत्पन्न है।',
    teachings: [
      { ref: '10.8', en: 'I am the source of all; from Me everything proceeds.', hi: 'मैं सबका मूल हूँ; मुझसे ही सब प्रवृत्त होता है।' },
      { ref: '10.10', en: 'To the devoted I give the understanding by which they reach Me.', hi: 'प्रेम से भजने वालों को मैं वह बुद्धियोग देता हूँ जिससे वे मुझे पाते हैं।' },
      { ref: '10.20', en: 'I am the Self seated in the hearts of all beings.', hi: 'मैं सब प्राणियों के हृदय में स्थित आत्मा हूँ।' },
      { ref: '10.41', en: 'Whatever is glorious is a spark of My splendour.', hi: 'जो कुछ भी महिमामय है, वह मेरे तेज का अंश है।' },
    ],
    practice: 'Spend a few minutes with something beautiful in nature, and simply look.',
    practiceHi: 'कुछ मिनट प्रकृति की किसी सुंदर चीज़ के साथ बिताएँ और बस देखें।',
  },
  {
    id: 11,
    name: 'Vishvarupa Darshana Yoga',
    meaning: 'The Vision of the Cosmic Form',
    meaningHi: 'विश्वरूप दर्शन का योग',
    motif: 'cosmos',
    accent: '#6F7FA6',
    intro:
      'Arjuna asks to see Krishna’s universal form. Given divine sight, he sees all worlds and beings within one radiant form, brighter than a thousand suns, and trembles in awe until Krishna returns to his gentle form.',
    introHi:
      'अर्जुन श्रीकृष्ण का विश्वरूप देखना चाहते हैं। दिव्य दृष्टि पाकर वे हज़ार सूर्यों से भी अधिक प्रकाशमान एक ही रूप में सारे लोक और प्राणी देखते हैं, और विस्मय से काँप उठते हैं, जब तक श्रीकृष्ण अपने सौम्य रूप में नहीं लौट आते।',
    teachings: [
      { ref: '11.12', en: 'If a thousand suns were to rise at once in the sky.', hi: 'यदि आकाश में हज़ार सूर्य एक साथ उदय हों।' },
      { ref: '11.32', en: 'I am Time, the mighty destroyer of worlds.', hi: 'मैं लोकों का नाश करने वाला महाकाल हूँ।' },
      { ref: '11.33', en: 'Be merely an instrument.', hi: 'तुम केवल निमित्त बनो।' },
      { ref: '11.54', en: 'By single-minded devotion I can be known and seen.', hi: 'अनन्य भक्ति से ही मुझे जाना और देखा जा सकता है।' },
    ],
    practice: 'Look at the night sky, or a vast view, and feel how small your worries are.',
    practiceHi: 'रात के आकाश या किसी विशाल दृश्य को देखें, और अनुभव करें कि आपकी चिंताएँ कितनी छोटी हैं।',
  },
  {
    id: 12,
    name: 'Bhakti Yoga',
    meaning: 'The Yoga of Devotion',
    meaningHi: 'भक्ति का योग',
    motif: 'devotion',
    accent: '#B06B6B',
    intro:
      'Which is better: worship of the formless, or loving devotion to the Divine with form? Krishna praises devotion and describes the devotee dear to him: free of hatred, friendly and compassionate, steady in praise and in blame.',
    introHi:
      'निराकार की उपासना श्रेष्ठ है या साकार भगवान की प्रेमपूर्ण भक्ति? श्रीकृष्ण भक्ति की प्रशंसा करते हैं और अपने प्रिय भक्त का वर्णन करते हैं: द्वेष रहित, मैत्रीपूर्ण, करुणामय, और निंदा-स्तुति में समान।',
    teachings: [
      { ref: '12.8', en: 'Fix your mind on Me alone, and you will dwell in Me.', hi: 'अपना मन मुझमें ही लगाओ, तुम मुझमें ही निवास करोगे।' },
      { ref: '12.10', en: 'If you cannot practise, then do your work for My sake.', hi: 'यदि अभ्यास न कर सको तो मेरे लिए कर्म करो।' },
      { ref: '12.13', en: 'Dear to Me is one who hates no being and is friendly and compassionate.', hi: 'जो किसी से द्वेष नहीं करता, मैत्रीपूर्ण और करुणामय है, वह मुझे प्रिय है।' },
      { ref: '12.18', en: 'Alike to friend and foe, in honour and in dishonour.', hi: 'शत्रु-मित्र और मान-अपमान में समान।' },
    ],
    practice: 'Let go of one small resentment today.',
    practiceHi: 'आज एक छोटी-सी नाराज़गी को छोड़ दें।',
  },
  {
    id: 13,
    name: 'Kshetra Kshetrajna Vibhaga Yoga',
    meaning: 'The Field and the Knower of the Field',
    meaningHi: 'क्षेत्र और क्षेत्रज्ञ के विभाग का योग',
    motif: 'field',
    accent: '#8A9A5B',
    intro:
      'The body is the field; the one who knows it is the knower of the field. Krishna lists the qualities that make up true knowledge, and shows the Self that lights the body as the one sun lights the whole world.',
    introHi:
      'शरीर क्षेत्र है; जो इसे जानता है वह क्षेत्रज्ञ है। श्रीकृष्ण सच्चे ज्ञान के गुण बताते हैं, और दिखाते हैं कि आत्मा शरीर को वैसे ही प्रकाशित करती है जैसे एक सूर्य पूरे जगत को।',
    teachings: [
      { ref: '13.1', en: 'This body is called the field; the one who knows it is its knower.', hi: 'यह शरीर क्षेत्र कहलाता है; जो इसे जानता है वह क्षेत्रज्ञ है।' },
      { ref: '13.7', en: 'Humility, sincerity, non-violence, patience and uprightness are knowledge.', hi: 'अमानित्व, दम्भ का अभाव, अहिंसा, क्षमा और सरलता ही ज्ञान है।' },
      { ref: '13.27', en: 'One who sees the Lord dwelling equally in all beings truly sees.', hi: 'जो परमेश्वर को सब प्राणियों में समान रूप से स्थित देखता है, वही यथार्थ देखता है।' },
      { ref: '13.33', en: 'As the one sun lights this whole world, the Self lights the body.', hi: 'जैसे एक सूर्य पूरे जगत को प्रकाशित करता है, वैसे ही आत्मा शरीर को।' },
    ],
    practice: 'Watch your thoughts for a minute as if they belonged to someone else.',
    practiceHi: 'एक मिनट अपने विचारों को ऐसे देखें जैसे वे किसी और के हों।',
  },
  {
    id: 14,
    name: 'Gunatraya Vibhaga Yoga',
    meaning: 'The Yoga of the Three Qualities',
    meaningHi: 'तीन गुणों के विभाग का योग',
    motif: 'strands',
    accent: '#7E8C9E',
    intro:
      'All of nature is woven from three qualities: sattva (clarity), rajas (passion) and tamas (inertia). Krishna explains how each one binds us, and how steady devotion carries us beyond all three.',
    introHi:
      'सारी प्रकृति तीन गुणों से बुनी है: सत्त्व (प्रकाश), रजस् (राग) और तमस् (जड़ता)। श्रीकृष्ण बताते हैं कि हर गुण कैसे बाँधता है, और अटल भक्ति कैसे तीनों के पार ले जाती है।',
    teachings: [
      { ref: '14.5', en: 'Sattva, rajas and tamas bind the soul to the body.', hi: 'सत्त्व, रज और तम आत्मा को शरीर से बाँधते हैं।' },
      { ref: '14.9', en: 'Sattva binds through joy, rajas through action, tamas through heedlessness.', hi: 'सत्त्व सुख से, रज कर्म से और तम प्रमाद से बाँधता है।' },
      { ref: '14.24', en: 'The one beyond the qualities is the same in pleasure and pain.', hi: 'गुणातीत सुख-दुःख में समान रहता है।' },
      { ref: '14.26', en: 'Unfailing devotion carries one beyond the three qualities.', hi: 'अव्यभिचारी भक्ति तीनों गुणों के पार ले जाती है।' },
    ],
    practice: 'Notice which quality is strongest in you today, and choose one clear, calm act.',
    practiceHi: 'आज देखें कि कौन-सा गुण आप में प्रबल है, और एक शांत, स्पष्ट कार्य चुनें।',
  },
  {
    id: 15,
    name: 'Purushottama Yoga',
    meaning: 'The Yoga of the Supreme Person',
    meaningHi: 'पुरुषोत्तम का योग',
    motif: 'tree',
    accent: '#5E8A6E',
    intro:
      'Krishna describes the world as an eternal fig tree with roots above and branches below, to be cut with the axe of detachment. He is the light of the sun, the warmth within all life, and the Supreme Person beyond all that perishes.',
    introHi:
      'श्रीकृष्ण संसार को ऊपर जड़ों और नीचे शाखाओं वाले सनातन पीपल वृक्ष के रूप में बताते हैं, जिसे वैराग्य की कुल्हाड़ी से काटना है। वे सूर्य का प्रकाश हैं, सब प्राणियों की ऊष्मा हैं, और नश्वर से परे पुरुषोत्तम हैं।',
    teachings: [
      { ref: '15.1', en: 'The world is an eternal fig tree, roots above and branches below.', hi: 'संसार ऊपर जड़ और नीचे शाखाओं वाला सनातन पीपल वृक्ष है।' },
      { ref: '15.3', en: 'Cut it down with the strong axe of detachment.', hi: 'इसे दृढ़ वैराग्य रूपी शस्त्र से काटो।' },
      { ref: '15.7', en: 'An eternal part of Me becomes the living soul.', hi: 'मेरा ही सनातन अंश जीव बनता है।' },
      { ref: '15.15', en: 'I am seated in the hearts of all.', hi: 'मैं सबके हृदय में स्थित हूँ।' },
    ],
    practice: 'Give up one habit you keep only out of attachment, for a single day.',
    practiceHi: 'केवल आसक्ति से चल रही एक आदत को एक दिन के लिए छोड़ें।',
  },
  {
    id: 16,
    name: 'Daivasura Sampad Vibhaga Yoga',
    meaning: 'The Divine and the Demonic Natures',
    meaningHi: 'दैवी और आसुरी संपदा का योग',
    motif: 'paths',
    accent: '#9A6B4F',
    intro:
      'Krishna contrasts two natures: the divine — fearless, pure, generous and gentle — which leads to freedom; and the demonic — proud, harsh and greedy — which leads to bondage. Desire, anger and greed are the three gates to ruin.',
    introHi:
      'श्रीकृष्ण दो स्वभावों की तुलना करते हैं: दैवी — निर्भय, शुद्ध, उदार और कोमल — जो मुक्ति देता है; और आसुरी — अहंकारी, कठोर और लोभी — जो बंधन देता है। काम, क्रोध और लोभ नरक के तीन द्वार हैं।',
    teachings: [
      { ref: '16.1', en: 'Fearlessness, purity of heart and steadfastness in knowledge are divine.', hi: 'अभय, अंतःकरण की शुद्धि और ज्ञान में दृढ़ता दैवी गुण हैं।' },
      { ref: '16.4', en: 'Hypocrisy, arrogance, anger and harshness belong to the demonic.', hi: 'दम्भ, घमंड, क्रोध और कठोरता आसुरी गुण हैं।' },
      { ref: '16.21', en: 'Desire, anger and greed: three gates to ruin.', hi: 'काम, क्रोध और लोभ विनाश के तीन द्वार हैं।' },
      { ref: '16.24', en: 'Let wisdom of scripture guide what you do.', hi: 'कर्तव्य-अकर्तव्य में शास्त्र को प्रमाण मानो।' },
    ],
    practice: 'When anger rises today, pause for three breaths before you speak.',
    practiceHi: 'आज क्रोध आए तो बोलने से पहले तीन साँस रुकें।',
  },
  {
    id: 17,
    name: 'Shraddhatraya Vibhaga Yoga',
    meaning: 'The Yoga of the Three Kinds of Faith',
    meaningHi: 'तीन प्रकार की श्रद्धा का योग',
    motif: 'faith',
    accent: '#A6845A',
    intro:
      'A person is made of their faith. Krishna shows how faith, food, worship, austerity and giving each take a clear, a restless or a dull form, and closes with the sacred words Om Tat Sat.',
    introHi:
      'मनुष्य श्रद्धामय है। श्रीकृष्ण दिखाते हैं कि श्रद्धा, आहार, यज्ञ, तप और दान — हर एक सात्त्विक, राजसिक या तामसिक रूप लेता है, और अंत में पवित्र शब्द ॐ तत् सत् बताते हैं।',
    teachings: [
      { ref: '17.3', en: 'As one’s faith is, so is one.', hi: 'जिसकी जैसी श्रद्धा, वह वैसा ही है।' },
      { ref: '17.8', en: 'Wholesome food brings life, strength, health and joy.', hi: 'सात्त्विक आहार आयु, बल, आरोग्य और प्रसन्नता बढ़ाता है।' },
      { ref: '17.15', en: 'Truthful, kind and helpful speech is austerity of speech.', hi: 'सत्य, प्रिय और हितकारी वाणी ही वाणी का तप है।' },
      { ref: '17.23', en: 'Om Tat Sat: the threefold name of the Absolute.', hi: 'ॐ तत् सत् — ब्रह्म का त्रिविध नाम।' },
    ],
    practice: 'Speak only what is true, kind and useful for one whole day.',
    practiceHi: 'पूरे एक दिन केवल सत्य, प्रिय और हितकारी ही बोलें।',
  },
  {
    id: 18,
    name: 'Moksha Sannyasa Yoga',
    meaning: 'The Yoga of Liberation through Renunciation',
    meaningHi: 'मोक्ष और संन्यास का योग',
    motif: 'conch',
    accent: '#C79A4A',
    intro:
      'The final chapter gathers every teaching: true renunciation means giving up attachment, not action, and each of us grows by doing our own work as worship. Krishna’s last word is to take refuge in him, and Arjuna rises, his doubts gone, ready to act.',
    introHi:
      'अंतिम अध्याय सारी शिक्षाओं को समेटता है: सच्चा संन्यास कर्म नहीं, आसक्ति का त्याग है, और हर व्यक्ति अपना कर्म पूजा मानकर करने से ऊँचा उठता है। श्रीकृष्ण का अंतिम वचन है उनकी शरण लेना, और अर्जुन संशय-मुक्त होकर कर्म के लिए उठ खड़े होते हैं।',
    teachings: [
      { ref: '18.2', en: 'Renunciation is giving up the fruits of action, not action itself.', hi: 'संन्यास कर्मफल का त्याग है, कर्म का नहीं।' },
      { ref: '18.46', en: 'Worship the Divine through your own work.', hi: 'अपने कर्म से भगवान की पूजा करो।' },
      { ref: '18.66', en: 'Take refuge in Me alone; do not grieve.', hi: 'केवल मेरी शरण में आओ; शोक मत करो।' },
      { ref: '18.73', en: 'My delusion is gone. I will do as you say.', hi: 'मेरा मोह नष्ट हो गया। मैं आपकी आज्ञा का पालन करूँगा।' },
    ],
    practice: 'Finish one thing you have been putting off, and offer the effort, not the result.',
    practiceHi: 'जो काम टाल रहे थे उसे पूरा करें, और परिणाम नहीं, अपना प्रयास अर्पित करें।',
  },
];

export function editorialFor(chapter: number): ChapterEditorial {
  return CHAPTERS[chapter - 1];
}
