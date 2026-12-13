import { SYNCED_PREF_KEYS, usePrefs, type Prefs } from '../store/prefs';
import { useLibrary, type Bookmark, type Collection, type Note } from '../store/library';
import { supabase } from './supabase';

type BookmarkRow = { verse_id: string; created_at: string; updated_at: string; deleted: boolean };
type CollectionRow = { id: string; name: string; verse_ids: string[]; created_at: string; updated_at: string; deleted: boolean };
type NoteRow = { verse_id: string; body: string; updated_at: string; deleted: boolean };
type ProgressRow = { last_verse_id: string | null; read_verses: Record<string, number[]>; updated_at: string };
type PrefsRow = { prefs: Partial<Prefs>; updated_at: string };

const ms = (iso: string) => new Date(iso).getTime();
const iso = (t: number) => new Date(t).toISOString();

let running: Promise<void> | null = null;

/**
 * Two-way sync of the personal library with Supabase. Each bookmark, collection and note
 * carries its own updated time; the newer side wins, and deletions travel as tombstones.
 * Reading progress merges by union, so no read verse is ever lost.
 */
export function syncLibrary(userId: string): Promise<void> {
  if (running) return running;
  running = doSync(userId).finally(() => {
    running = null;
  });
  return running;
}

async function doSync(userId: string): Promise<void> {
  const [b, c, n, p, pr] = await Promise.all([
    supabase.from('bookmarks').select('verse_id, created_at, updated_at, deleted').eq('user_id', userId),
    supabase.from('collections').select('id, name, verse_ids, created_at, updated_at, deleted').eq('user_id', userId),
    supabase.from('user_notes').select('verse_id, body, updated_at, deleted').eq('user_id', userId),
    supabase.from('reading_progress').select('last_verse_id, read_verses, updated_at').eq('user_id', userId).maybeSingle(),
    supabase.from('user_preferences').select('prefs, updated_at').eq('user_id', userId).maybeSingle(),
  ]);
  const firstError = b.error ?? c.error ?? n.error ?? p.error ?? pr.error;
  if (firstError) throw firstError;

  const lib = useLibrary.getState();

  // Bookmarks
  const bookmarks: Record<string, Bookmark> = { ...lib.bookmarks };
  const pushBookmarks: BookmarkRow[] = [];
  const remoteB = new Map((b.data as BookmarkRow[]).map((r) => [r.verse_id, r]));
  for (const [id, r] of remoteB) {
    const local = bookmarks[id];
    if (!local || ms(r.updated_at) > local.updatedAt) {
      bookmarks[id] = { createdAt: ms(r.created_at), updatedAt: ms(r.updated_at), deleted: r.deleted };
    }
  }
  for (const [id, local] of Object.entries(lib.bookmarks)) {
    const r = remoteB.get(id);
    if (!r || local.updatedAt > ms(r.updated_at)) {
      pushBookmarks.push({ verse_id: id, created_at: iso(local.createdAt), updated_at: iso(local.updatedAt), deleted: !!local.deleted });
    }
  }

  // Collections
  const collections: Record<string, Collection> = { ...lib.collections };
  const pushCollections: CollectionRow[] = [];
  const remoteC = new Map((c.data as CollectionRow[]).map((r) => [r.id, r]));
  for (const [id, r] of remoteC) {
    const local = collections[id];
    if (!local || ms(r.updated_at) > local.updatedAt) {
      collections[id] = { id, name: r.name, verseIds: r.verse_ids, createdAt: ms(r.created_at), updatedAt: ms(r.updated_at), deleted: r.deleted };
    }
  }
  for (const [id, local] of Object.entries(lib.collections)) {
    const r = remoteC.get(id);
    if (!r || local.updatedAt > ms(r.updated_at)) {
      pushCollections.push({ id, name: local.name, verse_ids: local.verseIds, created_at: iso(local.createdAt), updated_at: iso(local.updatedAt), deleted: !!local.deleted });
    }
  }

  // Notes
  const notes: Record<string, Note> = { ...lib.notes };
  const pushNotes: NoteRow[] = [];
  const remoteN = new Map((n.data as NoteRow[]).map((r) => [r.verse_id, r]));
  for (const [id, r] of remoteN) {
    const local = notes[id];
    if (!local || ms(r.updated_at) > local.updatedAt) notes[id] = { body: r.body, updatedAt: ms(r.updated_at), deleted: r.deleted };
  }
  for (const [id, local] of Object.entries(lib.notes)) {
    const r = remoteN.get(id);
    if (!r || local.updatedAt > ms(r.updated_at)) pushNotes.push({ verse_id: id, body: local.body, updated_at: iso(local.updatedAt), deleted: !!local.deleted });
  }

  // Progress: union of read verses, newest "last read".
  const remoteP = p.data as ProgressRow | null;
  const read: Record<string, number[]> = { ...lib.read };
  if (remoteP?.read_verses) {
    for (const [ch, list] of Object.entries(remoteP.read_verses)) {
      read[ch] = Array.from(new Set([...(read[ch] ?? []), ...list])).sort((x, y) => x - y);
    }
  }
  let lastRead = lib.lastRead;
  if (remoteP?.last_verse_id && (!lastRead || ms(remoteP.updated_at) > lastRead.at)) {
    lastRead = { id: remoteP.last_verse_id, at: ms(remoteP.updated_at) };
  }

  // Preferences: newer side wins as a whole.
  const remotePrefs = pr.data as PrefsRow | null;
  const prefsState = usePrefs.getState();
  const localPrefsAt = lib.progressUpdatedAt; // updated on every reading action; good proxy for activity
  let pushPrefs = true;
  if (remotePrefs && ms(remotePrefs.updated_at) > (lib.lastSyncAt ?? 0) && ms(remotePrefs.updated_at) > localPrefsAt) {
    const patch: Partial<Prefs> = {};
    for (const k of SYNCED_PREF_KEYS) {
      if (remotePrefs.prefs[k] !== undefined) (patch as Record<string, unknown>)[k] = remotePrefs.prefs[k];
    }
    prefsState.set(patch);
    pushPrefs = false;
  }

  useLibrary.getState().replaceAll({ bookmarks, collections, notes, read, lastRead });

  const writes: PromiseLike<{ error: unknown }>[] = [];
  if (pushBookmarks.length) writes.push(supabase.from('bookmarks').upsert(pushBookmarks.map((r) => ({ ...r, user_id: userId }))));
  if (pushCollections.length) writes.push(supabase.from('collections').upsert(pushCollections.map((r) => ({ ...r, user_id: userId }))));
  if (pushNotes.length) writes.push(supabase.from('user_notes').upsert(pushNotes.map((r) => ({ ...r, user_id: userId }))));
  writes.push(
    supabase.from('reading_progress').upsert({ user_id: userId, last_verse_id: lastRead?.id ?? null, read_verses: read }),
  );
  if (pushPrefs) {
    const current = usePrefs.getState();
    const prefs: Record<string, unknown> = {};
    for (const k of SYNCED_PREF_KEYS) prefs[k] = current[k];
    writes.push(supabase.from('user_preferences').upsert({ user_id: userId, prefs }));
  }
  const results = await Promise.all(writes);
  const failed = results.find((r) => r.error);
  if (failed) throw failed.error;
  useLibrary.getState().setSynced(Date.now());
}
