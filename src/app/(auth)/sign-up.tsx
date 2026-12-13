import { router } from 'expo-router';
import React, { useRef, useState } from 'react';
import { StyleSheet, View, type TextInput } from 'react-native';
import { Button, Field, Tap, Txt } from '../../components';
import { AuthScaffold } from '../../features/auth/AuthScaffold';
import { useT } from '../../i18n';
import { AuthFailure, passwordProblem, signUpWithEmail, validateEmail } from '../../services/auth';
import { usePrefs } from '../../store/prefs';
import { space, useTheme } from '../../theme';

type Errors = { name?: string; email?: string; password?: string; confirm?: string; form?: string };

export default function SignUp() {
  const { c } = useTheme();
  const t = useT();
  const set = usePrefs((s) => s.set);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<TextInput>(null);
  const pwRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);

  const submit = async () => {
    const next: Errors = {};
    if (!name.trim()) next.name = t('auth.err.nameRequired');
    if (!validateEmail(email)) next.email = t('auth.err.email');
    const p = passwordProblem(password);
    if (p) next.password = t(p === 'short' ? 'auth.err.passwordShort' : 'auth.err.passwordWeak');
    if (!p && confirm !== password) next.confirm = t('auth.err.passwordMatch');
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const { needsConfirmation } = await signUpWithEmail(name, email, password);
      if (needsConfirmation) {
        router.replace({ pathname: '/check-email', params: { email: email.trim().toLowerCase(), kind: 'signup' } });
      } else {
        set({ welcomeDone: true });
        router.replace('/(tabs)');
      }
    } catch (e) {
      const code = e instanceof AuthFailure ? e.code : 'generic';
      const key = code === 'exists' ? 'auth.err.exists' : code === 'rateLimit' ? 'auth.err.rateLimit' : code === 'network' ? 'common.networkError' : 'auth.err.generic';
      setErrors({ form: t(key) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthScaffold title={t('auth.signUpTitle')}>
      <Field
        label={t('auth.fullName')}
        icon="user"
        value={name}
        onChangeText={setName}
        autoComplete="name"
        textContentType="name"
        autoCapitalize="words"
        maxLength={80}
        returnKeyType="next"
        onSubmitEditing={() => emailRef.current?.focus()}
        error={errors.name}
      />
      <Field
        ref={emailRef}
        label={t('auth.emailLabel')}
        icon="mail"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="next"
        onSubmitEditing={() => pwRef.current?.focus()}
        error={errors.email}
      />
      <Field
        ref={pwRef}
        label={t('auth.password')}
        icon="lock"
        value={password}
        onChangeText={setPassword}
        secure
        showLabel={t('auth.showPassword')}
        hideLabel={t('auth.hidePassword')}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
        onSubmitEditing={() => confirmRef.current?.focus()}
        error={errors.password}
      />
      <Field
        ref={confirmRef}
        label={t('auth.confirmPassword')}
        icon="lock"
        value={confirm}
        onChangeText={setConfirm}
        secure
        showLabel={t('auth.showPassword')}
        hideLabel={t('auth.hidePassword')}
        autoComplete="new-password"
        returnKeyType="go"
        onSubmitEditing={submit}
        error={errors.confirm}
      />
      {errors.form ? (
        <View style={[styles.formError, { backgroundColor: c.saffronSoft }]} accessibilityLiveRegion="polite">
          <Txt v="body" tone="danger">
            {errors.form}
          </Txt>
        </View>
      ) : null}
      <Button title={t('auth.signUp')} onPress={submit} loading={busy} />
      <Txt v="caption" tone="muted" center>
        {t('auth.privacyNote')}
      </Txt>
      <View style={styles.switch}>
        <Txt v="body" tone="muted">
          {t('auth.haveAccount')}
        </Txt>
        <Tap onPress={() => router.replace('/sign-in')} label={t('common.signIn')}>
          <Txt v="bodyStrong" tone="gold">
            {t('common.signIn')}
          </Txt>
        </Tap>
      </View>
    </AuthScaffold>
  );
}

const styles = StyleSheet.create({
  formError: { padding: space.md, borderRadius: 12 },
  switch: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
});
