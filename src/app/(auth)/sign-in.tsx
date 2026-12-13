import { router } from 'expo-router';
import React, { useRef, useState } from 'react';
import { StyleSheet, View, type TextInput } from 'react-native';
import { Button, Field, Tap, Txt, toast } from '../../components';
import { AuthScaffold } from '../../features/auth/AuthScaffold';
import { useT } from '../../i18n';
import { AuthFailure, resendConfirmation, signInWithEmail, validateEmail } from '../../services/auth';
import { usePrefs } from '../../store/prefs';
import { space, useTheme } from '../../theme';

export default function SignIn() {
  const { c } = useTheme();
  const t = useT();
  const set = usePrefs((s) => s.set);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const pw = useRef<TextInput>(null);

  const submit = async () => {
    const next: typeof errors = {};
    if (!validateEmail(email)) next.email = t('auth.err.email');
    if (!password) next.password = t('auth.err.passwordShort');
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    setUnconfirmed(false);
    try {
      await signInWithEmail(email, password);
      set({ welcomeDone: true });
      router.replace('/(tabs)');
    } catch (e) {
      const code = e instanceof AuthFailure ? e.code : 'generic';
      if (code === 'unconfirmed') setUnconfirmed(true);
      const key = code === 'invalid' ? 'auth.err.invalid' : code === 'unconfirmed' ? 'auth.err.unconfirmed' : code === 'rateLimit' ? 'auth.err.rateLimit' : code === 'network' ? 'common.networkError' : 'auth.err.generic';
      setErrors({ form: t(key) });
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    try {
      await resendConfirmation(email);
      toast(t('auth.resent'), 'mail');
    } catch {
      toast(t('auth.err.generic'), 'alert');
    }
  };

  return (
    <AuthScaffold title={t('auth.signInTitle')}>
      <Field
        label={t('auth.emailLabel')}
        icon="mail"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="next"
        onSubmitEditing={() => pw.current?.focus()}
        error={errors.email}
      />
      <Field
        ref={pw}
        label={t('auth.password')}
        icon="lock"
        value={password}
        onChangeText={setPassword}
        secure
        showLabel={t('auth.showPassword')}
        hideLabel={t('auth.hidePassword')}
        autoComplete="password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
        error={errors.password}
      />
      <Tap onPress={() => router.push({ pathname: '/forgot-password', params: { email } })} label={t('auth.forgot')} style={styles.forgot}>
        <Txt v="bodyStrong" tone="gold">
          {t('auth.forgot')}
        </Txt>
      </Tap>
      {errors.form ? (
        <View style={[styles.formError, { backgroundColor: c.saffronSoft }]} accessibilityLiveRegion="polite">
          <Txt v="body" tone="danger">
            {errors.form}
          </Txt>
          {unconfirmed ? <Button title={t('auth.resend')} kind="quiet" compact onPress={resend} /> : null}
        </View>
      ) : null}
      <Button title={t('common.signIn')} onPress={submit} loading={busy} />
      <View style={styles.switch}>
        <Txt v="body" tone="muted">
          {t('auth.noAccount')}
        </Txt>
        <Tap onPress={() => router.replace('/sign-up')} label={t('auth.createAccount')}>
          <Txt v="bodyStrong" tone="gold">
            {t('auth.createAccount')}
          </Txt>
        </Tap>
      </View>
    </AuthScaffold>
  );
}

const styles = StyleSheet.create({
  forgot: { alignSelf: 'flex-end', paddingVertical: 4 },
  formError: { padding: space.md, borderRadius: 12, gap: 6 },
  switch: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: space.md },
});
