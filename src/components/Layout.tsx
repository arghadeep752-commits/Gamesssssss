import { router } from 'expo-router';
import React from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useT } from '../i18n';
import { space, useTheme } from '../theme';
import { IconButton } from './Button';
import { Icon, type IconName } from './Icon';
import { Tap } from './Tap';
import { Txt } from './Txt';

/** Full-screen container with the theme background and safe-area padding at the top. */
export function Screen({
  children,
  scroll,
  padded = true,
  edges = ['top'],
  style,
  contentStyle,
  scrollProps,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  padded?: boolean;
  edges?: ('top' | 'bottom')[];
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  scrollProps?: ScrollViewProps;
}) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const pad = { paddingTop: edges.includes('top') ? insets.top : 0, paddingBottom: edges.includes('bottom') ? insets.bottom : 0 };
  if (scroll) {
    return (
      <View style={[styles.fill, { backgroundColor: c.bg }, pad, style]}>
        <ScrollView
          contentContainerStyle={[padded && styles.padded, { paddingBottom: 120 }, contentStyle]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          {...scrollProps}
        >
          {children}
        </ScrollView>
      </View>
    );
  }
  return <View style={[styles.fill, { backgroundColor: c.bg }, pad, padded && styles.padded, style, contentStyle]}>{children}</View>;
}

/** Top bar with a back button, a centred or leading title and optional actions. */
export function Header({
  title,
  subtitle,
  back = true,
  right,
  onBack,
  large,
}: {
  title?: string;
  subtitle?: string;
  back?: boolean;
  right?: React.ReactNode;
  onBack?: () => void;
  large?: boolean;
}) {
  const t = useT();
  return (
    <View style={[styles.header, large && styles.headerLarge]}>
      {back ? (
        <IconButton
          name="chevronLeft"
          label={t('common.back')}
          onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
        />
      ) : (
        <View style={{ width: 4 }} />
      )}
      <View style={styles.headerTitle}>
        {title ? (
          <Txt v={large ? 'title1' : 'heading'} numberOfLines={1} accessibilityRole="header">
            {title}
          </Txt>
        ) : null}
        {subtitle ? (
          <Txt v="caption" tone="muted" numberOfLines={1}>
            {subtitle}
          </Txt>
        ) : null}
      </View>
      <View style={styles.headerRight}>{right}</View>
    </View>
  );
}

export function SectionHeader({ overline, title, action, onAction }: { overline?: string; title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.section}>
      <View style={{ flex: 1 }}>
        {overline ? (
          <Txt v="overline" tone="gold" style={{ marginBottom: 2 }}>
            {overline}
          </Txt>
        ) : null}
        <Txt v="title2" accessibilityRole="header">
          {title}
        </Txt>
      </View>
      {action ? (
        <Tap onPress={onAction} label={action} shrink={0.95} style={styles.sectionAction}>
          <Txt v="bodyStrong" tone="gold">
            {action}
          </Txt>
        </Tap>
      ) : null}
    </View>
  );
}

export function ListRow({
  icon,
  title,
  subtitle,
  value,
  onPress,
  right,
  danger,
  chevron = true,
}: {
  icon?: IconName;
  title: string;
  subtitle?: string;
  value?: string;
  onPress?: () => void;
  right?: React.ReactNode;
  danger?: boolean;
  chevron?: boolean;
}) {
  const { c } = useTheme();
  const body = (
    <View style={styles.row}>
      {icon ? (
        <View style={[styles.rowIcon, { backgroundColor: danger ? 'transparent' : c.goldSoft }]}>
          <Icon name={icon} size={19} color={danger ? c.danger : c.goldText} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <Txt v="bodyStrong" tone={danger ? 'danger' : 'ink'}>
          {title}
        </Txt>
        {subtitle ? (
          <Txt v="caption" tone="muted">
            {subtitle}
          </Txt>
        ) : null}
      </View>
      {value ? (
        <Txt v="body" tone="muted">
          {value}
        </Txt>
      ) : null}
      {right}
      {onPress && chevron && !right ? <Icon name="chevronRight" size={18} color={c.inkMuted} /> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <Tap onPress={onPress} label={title} shrink={0.99}>
      {body}
    </Tap>
  );
}

export function Group({ children, title }: { children: React.ReactNode; title?: string }) {
  const { c } = useTheme();
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={{ gap: space.sm }}>
      {title ? (
        <Txt v="overline" tone="muted" style={{ marginLeft: 4 }}>
          {title}
        </Txt>
      ) : null}
      <View style={[styles.group, { backgroundColor: c.surface, borderColor: c.line }]}>
        {items.map((child, i) => (
          <View key={i}>
            {i > 0 ? <View style={[styles.hair, { backgroundColor: c.line }]} /> : null}
            {child}
          </View>
        ))}
      </View>
    </View>
  );
}

export function Hairline({ inset = 0 }: { inset?: number }) {
  const { c } = useTheme();
  return <View style={[styles.hair, { backgroundColor: c.line, marginLeft: inset }]} />;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  padded: { paddingHorizontal: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 56, gap: 4, paddingHorizontal: 4 },
  headerLarge: { minHeight: 72 },
  headerTitle: { flex: 1, paddingHorizontal: 4 },
  headerRight: { flexDirection: 'row', alignItems: 'center' },
  section: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: space.md, marginTop: space.xl },
  sectionAction: { paddingVertical: 6, paddingLeft: 12, minHeight: 36, justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingHorizontal: 16, minHeight: 56 },
  rowIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  group: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  hair: { height: StyleSheet.hairlineWidth },
});
