import type { Session, User } from '@supabase/supabase-js';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { supabase } from '../../services/supabase';
import { syncLibrary } from '../../services/sync';
import { useLibrary } from '../../store/library';
import { usePrefs } from '../../store/prefs';

export type Profile = { full_name: string; avatar_url: string | null };
export type SyncState = 'idle' | 'syncing' | 'error';

type SessionContext = {
  ready: boolean;
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  syncState: SyncState;
  refreshProfile: () => Promise<void>;
  syncNow: () => Promise<void>;
};

const Ctx = createContext<SessionContext>({
  ready: false,
  session: null,
  user: null,
  profile: null,
  syncState: 'idle',
  refreshProfile: async () => undefined,
  syncNow: async () => undefined,
});

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [syncState, setSyncState] = useState<SyncState>('idle');
  const userId = session?.user.id ?? null;
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshProfile = useCallback(async () => {
    if (!userId) {
      setProfile(null);
      return;
    }
    const { data } = await supabase.from('profiles').select('full_name, avatar_url').eq('id', userId).maybeSingle();
    if (data) setProfile(data as Profile);
  }, [userId]);

  const syncNow = useCallback(async () => {
    if (!userId) return;
    setSyncState('syncing');
    try {
      await syncLibrary(userId);
      setSyncState('idle');
    } catch {
      setSyncState('error');
    }
  }, [userId]);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (next) usePrefs.getState().set({ welcomeDone: true });
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Profile + first sync whenever someone signs in.
  useEffect(() => {
    if (!userId) {
      setProfile(null);
      return;
    }
    void refreshProfile();
    void syncNow();
  }, [userId, refreshProfile, syncNow]);

  // Push library changes a few seconds after they happen.
  useEffect(() => {
    if (!userId) return;
    const unsub = useLibrary.subscribe((s, prev) => {
      if (s.bookmarks === prev.bookmarks && s.collections === prev.collections && s.notes === prev.notes && s.read === prev.read) return;
      if (debounce.current) clearTimeout(debounce.current);
      debounce.current = setTimeout(() => void syncNow(), 4000);
    });
    return () => {
      unsub();
      if (debounce.current) clearTimeout(debounce.current);
    };
  }, [userId, syncNow]);

  // Pull changes from other devices when the app comes back to the foreground.
  useEffect(() => {
    if (!userId) return;
    const sub = AppState.addEventListener('change', (state) => {
      const last = useLibrary.getState().lastSyncAt ?? 0;
      if (state === 'active' && Date.now() - last > 120_000) void syncNow();
    });
    return () => sub.remove();
  }, [userId, syncNow]);

  const value = useMemo<SessionContext>(
    () => ({ ready, session, user: session?.user ?? null, profile, syncState, refreshProfile, syncNow }),
    [ready, session, profile, syncState, refreshProfile, syncNow],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionContext {
  return useContext(Ctx);
}

export function displayName(profile: Profile | null, user: User | null): string {
  const name = profile?.full_name?.trim() || (user?.user_metadata?.full_name as string | undefined)?.trim();
  if (name) return name.split(' ')[0];
  return '';
}
