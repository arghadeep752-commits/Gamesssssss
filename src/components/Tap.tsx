import * as Haptics from 'expo-haptics';
import React from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useTheme } from '../theme';

const APressable = Animated.createAnimatedComponent(Pressable);

type TapProps = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  haptic?: boolean;
  /** How far the element shrinks while pressed (0 disables). */
  shrink?: number;
  label?: string;
};

/** Pressable with a soft press-in scale, Android ripple off, and a minimum 44dp target. */
export function Tap({ style, haptic, shrink = 0.97, onPress, onPressIn, onPressOut, label, children, ...rest }: TapProps) {
  const { reduceMotion } = useTheme();
  const s = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <APressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      {...rest}
      onPressIn={(e) => {
        if (shrink && !reduceMotion) s.value = withTiming(shrink, { duration: 90 });
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        if (shrink && !reduceMotion) s.value = withSpring(1, { damping: 18, stiffness: 260 });
        onPressOut?.(e);
      }}
      onPress={(e) => {
        if (haptic) void Haptics.selectionAsync();
        onPress?.(e);
      }}
      style={[anim, style]}
    >
      {children}
    </APressable>
  );
}
