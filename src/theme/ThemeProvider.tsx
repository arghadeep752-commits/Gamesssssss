import React, { createContext, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { usePrefs } from '../store/prefs';
import { dark, light, type Palette } from './palette';

type ThemeContext = {
  c: Palette;
  isDark: boolean;
  /** Multiplier for reading text, from Settings → Reading. */
  fontScale: number;
  lineSpacing: number;
  /** True when animations should be minimal (system setting or user preference). */
  reduceMotion: boolean;
};

const Ctx = createContext<ThemeContext>({ c: light, isDark: false, fontScale: 1, lineSpacing: 1, reduceMotion: false });

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const theme = usePrefs((s) => s.theme);
  const fontScale = usePrefs((s) => s.fontScale);
  const lineSpacing = usePrefs((s) => s.lineSpacing);
  const motion = usePrefs((s) => s.motion);
  const systemReduced = useReducedMotion();
  const isDark = theme === 'dark' || (theme === 'system' && system === 'dark');
  const value = useMemo<ThemeContext>(
    () => ({
      c: isDark ? dark : light,
      isDark,
      fontScale,
      lineSpacing,
      reduceMotion: motion === 'reduce' || (motion === 'system' && systemReduced),
    }),
    [isDark, fontScale, lineSpacing, motion, systemReduced],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme(): ThemeContext {
  return useContext(Ctx);
}
