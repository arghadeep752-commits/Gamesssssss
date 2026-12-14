import { CryptoDigestAlgorithm, digest } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { ungzip } from 'pako';
import { create } from 'zustand';
import { getVerses } from '../content';
import { packUrl, recitationUrl } from '../content/media';

export type PackInfo = {
  id: string;
  kind: 'commentary';
  author: string;
  era: string;
  language: string;
  file: string;
  bytes: number;
  rawBytes: number;
  sha256: string;
  verses: number;
};

type DownloadState = {
  /** id → 0..1 while downloading */
  progress: Record<string, number>;
  /** bumps whenever files change, so screens can re-read sizes */
  version: number;
  errors: Record<string, string>;
};

export const useDownloads = create<DownloadState>(() => ({ progress: {}, version: 0, errors: {} }));

function root(): Directory {
  const d = new Directory(Paths.document, 'gitazen');
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
}

function sub(name: 'audio' | 'packs'): Directory {
  const d = new Directory(root(), name);
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
}

function fileNameFromUrl(url: string): string {
  return url.split('/').pop() ?? url;
}

/** A downloaded copy of a remote audio file, if one exists on this phone. */
export function localFileFor(url: string): string | null {
  try {
    const f = new File(sub('audio'), fileNameFromUrl(url));
    return f.exists ? f.uri : null;
  } catch {
    return null;
  }
}

function setProgress(id: string, value: number | null) {
  const progress = { ...useDownloads.getState().progress };
  if (value === null) delete progress[id];
  else progress[id] = value;
  useDownloads.setState({ progress });
}

function bump() {
  useDownloads.setState({ version: useDownloads.getState().version + 1 });
}

async function downloadTo(url: string, dir: Directory, onProgress?: (p: number) => void): Promise<File> {
  const target = new File(dir, fileNameFromUrl(url));
  const tmp = new File(dir, `${fileNameFromUrl(url)}.part`);
  if (tmp.exists) tmp.delete();
  const file = await File.downloadFileAsync(url, tmp, {
    idempotent: true,
    onProgress: (p) => {
      if (onProgress && p.totalBytes > 0) onProgress(p.bytesWritten / p.totalBytes);
    },
  });
  if (target.exists) target.delete();
  file.moveSync(target);
  return target;
}

export function chapterAudioState(chapter: number): { downloaded: number; total: number } {
  const verses = getVerses(chapter);
  const downloaded = verses.filter((v) => localFileFor(recitationUrl(v.id))).length;
  return { downloaded, total: verses.length };
}

/** Downloads every verse recitation of a chapter for offline listening. */
export async function downloadChapterAudio(chapter: number): Promise<void> {
  const id = `audio-${chapter}`;
  const verses = getVerses(chapter);
  const dir = sub('audio');
  setProgress(id, 0);
  useDownloads.setState({ errors: { ...useDownloads.getState().errors, [id]: '' } });
  try {
    for (let i = 0; i < verses.length; i += 1) {
      const url = recitationUrl(verses[i].id);
      if (!localFileFor(url)) await downloadTo(url, dir);
      setProgress(id, (i + 1) / verses.length);
    }
  } catch (e) {
    useDownloads.setState({ errors: { ...useDownloads.getState().errors, [id]: e instanceof Error ? e.message : 'failed' } });
    throw e;
  } finally {
    setProgress(id, null);
    bump();
  }
}

export function deleteChapterAudio(chapter: number): void {
  for (const v of getVerses(chapter)) {
    const f = new File(sub('audio'), fileNameFromUrl(recitationUrl(v.id)));
    if (f.exists) f.delete();
  }
  bump();
}

export async function downloadSingle(url: string): Promise<void> {
  const id = fileNameFromUrl(url);
  setProgress(id, 0);
  try {
    await downloadTo(url, sub('audio'), (p) => setProgress(id, p));
  } finally {
    setProgress(id, null);
    bump();
  }
}

export function isPackDownloaded(pack: PackInfo): boolean {
  return new File(sub('packs'), pack.file).exists;
}

export async function downloadPack(pack: PackInfo): Promise<void> {
  setProgress(pack.id, 0);
  useDownloads.setState({ errors: { ...useDownloads.getState().errors, [pack.id]: '' } });
  try {
    const file = await downloadTo(packUrl(pack.file), sub('packs'), (p) => setProgress(pack.id, p));
    // packs.json carries the SHA-256 of the uncompressed JSON; reject anything else.
    const raw = new Uint8Array(ungzip(await file.bytes()));
    const hash = Array.from(new Uint8Array(await digest(CryptoDigestAlgorithm.SHA256, raw)))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    if (hash !== pack.sha256) {
      file.delete();
      throw new Error('checksum mismatch');
    }
    packCache.delete(pack.id);
  } catch (e) {
    useDownloads.setState({ errors: { ...useDownloads.getState().errors, [pack.id]: e instanceof Error ? e.message : 'failed' } });
    throw e;
  } finally {
    setProgress(pack.id, null);
    bump();
  }
}

export function deletePack(pack: PackInfo): void {
  const f = new File(sub('packs'), pack.file);
  if (f.exists) f.delete();
  packCache.delete(pack.id);
  bump();
}

type PackData = { id: string; author: string; era: string; language: string; verses: Record<string, string> };
const packCache = new Map<string, PackData>();

/** Reads a downloaded commentary pack (gzip JSON) into memory. */
export async function loadPack(pack: PackInfo): Promise<PackData | null> {
  const hit = packCache.get(pack.id);
  if (hit) return hit;
  const f = new File(sub('packs'), pack.file);
  if (!f.exists) return null;
  const bytes = await f.bytes();
  const json = ungzip(bytes, { to: 'string' });
  const data = JSON.parse(json) as PackData;
  packCache.set(pack.id, data);
  return data;
}

function dirSize(d: Directory): number {
  let total = 0;
  for (const entry of d.list()) {
    if (entry instanceof File) total += entry.size ?? 0;
    else if (entry instanceof Directory) total += dirSize(entry);
  }
  return total;
}

export function storageUsage(): { audio: number; packs: number } {
  try {
    return { audio: dirSize(sub('audio')), packs: dirSize(sub('packs')) };
  } catch {
    return { audio: 0, packs: 0 };
  }
}

export function clearAudio(): void {
  const d = sub('audio');
  d.delete();
  bump();
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
