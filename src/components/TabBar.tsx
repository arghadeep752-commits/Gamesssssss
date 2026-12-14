import { router, type Tabs } from 'expo-router';
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useT, type StringKey } from '../i18n';
import { playback, usePlayer } from '../services/player';
import { space, useTheme } from '../theme';
import { Icon, type IconName } from './Icon';
import { Tap } from './Tap';
import { Txt } from './Txt';

// Props expo-router passes to a custom tab bar (same shape as React Navigation's BottomTabBarProps).
type BottomTabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];

const TABS: Record<string, { icon: IconName; label: StringKey }> = {
  index: { icon: 'home', label: 'tab.home' },
  read: { icon: 'read', label: 'tab.read' },
  experience: { icon: 'experience', label: 'tab.experience' },
  listen: { icon: 'listen', label: 'tab.listen' },
  library: { icon: 'library', label: 'tab.library' },
};

function TabItem({ name, focused, onPress }: { name: string; focused: boolean; onPress: () => void }) {
  const { c, reduceMotion } = useTheme();
  const t = useT();
  const cfg = TABS[name];
  const s = useSharedValue(focused ? 1 : 0);
  useEffect(() => {
    s.value = reduceMotion ? (focused ? 1 : 0) : withSpring(focused ? 1 : 0, { damping: 16, stiffness: 200 });
  }, [focused, reduceMotion, s]);
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -2 * s.value }, { scale: 1 + 0.06 * s.value }] }));
  const dotStyle = useAnimatedStyle(() => ({ opacity: s.value, transform: [{ scale: 0.4 + 0.6 * s.value }] }));
  if (!cfg) return null;
  return (
    <Tap onPress={onPress} label={t(cfg.label)} accessibilityRole="tab" accessibilityState={{ selected: focused }} shrink={0.92} style={styles.item}>
      <Animated.View style={iconStyle}>
        <Icon name={cfg.icon} size={23} color={focused ? c.goldText : c.inkMuted} strokeWidth={focused ? 1.9 : 1.6} />
      </Animated.View>
      <Txt v="caption" tone={focused ? 'gold' : 'muted'} style={styles.label} numberOfLines={1}>
        {t(cfg.label)}
      </Txt>
      <Animated.View style={[styles.dot, { backgroundColor: c.gold }, dotStyle]} />
    </Tap>
  );
}

export function MiniPlayer() {
  const { c } = useTheme();
  const t = useT();
  const queue = usePlayer((s) => s.queue);
  const index = usePlayer((s) => s.index);
  const status = usePlayer((s) => s.status);
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const track = queue[index];
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withTiming(duration > 0 ? position / duration : 0, { duration: 450 });
  }, [position, duration, progress]);
  const bar = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));
  if (!track) return null;
  return (
    <Tap onPress={() => router.push('/player')} label={track.title} shrink={0.99} style={[styles.mini, { backgroundColor: c.surface, borderColor: c.line, shadowColor: c.shadow }]}>
      <View style={[styles.miniArt, { backgroundColor: c.goldSoft }]}>
        <Icon name={track.kind === 'speech' ? 'volume' : 'listen'} size={18} color={c.goldText} />
      </View>
      <View style={{ flex: 1 }}>
        <Txt v="bodyStrong" numberOfLines={1}>
          {track.title}
        </Txt>
        <Txt v="caption" tone="muted" numberOfLines={1}>
          {status === 'error' ? t('listen.unavailable') : track.subtitle}
        </Txt>
      </View>
      <Tap onPress={() => playback.toggle()} label={status === 'playing' ? 'Pause' : 'Play'} shrink={0.88} style={styles.miniBtn}>
        <Icon name={status === 'playing' ? 'pause' : 'play'} size={22} color={c.ink} />
      </Tap>
      <Tap onPress={() => playback.stop()} label={t('common.close')} shrink={0.88} style={styles.miniBtn}>
        <Icon name="close" size={18} color={c.inkMuted} />
      </Tap>
      <View style={[styles.miniTrack, { backgroundColor: c.line }]}>
        <Animated.View style={[styles.miniFill, { backgroundColor: c.gold }, bar]} />
      </View>
    </Tap>
  );
}

export function TabBar({ state, navigation }: BottomTabBarProps) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <MiniPlayer />
      <View style={[styles.bar, { backgroundColor: c.tabBar, borderTopColor: c.line, paddingBottom: Math.max(insets.bottom, 8) }]} accessibilityRole="tablist">
        {state.routes.map((route, i) => (
          <TabItem
            key={route.key}
            name={route.name}
            focused={state.index === i}
            onPress={() => {
              const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (state.index !== i && !event.defaultPrevented) navigation.navigate(route.name);
            }}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6 },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 54, gap: 1 },
  label: { fontSize: 11, lineHeight: 14 },
  dot: { width: 4, height: 4, borderRadius: 2, marginTop: 2 },
  mini: {
    marginHorizontal: space.md,
    marginBottom: 8,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 10,
    paddingRight: 4,
    paddingVertical: 8,
    overflow: 'hidden',
    elevation: 6,
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  miniArt: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  miniBtn: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  miniTrack: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 2 },
  miniFill: { height: 2 },
});
