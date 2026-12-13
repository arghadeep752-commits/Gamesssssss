import { router } from 'expo-router';
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Emblem, Mandala, Txt } from '../components';
import { useSession } from '../features/auth/SessionProvider';
import { usePrefs } from '../store/prefs';
import { useTheme } from '../theme';

let introShown = false;

/** Branded intro: the emblem rises out of a soft light, then the app routes onward. */
export default function Intro() {
  const { c, reduceMotion } = useTheme();
  const { ready, session } = useSession();
  const onboardingDone = usePrefs((s) => s.onboardingDone);
  const welcomeDone = usePrefs((s) => s.welcomeDone);
  const glow = useSharedValue(0);
  const sweep = useSharedValue(-1);

  useEffect(() => {
    if (!ready) return;
    const next = () => {
      introShown = true;
      if (!onboardingDone) router.replace('/onboarding');
      else if (!welcomeDone && !session) router.replace('/welcome');
      else router.replace('/(tabs)');
    };
    if (introShown || reduceMotion) {
      next();
      return;
    }
    glow.value = withTiming(1, { duration: 1100, easing: Easing.out(Easing.cubic) });
    sweep.value = withDelay(350, withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.cubic) }));
    const timer = setTimeout(next, 1700);
    return () => clearTimeout(timer);
  }, [ready, onboardingDone, welcomeDone, session, reduceMotion, glow, sweep]);

  const emblemStyle = useAnimatedStyle(() => ({ opacity: glow.value, transform: [{ scale: 0.92 + 0.08 * glow.value }, { translateY: 10 * (1 - glow.value) }] }));
  const sweepStyle = useAnimatedStyle(() => ({ transform: [{ translateX: sweep.value * 260 }, { rotate: '18deg' }], opacity: 1 - Math.abs(sweep.value) }));

  return (
    <View style={[styles.fill, { backgroundColor: c.bg }]}>
      <View style={styles.center}>
        <View style={styles.mandala}>
          <Mandala size={420} opacity={0.12} />
        </View>
        <Animated.View style={[styles.emblem, emblemStyle]}>
          <Emblem size={132} />
          <Animated.View style={[styles.sweep, sweepStyle]} pointerEvents="none">
            <Svg width={60} height={220}>
              <Defs>
                <LinearGradient id="sweep" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0} />
                  <Stop offset="0.5" stopColor="#FFF3D6" stopOpacity={0.55} />
                  <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
                </LinearGradient>
              </Defs>
              <Rect width={60} height={220} fill="url(#sweep)" />
            </Svg>
          </Animated.View>
        </Animated.View>
        <Animated.View entering={reduceMotion ? undefined : FadeIn.delay(500).duration(700)} style={styles.words}>
          <Txt v="display" center style={{ letterSpacing: 1.5 }}>
            Gitazen
          </Txt>
          <Txt v="overline" tone="gold" center>
            The eternal wisdom, in your pocket
          </Txt>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  mandala: { position: 'absolute' },
  emblem: { width: 132, height: 132, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderRadius: 66 },
  sweep: { position: 'absolute', left: -130, top: -40 },
  words: { marginTop: 28, gap: 8 },
});
