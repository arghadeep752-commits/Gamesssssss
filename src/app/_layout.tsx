import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { Stack, router } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import React, { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ToastHost } from '../components';
import { SessionProvider, useSession } from '../features/auth/SessionProvider';
import { scheduleDaily } from '../services/notifications';
import { useHydrated } from '../store/hydration';
import { usePrefs } from '../store/prefs';
import { ThemeProvider, useTheme } from '../theme';

void SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ fade: true, duration: 350 });

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 2, retryDelay: (n) => Math.min(800 * 2 ** n, 6000), staleTime: 60_000, refetchOnWindowFocus: false },
  },
});

function Shell() {
  const { c, isDark, reduceMotion } = useTheme();
  const { ready } = useSession();
  const hydrated = useHydrated();

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(c.bg);
  }, [c.bg]);

  useEffect(() => {
    if (hydrated && ready) void SplashScreen.hideAsync();
  }, [hydrated, ready]);

  // Keep the daily reminder's verse current, and open the verse when a reminder is tapped.
  useEffect(() => {
    if (!hydrated) return;
    const { reminders } = usePrefs.getState();
    if (reminders.enabled) void scheduleDaily(reminders.hour, reminders.minute).catch(() => undefined);
    const open = (data: unknown) => {
      const url = (data as { url?: string } | undefined)?.url;
      const m = url ? /verse\/(\d{1,2}\.\d{1,2})/.exec(url) : null;
      if (m) router.push(`/verse/${m[1]}`);
    };
    const last = Notifications.getLastNotificationResponse();
    if (last) open(last.notification.request.content.data);
    const sub = Notifications.addNotificationResponseReceivedListener((r) => open(r.notification.request.content.data));
    return () => sub.remove();
  }, [hydrated]);

  if (!hydrated) return null;
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: c.bg },
          animation: reduceMotion ? 'fade' : 'slide_from_right',
          animationDuration: 260,
        }}
      >
        <Stack.Screen name="index" options={{ animation: 'fade' }} />
        <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
        <Stack.Screen name="(auth)" options={{ animation: 'fade' }} />
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
        <Stack.Screen name="player" options={{ presentation: 'modal', animation: reduceMotion ? 'fade' : 'slide_from_bottom' }} />
        <Stack.Screen name="lesson/[id]" options={{ animation: 'fade' }} />
      </Stack>
      <ToastHost />
    </>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <SessionProvider>
              <Shell />
            </SessionProvider>
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
