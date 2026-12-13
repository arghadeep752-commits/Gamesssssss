import React from 'react';
import { Text, type TextProps, type TextStyle } from 'react-native';
import { typeScale, useTheme, type TypeVariant } from '../theme';

type Tone = 'ink' | 'soft' | 'muted' | 'gold' | 'saffron' | 'onPrimary' | 'danger' | 'success';

export type TxtProps = TextProps & {
  v?: TypeVariant;
  tone?: Tone;
  center?: boolean;
  /** Apply the reader's text-size and line-spacing preferences. */
  reading?: boolean;
  color?: string;
};

export function Txt({ v = 'body', tone = 'ink', center, reading, color, style, ...rest }: TxtProps) {
  const { c, fontScale, lineSpacing } = useTheme();
  const base = typeScale[v];
  const toneColor: Record<Tone, string> = {
    ink: c.ink,
    soft: c.inkSoft,
    muted: c.inkMuted,
    gold: c.goldText,
    saffron: c.saffron,
    onPrimary: c.onPrimary,
    danger: c.danger,
    success: c.success,
  };
  const scaled: TextStyle = reading
    ? {
        fontSize: (base.fontSize ?? 15) * fontScale,
        lineHeight: (base.lineHeight ?? 22) * fontScale * lineSpacing,
      }
    : {};
  return (
    <Text
      maxFontSizeMultiplier={reading ? 1.6 : 1.35}
      {...rest}
      style={[base, { color: color ?? toneColor[tone] }, scaled, center && { textAlign: 'center' }, style]}
    />
  );
}
