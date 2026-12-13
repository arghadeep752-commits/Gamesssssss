import { router } from 'expo-router';
import React, { useRef, useState } from 'react';
import { FlatList, StyleSheet, View, useWindowDimensions, type ViewToken } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, ChapterArt, Emblem, Mandala, Tap, Txt } from '../components';
import type { Motif } from '../content/editorial';
import { useT, type StringKey } from '../i18n';
import { usePrefs } from '../store/prefs';
import { space, useTheme } from '../theme';

type Slide = { key: string; title: StringKey; body: StringKey; motif?: Motif; accent: string; art: string };
const SLIDES: Slide[] = [
  { key: '1', title: 'onb.1.title', body: 'onb.1.body', accent: '#C9963F', art: 'onb1' },
  { key: '2', title: 'onb.2.title', body: 'onb.2.body', motif: 'pearls', accent: '#9E8A66', art: 'onb2' },
  { key: '3', title: 'onb.3.title', body: 'onb.3.body', motif: 'conch', accent: '#C79A4A', art: 'onb3' },
  { key: '4', title: 'onb.4.title', body: 'onb.4.body', motif: 'chariot', accent: '#B5714A', art: 'onb4' },
];

function Dot({ i, x, width }: { i: number; x: SharedValue<number>; width: number }) {
  const { c } = useTheme();
  const style = useAnimatedStyle(() => {
    const p = interpolate(x.value / width, [i - 1, i, i + 1], [0, 1, 0], 'clamp');
    return { width: 8 + 18 * p, opacity: 0.35 + 0.65 * p };
  });
  return <Animated.View style={[styles.dot, { backgroundColor: c.gold }, style]} />;
}

function SlideView({ item, i, x, width }: { item: Slide; i: number; x: SharedValue<number>; width: number }) {
  const t = useT();
  const art = useAnimatedStyle(() => {
    const p = x.value / width - i;
    return { transform: [{ translateX: p * -width * 0.25 }, { scale: 1 - Math.min(Math.abs(p), 1) * 0.08 }], opacity: 1 - Math.min(Math.abs(p), 1) * 0.6 };
  });
  return (
    <View style={{ width, paddingHorizontal: space.xl }}>
      <Animated.View style={[styles.art, art]}>
        {item.motif ? (
          <ChapterArt chapter={0} artKey={item.art} motif={item.motif} accent={item.accent} height={300} radius={28} animate />
        ) : (
          <View style={styles.emblemWrap}>
            <View style={StyleSheet.absoluteFill}>
              <View style={styles.center}>
                <Mandala size={300} opacity={0.18} />
              </View>
            </View>
            <Emblem size={150} />
          </View>
        )}
      </Animated.View>
      <Txt v="title1" center style={{ marginTop: space.xl }}>
        {t(item.title)}
      </Txt>
      <Txt v="body" tone="soft" center style={{ marginTop: space.md, fontSize: 16, lineHeight: 24 }}>
        {t(item.body)}
      </Txt>
    </View>
  );
}

export default function Onboarding() {
  const { c } = useTheme();
  const t = useT();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const x = useSharedValue(0);
  const list = useRef<FlatList<Slide>>(null);
  const [index, setIndex] = useState(0);
  const set = usePrefs((s) => s.set);
  const viewable = useRef(({ viewableItems }: { viewableItems: ViewToken<Slide>[] }) => {
    if (viewableItems[0]?.index != null) setIndex(viewableItems[0].index);
  }).current;

  const finish = () => {
    set({ onboardingDone: true });
    router.replace('/welcome');
  };
  const last = index === SLIDES.length - 1;

  return (
    <View style={[styles.fill, { backgroundColor: c.bg, paddingTop: insets.top, paddingBottom: insets.bottom + space.lg }]}>
      <View style={styles.top}>
        <Tap onPress={finish} label={t('onb.skip')} style={styles.skip}>
          <Txt v="bodyStrong" tone="muted">
            {t('onb.skip')}
          </Txt>
        </Tap>
      </View>
      <FlatList
        ref={list}
        data={SLIDES}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        keyExtractor={(s) => s.key}
        onScroll={(e) => {
          x.value = e.nativeEvent.contentOffset.x;
        }}
        scrollEventThrottle={16}
        onViewableItemsChanged={viewable}
        viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
        renderItem={({ item, index: i }) => <SlideView item={item} i={i} x={x} width={width} />}
        style={{ flexGrow: 0 }}
      />
      <View style={{ flex: 1 }} />
      <View style={styles.dots} accessibilityLabel={`${index + 1} / ${SLIDES.length}`}>
        {SLIDES.map((s, i) => (
          <Dot key={s.key} i={i} x={x} width={width} />
        ))}
      </View>
      <View style={{ paddingHorizontal: space.xl }}>
        <Button
          title={last ? t('onb.start') : t('common.next')}
          onPress={() => (last ? finish() : list.current?.scrollToIndex({ index: index + 1, animated: true }))}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: space.md, minHeight: 48 },
  skip: { paddingHorizontal: 12, paddingVertical: 10 },
  art: { marginTop: space.lg },
  emblemWrap: { height: 300, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginBottom: space.xl },
  dot: { height: 8, borderRadius: 4 },
});
