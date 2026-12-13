// Natural "AI voice" read-aloud through Gitazen's server (Supabase function `tts`,
// which calls ElevenLabs with a key that never leaves the server). Used only for
// signed-in users and only when the server has a voice configured; otherwise the
// caller falls back to the device's own text-to-speech.
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from './supabase';

export type VoiceStyle = 'explanation' | 'story' | 'recitation';

const MAX_CHARS = 1200;
const cache = new Map<string, string>();
let unavailableUntil = 0;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/** Returns a streamable URL for `text` in the server voice, or null to use the device voice. */
export async function aiVoiceUrl(text: string, language: string, style: VoiceStyle = 'explanation'): Promise<string | null> {
  const clean = text.trim();
  if (!clean || clean.length > MAX_CHARS || Date.now() < unavailableUntil) return null;
  const key = `${style}|${language}|${clean}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const { data: auth } = await supabase.auth.getSession();
  if (!auth.session) return null;
  try {
    const { data, error } = await withTimeout(
      supabase.functions.invoke<{ url?: string }>('tts', { body: { text: clean, voice: style, language } }),
      15000,
    );
    if (error) {
      const status = error instanceof FunctionsHttpError ? (error.context as Response | undefined)?.status : undefined;
      // 503: no voice configured on the server yet; 429: daily allowance used up.
      unavailableUntil = Date.now() + (status === 503 ? 30 * 60_000 : status === 429 ? 60 * 60_000 : 60_000);
      return null;
    }
    if (data?.url) {
      cache.set(key, data.url);
      return data.url;
    }
  } catch {
    unavailableUntil = Date.now() + 60_000;
  }
  return null;
}
