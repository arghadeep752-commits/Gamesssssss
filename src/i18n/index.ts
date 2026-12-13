import { useCallback } from 'react';
import { usePrefs } from '../store/prefs';
import { bn } from './bn';
import { en, type StringKey } from './en';
import { hi } from './hi';

const dictionaries: Record<string, Partial<Record<StringKey, string>>> = { en, hi, bn };

export type { StringKey };
export const UI_LANGUAGES = Object.keys(dictionaries);

export function translate(lang: string, key: StringKey, vars?: Record<string, string | number>): string {
  const raw = dictionaries[lang]?.[key] ?? en[key] ?? key;
  if (!vars) return raw;
  return raw.replace(/\{(\w+)\}/g, (_, k: string) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
}

/** Interface strings in the user's chosen app language (falls back to English). */
export function useT() {
  const lang = usePrefs((s) => s.uiLanguage);
  return useCallback((key: StringKey, vars?: Record<string, string | number>) => translate(lang, key, vars), [lang]);
}

/** Digits in the interface language (Devanagari / Bengali numerals where natural). */
export function localDigits(n: number | string, lang: string): string {
  const s = String(n);
  if (lang === 'hi') return s.replace(/[0-9]/g, (d) => '०१२३४५६७८९'[Number(d)]);
  if (lang === 'bn') return s.replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
  return s;
}
