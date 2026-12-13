import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { appStorage } from './storage';

export type ThemePref = 'system' | 'light' | 'dark';
export type Translator = 'siva' | 'purohit';
export type ContentLanguage = 'en' | 'hi';
export type MotionPref = 'system' | 'reduce' | 'full';

export type Prefs = {
  theme: ThemePref;
  uiLanguage: string;
  contentLanguage: ContentLanguage;
  translator: Translator;
  showTransliteration: boolean;
  showWordMeanings: boolean;
  showCommentary: boolean;
  fontScale: number;
  lineSpacing: number;
  focusMode: boolean;
  motion: MotionPref;
  onboardingDone: boolean;
  welcomeDone: boolean;
  reminders: { enabled: boolean; hour: number; minute: number };
  audioRate: number;
  autoAdvance: boolean;
  /** Use the natural server voice (ElevenLabs) for read-aloud when signed in. */
  aiVoice: boolean;
  lessonSubtitles: boolean;
  lessonLanguage: ContentLanguage;
};

type PrefsStore = Prefs & {
  set: (patch: Partial<Prefs>) => void;
  reset: () => void;
};

export const defaultPrefs: Prefs = {
  theme: 'system',
  uiLanguage: 'en',
  contentLanguage: 'en',
  translator: 'siva',
  showTransliteration: true,
  showWordMeanings: true,
  showCommentary: true,
  fontScale: 1,
  lineSpacing: 1,
  focusMode: false,
  motion: 'system',
  onboardingDone: false,
  welcomeDone: false,
  reminders: { enabled: false, hour: 7, minute: 0 },
  audioRate: 1,
  autoAdvance: true,
  aiVoice: true,
  lessonSubtitles: true,
  lessonLanguage: 'en',
};

export const usePrefs = create<PrefsStore>()(
  persist(
    (set) => ({
      ...defaultPrefs,
      set: (patch) => set(patch),
      reset: () => set({ ...defaultPrefs, onboardingDone: true, welcomeDone: true }),
    }),
    {
      name: 'gitazen.prefs',
      version: 1,
      storage: appStorage,
      partialize: ({ set: _s, reset: _r, ...rest }) => rest,
    },
  ),
);

/** Preferences that follow a signed-in user to other devices. */
export const SYNCED_PREF_KEYS = [
  'theme',
  'uiLanguage',
  'contentLanguage',
  'translator',
  'showTransliteration',
  'showWordMeanings',
  'showCommentary',
  'fontScale',
  'lineSpacing',
  'audioRate',
  'lessonSubtitles',
  'lessonLanguage',
] as const satisfies readonly (keyof Prefs)[];
