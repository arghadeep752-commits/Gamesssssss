import React from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Emblem, Header, Txt } from '../../components';
import { space, useTheme } from '../../theme';

export function AuthScaffold({ title, body, children }: { title: string; body?: string; children: React.ReactNode }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={[styles.fill, { backgroundColor: c.bg, paddingTop: insets.top }]} behavior="padding">
      <Header />
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + space.xxxl }]} keyboardShouldPersistTaps="handled">
        <Emblem size={64} />
        <Txt v="title1" style={{ marginTop: space.md }} accessibilityRole="header">
          {title}
        </Txt>
        {body ? (
          <Txt v="body" tone="soft" style={{ marginTop: space.sm, fontSize: 16, lineHeight: 24 }}>
            {body}
          </Txt>
        ) : null}
        <View style={styles.form}>{children}</View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { paddingHorizontal: space.xl },
  form: { gap: space.lg, marginTop: space.xl },
});
