// Full pictures that the user handed to Claude, so that Claude can use them in any project.
export interface Picture {
  prompt: string;
  mime: string;
  width: number;
  height: number;
  bytes: number;
}
export interface Kept extends Picture {
  url: string;
  at: string;
}
export const MAX_BYTES = 20_000_000;
/** Anybody can connect a phone to this relay, so one phone and all together have a limit. */
export const PER_DAY = 60;
export const ALL_BYTES = 700_000_000;

const ENDINGS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
export const ending = (mime: string): string => ENDINGS[mime] ?? 'bin';

/** The kind of picture by its first bytes, or null. What the phone says about it is not trusted. */
export function kind(b: Uint8Array): string | null {
  const at = (i: number, text: string) => [...text].every((c, n) => b[i + n] === c.charCodeAt(0));
  if (b[0] === 0x89 && at(1, 'PNG')) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (at(0, 'RIFF') && at(8, 'WEBP')) return 'image/webp';
  if (at(0, 'GIF8')) return 'image/gif';
  return null;
}

/** A file name that cannot be guessed, also not by somebody who knows another picture of this phone. */
export async function fileName(link: string, mime: string): Promise<string> {
  const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('jodi-folder:' + link)));
  return `${hex(hash).slice(0, 20)}/${hex(crypto.getRandomValues(new Uint8Array(16)))}.${ending(mime)}`;
}

export const USE =
  'Use the link in any project: download it into a website, app or game (in Godot through Gmcp: download_asset), put it into a document, or pass it to another tool. ' +
  'Anyone with the link can open the picture. When it has to last, copy the file into the project instead of linking to it.';

export function describe(list: Kept[]): string {
  if (!list.length) return 'No pictures yet. The user has not handed one over in Jodi.';
  return (
    list.map((p, i) => `${i + 1}. ${p.url}\n   ${p.width} x ${p.height}, ${p.mime}, ${Math.round(p.bytes / 1024)} KB, ${p.at.slice(0, 16).replace('T', ' ')} UTC\n   Prompt: ${p.prompt || '(not known)'}`).join('\n') +
    `\n\n${USE}`
  );
}
