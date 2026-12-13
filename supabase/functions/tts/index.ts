// ElevenLabs text-to-speech proxy for signed-in users.
// - The ElevenLabs key lives only here (secret ELEVENLABS_API_KEY), never in the app.
// - Audio is cached in the public "tts-cache" bucket by a hash of voice + text, so the same
//   passage is generated once and then streamed from storage.
// - Each user may generate up to DAILY_CHAR_LIMIT new characters per day.
// Voices: ELEVENLABS_VOICE_<STYLE>[_HI] secrets override the defaults below. Voice ids are
// not secrets; only ELEVENLABS_API_KEY is required to switch the service on.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cors, json } from '../_shared/http.ts';

const DAILY_CHAR_LIMIT = Number(Deno.env.get('TTS_DAILY_CHAR_LIMIT') ?? '3000');
// "George" is an ElevenLabs default voice available on every plan; "Viraj" is a calm Hindi
// narrator from the ElevenLabs voice library. If a voice is refused, George is used instead.
const FALLBACK_VOICE = 'JBFqnCBsd6RMkjVDRZzb';
const DEFAULT_VOICES: Record<string, string> = {
  en: FALLBACK_VOICE,
  hi: 'uuyFQegRan8rpIQCGu9K',
};
const MAX_TEXT = 1200;
type Voice = 'recitation' | 'explanation' | 'story';

async function sha256(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const apiKey = Deno.env.get('ELEVENLABS_API_KEY');
  let body: { text?: string; voice?: Voice; language?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const text = (body.text ?? '').trim();
  const voice: Voice = body.voice === 'recitation' || body.voice === 'story' ? body.voice : 'explanation';
  if (!text || text.length > MAX_TEXT) return json({ error: 'bad_text' }, 400);

  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData.user) return json({ error: 'not_signed_in' }, 401);
  const userId = userData.user.id;

  const lang = (body.language ?? 'en').toLowerCase().startsWith('hi') ? 'hi' : 'en';
  const voiceId =
    Deno.env.get(`ELEVENLABS_VOICE_${voice.toUpperCase()}${lang === 'hi' ? '_HI' : ''}`) ?? DEFAULT_VOICES[lang];
  const model = Deno.env.get('ELEVENLABS_MODEL') ?? 'eleven_multilingual_v2';
  const key = await sha256(`${model}|${voice}|${voiceId ?? ''}|${body.language ?? ''}|${text}`);
  const path = `${voice}/${key}.mp3`;
  const publicUrl = admin.storage.from('tts-cache').getPublicUrl(path).data.publicUrl;

  const head = await fetch(publicUrl, { method: 'HEAD' });
  if (head.ok) return json({ url: publicUrl, cached: true, aiGenerated: true });

  if (!apiKey) return json({ error: 'not_configured' }, 503);

  const today = new Date().toISOString().slice(0, 10);
  const { data: usage } = await admin.from('tts_usage').select('characters').eq('user_id', userId).eq('day', today).maybeSingle();
  const used = usage?.characters ?? 0;
  if (used + text.length > DAILY_CHAR_LIMIT) return json({ error: 'daily_limit' }, 429);

  const speak = (id: string) =>
    fetch(`https://api.elevenlabs.io/v1/text-to-speech/${id}?output_format=mp3_44100_64`, {
      method: 'POST',
      headers: { 'xi-api-key': apiKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({
        text,
        model_id: model,
        voice_settings: { stability: 0.6, similarity_boost: 0.75, style: 0.15, use_speaker_boost: true },
      }),
    });
  let res = await speak(voiceId);
  if (!res.ok && voiceId !== FALLBACK_VOICE && [400, 401, 403, 404, 422].includes(res.status)) {
    console.warn('voice refused, using fallback', voiceId, res.status, await res.text());
    res = await speak(FALLBACK_VOICE);
  }
  if (!res.ok) {
    console.error('elevenlabs error', res.status, await res.text());
    return json({ error: 'provider_error' }, 502);
  }
  const audio = new Uint8Array(await res.arrayBuffer());
  const { error: upErr } = await admin.storage.from('tts-cache').upload(path, audio, { contentType: 'audio/mpeg', upsert: true });
  if (upErr) return json({ error: 'cache_failed' }, 500);
  await admin.from('tts_usage').upsert({ user_id: userId, day: today, characters: used + text.length });
  return json({ url: publicUrl, cached: false, aiGenerated: true });
});
