import React from 'react';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { radius, useTheme } from '../theme';
import { Icon, type IconName } from './Icon';
import { Tap } from './Tap';
import { Txt } from './Txt';

type Kind = 'primary' | 'secondary' | 'quiet' | 'danger';

export function Button({
  title,
  onPress,
  kind = 'primary',
  icon,
  leading,
  loading,
  disabled,
  style,
  compact,
}: {
  title: string;
  onPress?: () => void;
  kind?: Kind;
  icon?: IconName;
  leading?: React.ReactNode;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
}) {
  const { c } = useTheme();
  const bg = kind === 'primary' ? c.primary : kind === 'danger' ? c.danger : 'transparent';
  const fg = kind === 'primary' ? c.onPrimary : kind === 'danger' ? '#FFFFFF' : kind === 'secondary' ? c.ink : c.goldText;
  const border = kind === 'secondary' ? c.lineStrong : 'transparent';
  const off = disabled || loading;
  return (
    <Tap
      onPress={off ? undefined : onPress}
      haptic
      label={title}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      style={[
        styles.base,
        compact && styles.compact,
        { backgroundColor: bg, borderColor: border, opacity: disabled ? 0.45 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={styles.row}>
          {leading}
          {icon ? <Icon name={icon} size={19} color={fg} /> : null}
          <Txt v="button" color={fg}>
            {title}
          </Txt>
        </View>
      )}
    </Tap>
  );
}

export function IconButton({
  name,
  onPress,
  label,
  color,
  size = 22,
  active,
  style,
}: {
  name: IconName;
  onPress?: () => void;
  label: string;
  color?: string;
  size?: number;
  active?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { c } = useTheme();
  return (
    <Tap onPress={onPress} label={label} haptic shrink={0.9} style={[styles.icon, active && { backgroundColor: c.goldSoft }, style]}>
      <Icon name={name} size={size} color={color ?? (active ? c.goldText : c.ink)} />
    </Tap>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 52,
    borderRadius: radius.pill,
    paddingHorizontal: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  compact: { minHeight: 40, paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
