import type { TextStyle } from 'react-native';

// Font files are embedded at build time by the expo-font config plugin; on Android the
// family name is the file name.
export const fonts = {
  display: 'CormorantGaramond-SemiBold',
  displayItalic: 'CormorantGaramond-MediumItalic',
  serif: 'Literata-Regular',
  serifBold: 'Literata-SemiBold',
  serifItalic: 'Literata-Italic',
  ui: 'Mukta-Regular',
  uiMedium: 'Mukta-Medium',
  uiBold: 'Mukta-SemiBold',
  sanskrit: 'TiroDevanagariSanskrit-Regular',
  hindi: 'TiroDevanagariHindi-Regular',
} as const;

export type TypeVariant =
  | 'display'
  | 'title1'
  | 'title2'
  | 'title3'
  | 'heading'
  | 'body'
  | 'bodyStrong'
  | 'reading'
  | 'caption'
  | 'overline'
  | 'button'
  | 'sanskrit'
  | 'translit'
  | 'hindi';

export const typeScale: Record<TypeVariant, TextStyle> = {
  display: { fontFamily: fonts.display, fontSize: 36, lineHeight: 42, letterSpacing: 0.2 },
  title1: { fontFamily: fonts.display, fontSize: 30, lineHeight: 36 },
  title2: { fontFamily: fonts.display, fontSize: 24, lineHeight: 30 },
  title3: { fontFamily: fonts.display, fontSize: 20, lineHeight: 26 },
  heading: { fontFamily: fonts.uiBold, fontSize: 17, lineHeight: 23 },
  body: { fontFamily: fonts.ui, fontSize: 15, lineHeight: 22 },
  bodyStrong: { fontFamily: fonts.uiMedium, fontSize: 15, lineHeight: 22 },
  reading: { fontFamily: fonts.serif, fontSize: 17, lineHeight: 28 },
  caption: { fontFamily: fonts.ui, fontSize: 13, lineHeight: 18 },
  overline: { fontFamily: fonts.uiMedium, fontSize: 11, lineHeight: 14, letterSpacing: 1.4, textTransform: 'uppercase' },
  button: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 20, letterSpacing: 0.2 },
  sanskrit: { fontFamily: fonts.sanskrit, fontSize: 22, lineHeight: 38 },
  translit: { fontFamily: fonts.serifItalic, fontSize: 15, lineHeight: 24 },
  hindi: { fontFamily: fonts.hindi, fontSize: 18, lineHeight: 31 },
};

/** Picks a font for free text in a given language (UI strings, translations). */
export function fontForLanguage(lang: string, weight: 'regular' | 'medium' | 'bold' = 'regular'): string | undefined {
  if (lang === 'en' || lang === 'hi' || lang === 'mr' || lang === 'ne' || lang === 'sa') {
    return weight === 'bold' ? fonts.uiBold : weight === 'medium' ? fonts.uiMedium : fonts.ui;
  }
  // Other scripts use the system's Noto fonts, which cover them well on Android.
  return undefined;
}
