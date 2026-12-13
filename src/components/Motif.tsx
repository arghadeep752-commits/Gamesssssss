import { Image } from 'expo-image';
import React, { useEffect } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, G, Line, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { ART } from '../content/art.generated';
import type { Motif as MotifName } from '../content/editorial';
import { fonts, useTheme } from '../theme';
import { Txt } from './Txt';

type Pal = { gold: string; light: string; accent: string; ink: string; bg: string };

function range(n: number) {
  return Array.from({ length: n }, (_, i) => i);
}

function Flame({ x, y, h, p, inner = true }: { x: number; y: number; h: number; p: Pal; inner?: boolean }) {
  const w = h * 0.42;
  return (
    <G>
      <Path d={`M${x} ${y} C${x - w} ${y - h * 0.35} ${x - w * 0.55} ${y - h * 0.75} ${x} ${y - h} C${x + w * 0.55} ${y - h * 0.75} ${x + w} ${y - h * 0.35} ${x} ${y}Z`} fill={p.accent} opacity={0.9} />
      {inner ? <Path d={`M${x} ${y - 2} C${x - w * 0.45} ${y - h * 0.3} ${x - w * 0.2} ${y - h * 0.6} ${x} ${y - h * 0.72} C${x + w * 0.2} ${y - h * 0.6} ${x + w * 0.45} ${y - h * 0.3} ${x} ${y - 2}Z`} fill={p.light} opacity={0.85} /> : null}
    </G>
  );
}

/** One symbolic line drawing per chapter, on a 200×140 canvas. */
function MotifDrawing({ motif, p }: { motif: MotifName; p: Pal }) {
  const s = { stroke: p.gold, strokeWidth: 1.8, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  switch (motif) {
    case 'chariot':
      return (
        <G>
          <Path d="M40 116 Q100 92 160 116" {...s} />
          <Line x1={40} y1={116} x2={160} y2={116} stroke={p.gold} strokeWidth={1} opacity={0.6} />
          <Circle cx={100} cy={70} r={34} {...s} />
          <Circle cx={100} cy={70} r={27} {...s} strokeWidth={1} opacity={0.6} />
          <Circle cx={100} cy={70} r={7} fill={p.accent} />
          {range(12).map((i) => (
            <Line key={i} x1={100} y1={70} x2={100 + 34 * Math.cos((i * Math.PI) / 6)} y2={70 + 34 * Math.sin((i * Math.PI) / 6)} stroke={p.gold} strokeWidth={1.4} />
          ))}
        </G>
      );
    case 'flame':
      return (
        <G>
          <Circle cx={100} cy={64} r={40} fill={p.accent} opacity={0.12} />
          <Flame x={100} y={92} h={56} p={p} />
          <Path d="M64 94 Q100 122 136 94 Z" fill={p.gold} />
          <Path d="M58 94h84" {...s} />
        </G>
      );
    case 'yajna':
      return (
        <G>
          <Flame x={86} y={96} h={40} p={p} />
          <Flame x={100} y={96} h={56} p={p} />
          <Flame x={114} y={96} h={38} p={p} />
          <Path d="M62 96h76l-10 22H72z" fill={p.gold} opacity={0.9} />
          <Path d="M56 96h88" {...s} />
          {range(5).map((i) => (
            <Circle key={i} cx={100 + (i % 2 ? 6 : -6)} cy={30 - i * 5} r={1.6} fill={p.gold} opacity={0.8 - i * 0.12} />
          ))}
        </G>
      );
    case 'sun':
      return (
        <G>
          <Circle cx={100} cy={74} r={22} fill={p.accent} opacity={0.85} />
          <Circle cx={100} cy={74} r={28} {...s} />
          {range(16).map((i) => {
            const a = (i * Math.PI) / 8;
            const r1 = 34;
            const r2 = i % 2 ? 42 : 50;
            return <Line key={i} x1={100 + r1 * Math.cos(a)} y1={74 + r1 * Math.sin(a)} x2={100 + r2 * Math.cos(a)} y2={74 + r2 * Math.sin(a)} stroke={p.gold} strokeWidth={1.6} strokeLinecap="round" />;
          })}
        </G>
      );
    case 'lotus':
      return (
        <G>
          <Path d="M28 112 Q100 100 172 112" {...s} opacity={0.7} />
          <Path d="M46 122 Q100 112 154 122" {...s} opacity={0.5} />
          <Ellipse cx={142} cy={108} rx={26} ry={7} fill={p.gold} opacity={0.35} />
          <Circle cx={136} cy={103} r={2.4} fill={p.light} />
          <Circle cx={148} cy={104} r={1.8} fill={p.light} />
          <Path d="M96 104C70 104 52 90 44 68c22 0 44 14 52 36z" fill={p.gold} opacity={0.75} />
          <Path d="M104 104c26 0 44-14 52-36-22 0-44 14-52 36z" fill={p.gold} opacity={0.75} />
          <Path d="M95 102C80 94 72 76 72 52c18 8 26 28 23 50z" fill={p.gold} />
          <Path d="M105 102c15-8 23-26 23-50-18 8-26 28-23 50z" fill={p.gold} />
          <Path d="M100 104c-14-16-16-44 0-72 16 28 14 56 0 72z" fill={p.accent} />
        </G>
      );
    case 'lamp':
      return (
        <G>
          <Path d="M58 124V58a42 42 0 0 1 84 0v66" {...s} opacity={0.55} />
          <Flame x={100} y={74} h={34} p={p} />
          <Path d="M84 76h32l-4 8H88z" fill={p.gold} />
          <Line x1={100} y1={84} x2={100} y2={112} stroke={p.gold} strokeWidth={3} />
          <Path d="M82 118h36l-6-6H88z" fill={p.gold} />
        </G>
      );
    case 'pearls':
      return (
        <G>
          <Path d="M30 52 Q100 132 170 52" {...s} strokeWidth={1} opacity={0.6} />
          {range(9).map((i) => {
            const t = (i + 1) / 10;
            const x = (1 - t) * (1 - t) * 30 + 2 * (1 - t) * t * 100 + t * t * 170;
            const y = (1 - t) * (1 - t) * 52 + 2 * (1 - t) * t * 132 + t * t * 52;
            return (
              <G key={i}>
                <Circle cx={x} cy={y} r={i === 4 ? 9 : 7} fill={i === 4 ? p.accent : p.light} stroke={p.gold} strokeWidth={1.2} />
                <Circle cx={x - 2} cy={y - 2.4} r={1.6} fill="#FFFFFF" opacity={0.7} />
              </G>
            );
          })}
        </G>
      );
    case 'om':
      return (
        <G>
          <Circle cx={100} cy={70} r={46} {...s} />
          <Circle cx={100} cy={70} r={52} {...s} strokeWidth={0.8} opacity={0.5} />
        </G>
      );
    case 'offering':
      return (
        <G>
          <Path d="M40 104 Q100 128 160 104" {...s} />
          <Path d="M56 96c-6-18 4-34 20-38-2 16-8 30-20 38z" fill={p.gold} />
          <Path d="M56 96l14-30" stroke={p.ink} strokeWidth={0.8} opacity={0.4} />
          {range(5).map((i) => (
            <Ellipse key={i} cx={92} cy={78} rx={4} ry={10} fill={p.accent} opacity={0.9} transform={`rotate(${i * 72} 92 84)`} />
          ))}
          <Circle cx={92} cy={84} r={4} fill={p.light} />
          <Circle cx={122} cy={86} r={11} fill={p.accent} opacity={0.85} />
          <Path d="M122 75c2-5 6-7 10-7" {...s} strokeWidth={1.4} />
          <Path d="M148 96c-7 0-11-5-11-10 0-6 11-18 11-18s11 12 11 18c0 5-4 10-11 10z" fill={p.light} stroke={p.gold} strokeWidth={1.2} />
        </G>
      );
    case 'mountain':
      return (
        <G>
          <Circle cx={142} cy={42} r={12} fill={p.accent} opacity={0.8} />
          <Path d="M20 112 L66 52 L92 84 L118 40 L180 112 Z" fill={p.gold} opacity={0.22} />
          <Path d="M20 112 L66 52 L92 84 L118 40 L180 112" {...s} />
          <Path d="M110 50 L118 40 L127 52 L121 50 L117 56 L113 50Z" fill={p.light} />
          <Path d="M24 124 C60 116 80 130 110 122 S160 116 180 124" {...s} strokeWidth={1.4} opacity={0.8} />
        </G>
      );
    case 'cosmos':
      return (
        <G>
          {range(5).map((i) => (
            <Circle key={i} cx={100} cy={70} r={12 + i * 11} {...s} strokeWidth={0.9} opacity={0.75 - i * 0.12} />
          ))}
          <Circle cx={100} cy={70} r={10} fill={p.accent} />
          {range(26).map((i) => {
            const a = i * 2.4;
            const r = 18 + ((i * 37) % 52);
            return <Circle key={`s${i}`} cx={100 + r * Math.cos(a)} cy={70 + r * Math.sin(a) * 0.9} r={i % 3 ? 1.2 : 2} fill={p.light} />;
          })}
        </G>
      );
    case 'devotion':
      return (
        <G>
          <Path d="M46 38 Q100 140 154 38" {...s} strokeWidth={1} opacity={0.5} />
          {range(13).map((i) => {
            const t = (i + 1) / 14;
            const x = (1 - t) * (1 - t) * 46 + 2 * (1 - t) * t * 100 + t * t * 154;
            const y = (1 - t) * (1 - t) * 38 + 2 * (1 - t) * t * 140 + t * t * 38;
            return <Circle key={i} cx={x} cy={y} r={4.2} fill={i % 2 ? p.light : p.accent} opacity={0.9} />;
          })}
          <Path d="M100 74s-18-11-18-24a10 10 0 0 1 18-6 10 10 0 0 1 18 6c0 13-18 24-18 24z" fill={p.accent} />
        </G>
      );
    case 'field':
      return (
        <G>
          <Circle cx={100} cy={34} r={14} fill={p.accent} opacity={0.85} />
          {range(6).map((i) => (
            <Path key={i} d={`M${10 + i * 4} ${70 + i * 10} Q100 ${54 + i * 12} ${190 - i * 4} ${70 + i * 10}`} {...s} strokeWidth={1.3} opacity={0.9 - i * 0.1} />
          ))}
          {range(7).map((i) => (
            <Path key={`w${i}`} d={`M${44 + i * 19} 70 l0 -10 m0 4 l-4 -4 m4 4 l4 -4`} stroke={p.gold} strokeWidth={1.2} strokeLinecap="round" />
          ))}
        </G>
      );
    case 'strands':
      return (
        <G>
          <Path d="M20 70 C50 40 70 40 100 70 S150 100 180 70" stroke={p.light} strokeWidth={6} fill="none" strokeLinecap="round" />
          <Path d="M20 70 C50 100 70 100 100 70 S150 40 180 70" stroke={p.accent} strokeWidth={6} fill="none" strokeLinecap="round" />
          <Path d="M20 70 C50 70 70 56 100 70 S150 84 180 70" stroke={p.ink} strokeWidth={5} fill="none" strokeLinecap="round" opacity={0.75} />
        </G>
      );
    case 'tree':
      return (
        <G>
          <Line x1={100} y1={34} x2={100} y2={84} stroke={p.gold} strokeWidth={3} strokeLinecap="round" />
          {[-1, 1].map((d) => (
            <G key={d}>
              <Path d={`M100 40 Q${100 + d * 14} 30 ${100 + d * 22} 14`} {...s} />
              <Path d={`M100 46 Q${100 + d * 26} 40 ${100 + d * 42} 24`} {...s} />
              <Path d={`M100 84 Q${100 + d * 30} 92 ${100 + d * 56} 116`} {...s} />
              <Path d={`M100 76 Q${100 + d * 22} 80 ${100 + d * 40} 100`} {...s} />
            </G>
          ))}
          {range(18).map((i) => {
            const side = i % 2 ? 1 : -1;
            const k = Math.floor(i / 2);
            return <Ellipse key={i} cx={100 + side * (22 + k * 4)} cy={98 + (k % 4) * 6} rx={5} ry={3} fill={k % 2 ? p.accent : p.light} opacity={0.85} transform={`rotate(${side * 30} ${100 + side * (22 + k * 4)} ${98 + (k % 4) * 6})`} />;
          })}
          <Line x1={20} y1={8} x2={180} y2={8} stroke={p.gold} strokeWidth={0.8} opacity={0.4} />
        </G>
      );
    case 'paths':
      return (
        <G>
          <Circle cx={162} cy={30} r={12} fill={p.accent} />
          <Path d="M100 126 C100 96 130 70 160 42" stroke={p.light} strokeWidth={5} fill="none" strokeLinecap="round" />
          <Path d="M100 126 C100 104 74 92 40 104" stroke={p.ink} strokeWidth={5} fill="none" strokeLinecap="round" opacity={0.45} />
          <Circle cx={100} cy={126} r={4} fill={p.gold} />
        </G>
      );
    case 'faith':
      return (
        <G>
          <Flame x={62} y={100} h={30} p={p} inner={false} />
          <Flame x={100} y={100} h={56} p={p} />
          <Flame x={138} y={100} h={42} p={p} />
          {[62, 100, 138].map((x) => (
            <Path key={x} d={`M${x - 16} 100 Q${x} 116 ${x + 16} 100 Z`} fill={p.gold} />
          ))}
          <Path d="M52 64c-4-8 4-12 0-20" {...s} strokeWidth={1} opacity={0.5} />
        </G>
      );
    case 'conch':
      return (
        <G>
          <Path d="M50 84C50 54 96 34 140 48c22 7 30 26 18 40-10 12-34 18-60 20-26 2-48-6-48-24z" fill={p.light} stroke={p.gold} strokeWidth={1.8} />
          <Path d="M140 48c10 6 14 16 10 26" {...s} strokeWidth={1.2} />
          <Path d="M70 70c18-12 44-16 66-10" {...s} strokeWidth={1.2} opacity={0.8} />
          <Path d="M64 84c22-6 50-8 76-4" {...s} strokeWidth={1.2} opacity={0.8} />
          <Path d="M50 84l-20 6 22 6z" fill={p.gold} />
          <Circle cx={150} cy={66} r={3} fill={p.accent} />
        </G>
      );
    default:
      return null;
  }
}

/** Animated wrapper: a slow breathing glow, used in lessons. */
function Breathing({ children, animate }: { children: React.ReactNode; animate: boolean }) {
  const { reduceMotion } = useTheme();
  const v = useSharedValue(0);
  useEffect(() => {
    if (!animate || reduceMotion) return;
    v.value = withRepeat(withSequence(withTiming(1, { duration: 2600, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 2600, easing: Easing.inOut(Easing.sin) })), -1, false);
    return () => cancelAnimation(v);
  }, [animate, reduceMotion, v]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: -4 * v.value }, { scale: 1 + 0.025 * v.value }] }));
  return <Animated.View style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>;
}

export function Motif({ motif, accent, animate = false, style }: { motif: MotifName; accent: string; animate?: boolean; style?: StyleProp<ViewStyle> }) {
  const { c, isDark } = useTheme();
  const p: Pal = { gold: isDark ? '#D4AE63' : '#A8813A', light: isDark ? '#EED7A1' : '#E6CD94', accent, ink: isDark ? '#8EA0C8' : '#14213D', bg: c.bg };
  return (
    <View style={[styles.motif, style]}>
      <Breathing animate={animate}>
        <Svg width="100%" height="100%" viewBox="0 0 200 140" preserveAspectRatio="xMidYMid meet">
          <MotifDrawing motif={motif} p={p} />
        </Svg>
        {motif === 'om' ? (
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <View style={styles.omWrap}>
              <Txt style={{ fontFamily: fonts.sanskrit, fontSize: 64, lineHeight: 92, color: p.gold }} accessibilityLabel="Om">
                ॐ
              </Txt>
            </View>
          </View>
        ) : null}
      </Breathing>
    </View>
  );
}

/** Chapter artwork: the Hugging Face illustration when bundled, otherwise the vector motif. */
export function ChapterArt({
  chapter,
  motif,
  accent,
  height = 180,
  radius = 22,
  animate,
  style,
  artKey,
}: {
  chapter: number;
  motif: MotifName;
  accent: string;
  height?: number;
  radius?: number;
  animate?: boolean;
  style?: StyleProp<ViewStyle>;
  artKey?: string;
}) {
  const { c, isDark } = useTheme();
  const art = (artKey ? ART[artKey] : undefined) ?? ART[`ch${String(chapter).padStart(2, '0')}`];
  return (
    <View style={[{ height, borderRadius: radius, overflow: 'hidden', backgroundColor: c.surfaceAlt }, style]} accessibilityIgnoresInvertColors>
      {art ? (
        <Image source={art} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} cachePolicy="memory-disk" accessibilityLabel={`Illustration for chapter ${chapter}`} />
      ) : (
        <>
          <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} preserveAspectRatio="none">
            <Defs>
              <RadialGradient id={`g${chapter}`} cx="50%" cy="45%" rx="70%" ry="70%">
                <Stop offset="0" stopColor={accent} stopOpacity={isDark ? 0.42 : 0.3} />
                <Stop offset="1" stopColor={c.surfaceAlt} stopOpacity={1} />
              </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill={`url(#g${chapter})`} />
          </Svg>
          <Motif motif={motif} accent={accent} animate={animate} style={StyleSheet.absoluteFill} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  motif: { width: '100%', height: '100%' },
  omWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
