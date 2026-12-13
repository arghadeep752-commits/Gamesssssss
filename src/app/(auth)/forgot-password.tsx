import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Button, Field } from '../../components';
import { AuthScaffold } from '../../features/auth/AuthScaffold';
import { useT } from '../../i18n';
import { AuthFailure, sendPasswordReset, validateEmail } from '../../services/auth';

export default function ForgotPassword() {
  const t = useT();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!validateEmail(email)) {
      setError(t('auth.err.email'));
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await sendPasswordReset(email);
      router.replace({ pathname: '/check-email', params: { email: email.trim().toLowerCase(), kind: 'reset' } });
    } catch (e) {
      const code = e instanceof AuthFailure ? e.code : 'generic';
      setError(t(code === 'rateLimit' ? 'auth.err.rateLimit' : code === 'network' ? 'common.networkError' : 'auth.err.generic'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthScaffold title={t('auth.resetTitle')} body={t('auth.resetBody')}>
      <Field
        label={t('auth.emailLabel')}
        icon="mail"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        returnKeyType="send"
        onSubmitEditing={submit}
        error={error}
      />
      <Button title={t('auth.sendLink')} onPress={submit} loading={busy} />
    </AuthScaffold>
  );
}
