import { useEffect, useState } from 'react';
import { usePrefs } from './prefs';
import { useLibrary } from './library';
import { useListening } from './listening';

const stores = [usePrefs, useLibrary, useListening];

/** True once every persisted store has loaded from disk. */
export function useHydrated(): boolean {
  const [ready, setReady] = useState(() => stores.every((s) => s.persist.hasHydrated()));
  useEffect(() => {
    if (ready) return;
    const check = () => {
      if (stores.every((s) => s.persist.hasHydrated())) setReady(true);
    };
    const unsubs = stores.map((s) => s.persist.onFinishHydration(check));
    check();
    return () => unsubs.forEach((u) => u());
  }, [ready]);
  return ready;
}
