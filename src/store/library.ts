import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { appStorage } from './storage';

export type Collection = {
  id: string;
  name: string;
  verseIds: string[];
  createdAt: number;
  updatedAt: number;
  deleted?: boolean;
};
export type Note = { body: string; updatedAt: number; deleted?: boolean };
export type Bookmark = { createdAt: number; updatedAt: number; deleted?: boolean };
export type HistoryItem = { id: string; at: number };

type LibraryState = {
  bookmarks: Record<string, Bookmark>;
  collections: Record<string, Collection>;
  notes: Record<string, Note>;
  history: HistoryItem[];
  lastRead: HistoryItem | null;
  read: Record<string, number[]>;
  progressUpdatedAt: number;
  lastSyncAt: number | null;
};

type LibraryActions = {
  toggleBookmark: (id: string) => boolean;
  createCollection: (name: string, firstVerse?: string) => string;
  renameCollection: (id: string, name: string) => void;
  deleteCollection: (id: string) => void;
  toggleInCollection: (collectionId: string, verseId: string) => void;
  setNote: (verseId: string, body: string) => void;
  markRead: (chapter: number, verse: number) => void;
  clearHistory: () => void;
  setSynced: (at: number) => void;
  replaceAll: (state: Partial<LibraryState>) => void;
  wipe: () => void;
};

const empty: LibraryState = {
  bookmarks: {},
  collections: {},
  notes: {},
  history: [],
  lastRead: null,
  read: {},
  progressUpdatedAt: 0,
  lastSyncAt: null,
};

function uuid(): string {
  // RFC 4122 v4 from Math.random is enough for local ids that are also used as row keys.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export const useLibrary = create<LibraryState & LibraryActions>()(
  persist(
    (set, get) => ({
      ...empty,
      toggleBookmark: (id) => {
        const now = Date.now();
        const current = get().bookmarks[id];
        const nowSaved = !current || !!current.deleted;
        set({
          bookmarks: {
            ...get().bookmarks,
            [id]: { createdAt: current && !current.deleted ? current.createdAt : now, updatedAt: now, deleted: !nowSaved },
          },
        });
        return nowSaved;
      },
      createCollection: (name, firstVerse) => {
        const id = uuid();
        const now = Date.now();
        set({
          collections: {
            ...get().collections,
            [id]: { id, name: name.trim().slice(0, 60) || 'Untitled', verseIds: firstVerse ? [firstVerse] : [], createdAt: now, updatedAt: now },
          },
        });
        return id;
      },
      renameCollection: (id, name) => {
        const c = get().collections[id];
        if (!c) return;
        set({ collections: { ...get().collections, [id]: { ...c, name: name.trim().slice(0, 60) || c.name, updatedAt: Date.now() } } });
      },
      deleteCollection: (id) => {
        const c = get().collections[id];
        if (!c) return;
        set({ collections: { ...get().collections, [id]: { ...c, deleted: true, verseIds: [], updatedAt: Date.now() } } });
      },
      toggleInCollection: (collectionId, verseId) => {
        const c = get().collections[collectionId];
        if (!c) return;
        const has = c.verseIds.includes(verseId);
        const verseIds = has ? c.verseIds.filter((v) => v !== verseId) : [...c.verseIds, verseId];
        set({ collections: { ...get().collections, [collectionId]: { ...c, verseIds, updatedAt: Date.now() } } });
      },
      setNote: (verseId, body) => {
        const trimmed = body.slice(0, 5000);
        set({
          notes: { ...get().notes, [verseId]: { body: trimmed, updatedAt: Date.now(), deleted: trimmed.trim().length === 0 } },
        });
      },
      markRead: (chapter, verse) => {
        const id = `${chapter}.${verse}`;
        const now = Date.now();
        const key = String(chapter);
        const list = get().read[key] ?? [];
        const read = list.includes(verse) ? get().read : { ...get().read, [key]: [...list, verse].sort((a, b) => a - b) };
        const history = [{ id, at: now }, ...get().history.filter((h) => h.id !== id)].slice(0, 300);
        set({ read, history, lastRead: { id, at: now }, progressUpdatedAt: now });
      },
      clearHistory: () => set({ history: [] }),
      setSynced: (at) => set({ lastSyncAt: at }),
      replaceAll: (state) => set(state),
      wipe: () => set({ ...empty }),
    }),
    {
      name: 'gitazen.library',
      version: 1,
      storage: appStorage,
      partialize: (s) => ({
        bookmarks: s.bookmarks,
        collections: s.collections,
        notes: s.notes,
        history: s.history,
        lastRead: s.lastRead,
        read: s.read,
        progressUpdatedAt: s.progressUpdatedAt,
        lastSyncAt: s.lastSyncAt,
      }),
    },
  ),
);

export function isBookmarked(bookmarks: Record<string, Bookmark>, id: string): boolean {
  const b = bookmarks[id];
  return !!b && !b.deleted;
}

export function liveCollections(collections: Record<string, Collection>): Collection[] {
  return Object.values(collections)
    .filter((c) => !c.deleted)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}
