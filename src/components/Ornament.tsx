import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTheme } from '../theme';

/** A thin rule with a small lotus at its centre, used between sections of the reader. */
export function OrnamentRule({ width = 160 }: { width?: number }) {
  const { c } = useTheme();
  const mid = width / 2;
  return (
    <View style={styles.center} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={18} viewBox={`0 0 ${width} 18`}>
        <Path d={`M0 9H${mid - 16}`} stroke={c.lineStrong} strokeWidth={1} />
        <Path d={`M${mid + 16} 9H${width}`} stroke={c.lineStrong} strokeWidth={1} />
        <Path d={`M${mid} 2c-2.6 2.8-2.6 8.6 0 12 2.6-3.4 2.6-9.2 0-12z`} fill={c.gold} />
        <Path d={`M${mid - 1.5} 13c-4-.5-7-3-8-6.5 3.2 0 6.4 2.4 8 6.5z`} fill={c.gold} opacity={0.75} />
        <Path d={`M${mid + 1.5} 13c4-.5 7-3 8-6.5-3.2 0-6.4 2.4-8 6.5z`} fill={c.gold} opacity={0.75} />
        <Circle cx={mid - 22} cy={9} r={1.6} fill={c.gold} />
        <Circle cx={mid + 22} cy={9} r={1.6} fill={c.gold} />
      </Svg>
    </View>
  );
}

/** The Gitazen emblem: a lotus whose centre petal is a flame, inside a fine circle. */
export function Emblem({ size = 96, ring = true, flame }: { size?: number; ring?: boolean; flame?: string }) {
  const { c, isDark } = useTheme();
  const gold = isDark ? '#D4AE63' : '#B08A3E';
  const goldLight = isDark ? '#EED7A1' : '#C9A45C';
  const fl = flame ?? (isDark ? '#F0B45C' : '#D08A3E');
  return (
    <Svg width={size} height={size} viewBox="0 0 512 512" accessibilityLabel="Gitazen">
      {ring ? <Circle cx={256} cy={256} r={196} fill="none" stroke={gold} strokeWidth={7} /> : null}
      <Path d="M248 344C188 346 132 312 104 248c56-4 118 32 144 96z" fill={goldLight} />
      <Path d="M264 344c60 2 116-32 144-96-56-4-118 32-144 96z" fill={goldLight} />
      <Path d="M246 338c-42-16-74-62-76-128 42 18 72 66 76 128z" fill={gold} />
      <Path d="M266 338c42-16 74-62 76-128-42 18-72 66-76 128z" fill={gold} />
      <Path d="M150 366c56 18 156 18 212 0" stroke={gold} strokeWidth={9} strokeLinecap="round" fill="none" />
      <Path d="M196 394c40 8 80 8 120 0" stroke={gold} strokeWidth={7} strokeLinecap="round" fill="none" opacity={0.8} />
      <Path d="M256 340c-36-40-42-114 0-208 42 94 36 168 0 208z" fill={fl} />
      <Path d="M256 304c-16-22-18-62 0-104 18 42 16 82 0 104z" fill={c.bg} opacity={0.35} />
    </Svg>
  );
}

const styles = StyleSheet.create({ center: { alignItems: 'center' } });
