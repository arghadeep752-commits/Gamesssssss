import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { appStorage } from './storage';

export type TrackKind = 'recitation' | 'narration' | 'speech';

/** A playable item. `speech` tracks are read aloud by the device voice. */
export type Track = {
  id: string;
  kind: TrackKind;
  title: string;
  subtitle: string;
  url?: string;
  speech?: { text: string; language: string };
  verseId?: string;
  chapter?: number;
};

type ListeningState = {
  recent: Track[];
  positions: Record<string, number>;
  lastQueue: { tracks: Track[]; index: number; title: string } | null;
  /** Lesson id → last scene watched, and whether it was finished. */
  lessons: Record<string, { scene: number; done: boolean }>;
};

type ListeningActions = {
  remember: (track: Track) => void;
  savePosition: (trackId: string, seconds: number) => void;
  saveQueue: (q: ListeningState['lastQueue']) => void;
  saveLesson: (id: string, scene: number, done: boolean) => void;
  clear: () => void;
};

export const useListening = create<ListeningState & ListeningActions>()(
  persist(
    (set, get) => ({
      recent: [],
      positions: {},
      lastQueue: null,
      lessons: {},
      remember: (track) => set({ recent: [track, ...get().recent.filter((t) => t.id !== track.id)].slice(0, 20) }),
      savePosition: (trackId, seconds) => {
        const positions = { ...get().positions, [trackId]: Math.max(0, Math.floor(seconds)) };
        const keys = Object.keys(positions);
        if (keys.length > 200) delete positions[keys[0]];
        set({ positions });
      },
      saveQueue: (lastQueue) => set({ lastQueue }),
      saveLesson: (id, scene, done) => {
        const prev = get().lessons[id];
        set({ lessons: { ...get().lessons, [id]: { scene, done: done || !!prev?.done } } });
      },
      clear: () => set({ recent: [], positions: {}, lastQueue: null }),
    }),
    { name: 'gitazen.listening', version: 1, storage: appStorage, partialize: ({ recent, positions, lastQueue, lessons }) => ({ recent, positions, lastQueue, lessons }) },
  ),
);
