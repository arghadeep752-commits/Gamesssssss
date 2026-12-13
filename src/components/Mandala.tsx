import React, { useEffect } from 'react';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { useTheme } from '../theme';

/** Fine-line mandala used as a background ornament. Turns very slowly unless motion is reduced. */
export function Mandala({ size = 320, opacity = 0.16, spin = true, color }: { size?: number; opacity?: number; spin?: boolean; color?: string }) {
  const { c, reduceMotion } = useTheme();
  const r = useSharedValue(0);
  useEffect(() => {
    if (!spin || reduceMotion) return;
    r.value = withRepeat(withTiming(360, { duration: 180_000, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(r);
  }, [spin, reduceMotion, r]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${r.value}deg` }] }));
  const stroke = color ?? c.gold;
  const petals = Array.from({ length: 16 }, (_, i) => i * 22.5);
  const small = Array.from({ length: 32 }, (_, i) => i * 11.25);
  return (
    <Animated.View style={[{ width: size, height: size, opacity }, style]} pointerEvents="none">
      <Svg width={size} height={size} viewBox="0 0 200 200">
        <G stroke={stroke} strokeWidth={0.6} fill="none">
          <Circle cx={100} cy={100} r={96} />
          <Circle cx={100} cy={100} r={78} />
          <Circle cx={100} cy={100} r={40} />
          <Circle cx={100} cy={100} r={14} />
          {petals.map((a) => (
            <Path key={`p${a}`} transform={`rotate(${a} 100 100)`} d="M100 22c-9 14-9 30 0 44 9-14 9-30 0-44z" />
          ))}
          {petals.map((a) => (
            <Path key={`q${a}`} transform={`rotate(${a + 11.25} 100 100)`} d="M100 60c-6 7-6 14 0 20 6-6 6-13 0-20z" />
          ))}
          {small.map((a) => (
            <Circle key={`d${a}`} transform={`rotate(${a} 100 100)`} cx={100} cy={8} r={1.2} fill={stroke} />
          ))}
        </G>
      </Svg>
    </Animated.View>
  );
}
