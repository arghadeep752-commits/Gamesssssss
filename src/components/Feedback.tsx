import React, { useEffect } from 'react';
import { Modal, Pressable, StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, FadeIn, cancelAnimation, FadeOut, SlideInDown, SlideOutDown, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { create } from 'zustand';
import { useT } from '../i18n';
import { radius, space, useTheme } from '../theme';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { Tap } from './Tap';
import { Txt } from './Txt';

// ---------------------------------------------------------------- skeleton
export function Skeleton({ width = '100%', height = 16, round = 8, style }: { width?: DimensionValue; height?: number; round?: number; style?: StyleProp<ViewStyle> }) {
  const { c, reduceMotion } = useTheme();
  const o = useSharedValue(0.55);
  useEffect(() => {
    if (reduceMotion) return;
    o.value = withRepeat(withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) }), -1, true);
    return () => cancelAnimation(o);
  }, [o, reduceMotion]);
  const anim = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ width, height, borderRadius: round, backgroundColor: c.surfaceAlt }, anim, style]} />;
}

// ---------------------------------------------------------------- empty / error
export function EmptyState({ icon = 'sparkle', title, body, action, onAction }: { icon?: IconName; title: string; body?: string; action?: string; onAction?: () => void }) {
  const { c } = useTheme();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { borderColor: c.lineStrong }]}>
        <Icon name={icon} size={26} color={c.goldText} />
      </View>
      <Txt v="title3" center>
        {title}
      </Txt>
      {body ? (
        <Txt v="body" tone="muted" center style={{ maxWidth: 300 }}>
          {body}
        </Txt>
      ) : null}
      {action && onAction ? <Button title={action} kind="secondary" compact onPress={onAction} style={{ marginTop: space.sm }} /> : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  const t = useT();
  return <EmptyState icon="alert" title={t('common.error')} body={message ?? t('common.networkError')} action={onRetry ? t('common.retry') : undefined} onAction={onRetry} />;
}

export function OfflineBanner() {
  const { c } = useTheme();
  const t = useT();
  return (
    <Animated.View entering={FadeIn} exiting={FadeOut} style={[styles.banner, { backgroundColor: c.surfaceAlt, borderColor: c.line }]} accessibilityLiveRegion="polite">
      <Icon name="wifiOff" size={18} color={c.inkSoft} />
      <Txt v="caption" tone="soft" style={{ flex: 1 }}>
        {t('common.offline')}
      </Txt>
    </Animated.View>
  );
}

// ---------------------------------------------------------------- progress
export function ProgressBar({ value, height = 4, color }: { value: number; height?: number; color?: string }) {
  const { c } = useTheme();
  const pct = `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%` as DimensionValue;
  return (
    <View style={{ height, borderRadius: height, backgroundColor: c.surfaceAlt, overflow: 'hidden' }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}>
      <View style={{ width: pct, height, borderRadius: height, backgroundColor: color ?? c.gold }} />
    </View>
  );
}

export function ProgressRing({ value, size = 44, stroke = 3, children }: { value: number; size?: number; stroke?: number; children?: React.ReactNode }) {
  const { c } = useTheme();
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.surfaceAlt} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={c.gold}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${circ} ${circ}`}
          strokeDashoffset={circ * (1 - Math.max(0, Math.min(1, value)))}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {children}
    </View>
  );
}

// ---------------------------------------------------------------- segmented control & chips
export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const { c } = useTheme();
  return (
    <View style={[styles.seg, { backgroundColor: c.surfaceAlt }]} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Tap
            key={o.value}
            onPress={() => onChange(o.value)}
            label={o.label}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            shrink={0.97}
            style={[styles.segItem, on && { backgroundColor: c.surface, shadowColor: c.shadow }]}
          >
            <Txt v="bodyStrong" tone={on ? 'ink' : 'muted'} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>
              {o.label}
            </Txt>
          </Tap>
        );
      })}
    </View>
  );
}

export function Chip({ label, onPress, active, icon }: { label: string; onPress?: () => void; active?: boolean; icon?: IconName }) {
  const { c } = useTheme();
  return (
    <Tap
      onPress={onPress}
      label={label}
      accessibilityState={{ selected: !!active }}
      shrink={0.95}
      style={[styles.chip, { borderColor: active ? c.gold : c.line, backgroundColor: active ? c.goldSoft : c.surface }]}
    >
      {icon ? <Icon name={icon} size={16} color={active ? c.goldText : c.inkSoft} /> : null}
      <Txt v="bodyStrong" tone={active ? 'gold' : 'soft'}>
        {label}
      </Txt>
    </Tap>
  );
}

// ---------------------------------------------------------------- bottom sheet
export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title?: string; children: React.ReactNode }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const t = useT();
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      {visible ? (
        <View style={StyleSheet.absoluteFill}>
          <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(150)} style={[StyleSheet.absoluteFill, { backgroundColor: c.overlay }]}>
            <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('common.close')} />
          </Animated.View>
          <Animated.View
            entering={SlideInDown.duration(260).easing(Easing.out(Easing.cubic))}
            exiting={SlideOutDown.duration(200)}
            style={[styles.sheet, { backgroundColor: c.bgElevated, paddingBottom: insets.bottom + space.lg }]}
          >
            <View style={[styles.grabber, { backgroundColor: c.lineStrong }]} />
            {title ? (
              <Txt v="title3" style={{ marginBottom: space.md }} accessibilityRole="header">
                {title}
              </Txt>
            ) : null}
            {children}
          </Animated.View>
        </View>
      ) : null}
    </Modal>
  );
}

// ---------------------------------------------------------------- toast
type ToastState = { message: string | null; icon: IconName | null; id: number };
const useToastStore = create<ToastState>(() => ({ message: null, icon: null, id: 0 }));
let toastTimer: ReturnType<typeof setTimeout> | null = null;

export function toast(message: string, icon: IconName = 'check') {
  if (toastTimer) clearTimeout(toastTimer);
  useToastStore.setState({ message, icon, id: Date.now() });
  toastTimer = setTimeout(() => useToastStore.setState({ message: null }), 2600);
}

export function ToastHost() {
  const { message, icon, id } = useToastStore();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  if (!message) return null;
  return (
    <Animated.View
      key={id}
      entering={FadeIn.duration(160)}
      exiting={FadeOut.duration(160)}
      pointerEvents="none"
      style={[styles.toast, { bottom: insets.bottom + 96, backgroundColor: c.primary }]}
      accessibilityLiveRegion="polite"
    >
      {icon ? <Icon name={icon} size={18} color={c.onPrimary} /> : null}
      <Txt v="bodyStrong" color={c.onPrimary}>
        {message}
      </Txt>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.xxl, paddingHorizontal: space.xl },
  emptyIcon: { width: 60, height: 60, borderRadius: 30, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth },
  seg: { flexDirection: 'row', borderRadius: radius.pill, padding: 4 },
  segItem: { flex: 1, minHeight: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, elevation: 0, shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 38, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1 },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: space.lg, paddingTop: space.sm, maxHeight: '88%' },
  grabber: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: space.lg },
  toast: { position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, paddingVertical: 12, borderRadius: radius.pill },
});
