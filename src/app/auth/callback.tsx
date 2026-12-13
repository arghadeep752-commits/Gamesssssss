import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Button, Txt } from '../../components';
import { useT } from '../../i18n';
import { completeAuthFromUrl } from '../../services/auth';
import { supabase } from '../../services/supabase';
import { usePrefs } from '../../store/prefs';
import { space, useTheme } from '../../theme';

/** Landing route for gitazen://auth/callback (email confirmation, password reset, Google). */
export default function AuthCallback() {
  const { c } = useTheme();
  const t = useT();
  const url = Linking.useURL();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    (async () => {
      try {
        const kind = await completeAuthFromUrl(url);
        if (cancelled) return;
        usePrefs.getState().set({ welcomeDone: true, onboardingDone: true });
        router.replace(kind === 'recovery' ? '/reset-password' : '/(tabs)');
      } catch {
        // The in-app browser may already have completed this sign-in.
        const { data } = await supabase.auth.getSession();
        if (cancelled) return;
        if (data.session) router.replace('/(tabs)');
        else setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [url]);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.lg }}>
      {failed ? (
        <>
          <Txt v="title3" center>
            {t('auth.err.generic')}
          </Txt>
          <Button title={t('common.signIn')} onPress={() => router.replace('/sign-in')} />
        </>
      ) : (
        <ActivityIndicator color={c.gold} />
      )}
    </View>
  );
}
