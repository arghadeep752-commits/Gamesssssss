import Constants from 'expo-constants';
import { NARRATIONS } from './media.generated';

const extra = (Constants.expoConfig?.extra ?? {}) as { mediaBase?: string };
const BASE = extra.mediaBase ?? 'https://github.com/arghadeep752-commits/Gamesssssss/releases/download';
export const AUDIO_RELEASE = 'gitazen-audio-v1';
export const CONTENT_RELEASE = 'gitazen-content-v1';

/** Human Sanskrit recitation of one verse (re-hosted from The Gita Initiative dataset). */
export function recitationUrl(verseId: string): string {
  return `${BASE}/${AUDIO_RELEASE}/${verseId.replace('.', '-')}.mp3`;
}

/** ElevenLabs-voiced chapter introduction, when one has been produced. */
export function narrationUrl(chapter: number): string | undefined {
  const file = NARRATIONS[chapter];
  return file ? `${BASE}/${AUDIO_RELEASE}/${file}` : undefined;
}

export function packUrl(file: string): string {
  return `${BASE}/${CONTENT_RELEASE}/${file}`;
}
