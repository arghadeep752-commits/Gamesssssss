import { router } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { EmptyState } from '../components';
import { useT } from '../i18n';
import { useTheme } from '../theme';

export default function NotFound() {
  const { c } = useTheme();
  const t = useT();
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center' }}>
      <EmptyState icon="info" title={t('empty.notFound')} action={t('empty.goHome')} onAction={() => router.replace('/')} />
    </View>
  );
}
