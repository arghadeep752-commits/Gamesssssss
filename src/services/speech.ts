import * as Speech from 'expo-speech';

/** Device text-to-speech language for a content language. */
export function speechLanguage(lang: 'en' | 'hi' | 'sa'): string {
  if (lang === 'hi' || lang === 'sa') return 'hi-IN';
  return 'en-IN';
}

export async function hasVoiceFor(language: string): Promise<boolean> {
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    const prefix = language.split('-')[0];
    return voices.some((v) => v.language?.toLowerCase().startsWith(prefix));
  } catch {
    return false;
  }
}
