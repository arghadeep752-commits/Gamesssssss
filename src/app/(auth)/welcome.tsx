import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Emblem, GoogleMark, Mandala, Skeleton, Tap, Txt, toast } from '../../components';
import { useT } from '../../i18n';
import { AuthFailure, getAuthSettings, signInWithGoogle } from '../../services/auth';
import { usePrefs } from '../../store/prefs';
import { space, useTheme } from '../../theme';

export default function Welcome() {
  const { c } = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const set = usePrefs((s) => s.set);
  const [busy, setBusy] = useState(false);
  const settings = useQuery({ queryKey: ['auth-settings'], queryFn: getAuthSettings, staleTime: 10 * 60_000 });

  const google = async () => {
    setBusy(true);
    try {
      await signInWithGoogle();
      set({ welcomeDone: true });
      router.replace('/(tabs)');
    } catch (e) {
      const code = e instanceof AuthFailure ? e.code : 'generic';
      if (code !== 'googleCancelled') toast(t(code === 'network' ? 'common.networkError' : 'auth.err.generic'), 'alert');
    } finally {
      setBusy(false);
    }
  };

  const guest = () => {
    set({ welcomeDone: true });
    router.replace('/(tabs)');
  };

  return (
    <View style={[styles.fill, { backgroundColor: c.bg, paddingTop: insets.top, paddingBottom: insets.bottom + space.lg }]}>
      <View style={styles.hero}>
        <View style={styles.mandala}>
          <Mandala size={380} opacity={0.14} />
        </View>
        <Emblem size={118} />
        <Txt v="display" center style={{ marginTop: space.lg }}>
          {t('auth.welcomeTitle')}
        </Txt>
        <Txt v="body" tone="soft" center style={styles.lead}>
          {t('auth.welcomeBody')}
        </Txt>
      </View>
      <Animated.View entering={FadeInDown.duration(500)} style={styles.actions}>
        {settings.isLoading ? <Skeleton height={52} round={26} /> : null}
        {settings.data?.google ? (
          <Button title={t('auth.google')} kind="secondary" leading={<GoogleMark size={20} />} onPress={google} loading={busy} />
        ) : null}
        <Button title={t('auth.email')} icon="mail" onPress={() => router.push('/sign-in')} />
        <Tap onPress={guest} label={t('auth.guest')} style={styles.guest}>
          <Txt v="bodyStrong" tone="gold">
            {t('auth.guest')}
          </Txt>
          <Txt v="caption" tone="muted" center>
            {t('auth.guestNote')}
          </Txt>
        </Tap>
        <View style={styles.legal}>
          <Tap onPress={() => router.push({ pathname: '/settings/legal', params: { doc: 'terms' } })} label={t('set.terms')}>
            <Txt v="caption" tone="muted" style={styles.link}>
              {t('set.terms')}
            </Txt>
          </Tap>
          <Txt v="caption" tone="muted">
            ·
          </Txt>
          <Tap onPress={() => router.push({ pathname: '/settings/legal', params: { doc: 'privacy' } })} label={t('set.privacy')}>
            <Txt v="caption" tone="muted" style={styles.link}>
              {t('set.privacy')}
            </Txt>
          </Tap>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hero: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl },
  mandala: { position: 'absolute' },
  lead: { marginTop: space.md, maxWidth: 320, fontSize: 16, lineHeight: 24 },
  actions: { paddingHorizontal: space.xl, gap: space.md },
  guest: { alignItems: 'center', paddingVertical: space.md, gap: 2 },
  legal: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  link: { textDecorationLine: 'underline', paddingVertical: 6 },
});
