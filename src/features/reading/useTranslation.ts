import type { Verse } from '../../content';
import { TRANSLATIONS } from '../../content/sources';
import { usePrefs, type ContentLanguage, type Translator } from '../../store/prefs';

export type TranslationKey = Translator | 'hi';

export function translationOf(v: Verse, key: TranslationKey): string {
  if (key === 'hi') return v.t.hi ?? v.t.siva;
  return v.t[key];
}

/** The translation the reader asked for: Hindi first if chosen, otherwise their English translator. */
export function preferredKey(lang: ContentLanguage, translator: Translator, v?: Verse): TranslationKey {
  if (lang === 'hi' && (!v || v.t.hi)) return 'hi';
  return translator;
}

export function usePreferredTranslation(v?: Verse): { key: TranslationKey; text: string; name: string } {
  const lang = usePrefs((s) => s.contentLanguage);
  const translator = usePrefs((s) => s.translator);
  const key = preferredKey(lang, translator, v);
  return { key, text: v ? translationOf(v, key) : '', name: TRANSLATIONS[key].name };
}
