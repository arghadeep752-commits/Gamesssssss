import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Button, toast } from '../../components';
import { AuthScaffold } from '../../features/auth/AuthScaffold';
import { useT } from '../../i18n';
import { resendConfirmation, sendPasswordReset } from '../../services/auth';

export default function CheckEmail() {
  const t = useT();
  const { email = '', kind = 'signup' } = useLocalSearchParams<{ email?: string; kind?: string }>();
  const [busy, setBusy] = useState(false);

  const resend = async () => {
    setBusy(true);
    try {
      if (kind === 'reset') await sendPasswordReset(email);
      else await resendConfirmation(email);
      toast(t('auth.resent'), 'mail');
    } catch {
      toast(t('auth.err.rateLimit'), 'alert');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthScaffold title={t('auth.checkTitle')} body={kind === 'reset' ? t('auth.resetSent', { email }) : t('auth.checkBody', { email })}>
      <Button title={t('common.signIn')} onPress={() => router.replace('/sign-in')} />
      <Button title={t('auth.resend')} kind="secondary" onPress={resend} loading={busy} />
    </AuthScaffold>
  );
}
