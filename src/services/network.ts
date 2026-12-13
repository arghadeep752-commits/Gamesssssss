import NetInfo from '@react-native-community/netinfo';
import { useEffect, useState } from 'react';

/** null while unknown, then true/false. */
export function useOnline(): boolean | null {
  const [online, setOnline] = useState<boolean | null>(null);
  useEffect(
    () =>
      NetInfo.addEventListener((s) => {
        setOnline(s.isConnected !== false && s.isInternetReachable !== false);
      }),
    [],
  );
  return online;
}

/** Retries a failing network call with exponential backoff (300ms, 900ms, 2.7s). */
export async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 300 * 3 ** i));
    }
  }
  throw last;
}
