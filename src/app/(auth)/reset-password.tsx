import { router } from 'expo-router';
import React, { useState } from 'react';
import { Button, Field, toast } from '../../components';
import { AuthScaffold } from '../../features/auth/AuthScaffold';
import { useT } from '../../i18n';
import { passwordProblem, updatePassword } from '../../services/auth';

export default function ResetPassword() {
  const t = useT();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const p = passwordProblem(password);
    if (p) return setError(t(p === 'short' ? 'auth.err.passwordShort' : 'auth.err.passwordWeak'));
    if (password !== confirm) return setError(t('auth.err.passwordMatch'));
    setError(null);
    setBusy(true);
    try {
      await updatePassword(password);
      toast(t('auth.passwordUpdated'));
      router.replace('/(tabs)');
    } catch {
      setError(t('auth.err.generic'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthScaffold title={t('auth.setPassword')}>
      <Field label={t('auth.newPassword')} icon="lock" value={password} onChangeText={setPassword} secure autoComplete="new-password" />
      <Field label={t('auth.confirmPassword')} icon="lock" value={confirm} onChangeText={setConfirm} secure autoComplete="new-password" error={error} onSubmitEditing={submit} />
      <Button title={t('auth.setPassword')} onPress={submit} loading={busy} />
    </AuthScaffold>
  );
}
