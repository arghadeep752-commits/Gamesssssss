// Where every piece of Gitazen's content comes from, its licence, and its review status.
import { ART_COUNT } from './art.generated';
import { NARRATIONS } from './media.generated';

export type ReviewStatus = 'verified' | 'human_reviewed' | 'machine_translated' | 'editorial' | 'ai_voice';

export type Source = {
  key: string;
  title: string;
  author: string;
  detail: string;
  license: string;
  status: ReviewStatus;
  url?: string;
};

const ALL_SOURCES: Source[] = [
  {
    key: 'sanskrit',
    title: 'Sanskrit text (Devanagari)',
    author: 'Vyāsa · IIT Kanpur Gita Supersite edition',
    detail:
      'Text of the Supersite edition as packaged by vedicscriptures/bhagavad-gita-data, checked letter by letter against a second edition (The Gita Initiative). Where the edition prints an alternate reading in brackets, the common printed reading is used.',
    license: 'Public domain (ancient scripture)',
    status: 'verified',
    url: 'https://www.gitasupersite.iitk.ac.in',
  },
  {
    key: 'iast',
    title: 'Transliteration (IAST)',
    author: 'Gitazen rule-based transliterator',
    detail: 'Generated letter by letter from the Devanagari, then checked against an independent transliteration of all 700 verses.',
    license: 'Part of Gitazen',
    status: 'verified',
  },
  {
    key: 'siva',
    title: 'English translation, word meanings and commentary',
    author: 'Swami Sivananda (1887–1963)',
    detail:
      'From "The Bhagavad Gita" (Divine Life Society), via The Gita Initiative’s open dataset, original (unedited) file. Only scraping artifacts were repaired: verse-number prefixes, lost colons and dashes, and the "qu" letter pair dropped from words such as "equal" and "conquered".',
    license: 'Public domain in India (author died 1963)',
    status: 'verified',
    url: 'https://github.com/gita/gita',
  },
  {
    key: 'purohit',
    title: 'English translation',
    author: 'Shri Purohit Swami (1882–1941)',
    detail: 'From "The Geeta: The Gospel of the Lord Shri Krishna" (Faber & Faber, 1935), via The Gita Initiative’s open dataset.',
    license: 'Public domain in India and the UK',
    status: 'verified',
    url: 'https://github.com/gita/gita',
  },
  {
    key: 'hi',
    title: 'Hindi translation',
    author: 'Printed edition digitised by IGNCA (translator not named in the dataset)',
    detail:
      'From a copy of "Srimad Bhagavad Gita" in the Central Archaeological Library, New Delhi, digitised by IGNCA, as transcribed in the JDhruv14/Bhagavad-Gita_Dataset on Hugging Face. Each row is matched to its verse by comparing the Sanskrit. The transcription comes from a scan, so it is marked as under review.',
    license: 'Printed edition believed to be in the public domain; transcription published openly on Hugging Face',
    status: 'human_reviewed',
    url: 'https://huggingface.co/datasets/JDhruv14/Bhagavad-Gita_Dataset',
  },
  {
    key: 'classical',
    title: 'Classical Sanskrit commentaries (optional download)',
    author: 'Śaṅkara, Rāmānuja, Madhva, Abhinavagupta, Śrīdhara, Madhusūdana and others',
    detail: 'Sanskrit commentaries from the Gita Supersite, via The Gita Initiative’s open dataset. Each is kept separate and attributed to its commentator.',
    license: 'Public domain (classical texts)',
    status: 'verified',
    url: 'https://github.com/gita/gita',
  },
  {
    key: 'recitation',
    title: 'Sanskrit verse recitations (audio)',
    author: 'The Gita Initiative open dataset (reciter not named by the source)',
    detail:
      'Human recitations of every verse, re-hosted unchanged on Gitazen’s release page for reliable streaming. In chapter 1 the recordings follow that dataset’s verse division, so verses 20–21 and 28 may begin or end half a line differently from the text shown.',
    license: 'The Unlicense (public-domain dedication by the dataset)',
    status: 'human_reviewed',
    url: 'https://github.com/gita/gita',
  },
  {
    key: 'narration',
    title: 'Chapter introductions (audio)',
    author: 'Gitazen script, voiced with ElevenLabs',
    detail: 'Narrations of Gitazen’s own chapter introductions in an AI voice. They are explanations, never presented as traditional recitation.',
    license: 'Gitazen',
    status: 'ai_voice',
  },
  {
    key: 'art',
    title: 'Illustrations',
    author: 'Generated with FLUX.1 [schnell] on Hugging Face from Gitazen’s prompts',
    detail: 'AI-generated decorative artwork for chapters, lessons and onboarding. They are illustrations, not depictions of scripture.',
    license: 'Apache-2.0 model licence; prompts and selection © Gitazen',
    status: 'editorial',
    url: 'https://huggingface.co/black-forest-labs/FLUX.1-schnell',
  },
  {
    key: 'editorial',
    title: 'Introductions, key teachings, daily practices, topics and lessons',
    author: 'Gitazen',
    detail: 'Our own explanatory writing, shown separately from the scripture and from the translations, with verse references for every teaching.',
    license: '© Gitazen',
    status: 'editorial',
  },
  {
    key: 'fonts',
    title: 'Typefaces',
    author: 'Cormorant Garamond, Literata, Mukta, Tiro Devanagari Sanskrit, Tiro Devanagari Hindi',
    detail: 'Font files are bundled in the app (assets/fonts) with their licence texts.',
    license: 'SIL Open Font License 1.1',
    status: 'verified',
    url: 'https://fonts.google.com',
  },
];

/** Sources shown in Settings; audio and art entries appear once those assets exist. */
export const SOURCES: Source[] = ALL_SOURCES.filter(
  (s) => (s.key !== 'narration' || Object.keys(NARRATIONS).length > 0) && (s.key !== 'art' || ART_COUNT > 0),
);

export const STATUS_LABEL: Record<ReviewStatus, string> = {
  verified: 'Verified source',
  human_reviewed: 'Under review',
  machine_translated: 'Machine translated',
  editorial: 'Gitazen notes',
  ai_voice: 'AI voice',
};

export const TRANSLATIONS = {
  siva: { name: 'Swami Sivananda', language: 'en', status: 'verified' as ReviewStatus },
  purohit: { name: 'Shri Purohit Swami', language: 'en', status: 'verified' as ReviewStatus },
  hi: { name: 'हिन्दी अनुवाद', language: 'hi', status: 'human_reviewed' as ReviewStatus },
};
