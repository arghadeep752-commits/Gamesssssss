export type ThemeName = 'light' | 'dark';

export type Palette = {
  name: ThemeName;
  bg: string;
  bgElevated: string;
  surface: string;
  surfaceAlt: string;
  ink: string;
  inkSoft: string;
  inkMuted: string;
  line: string;
  lineStrong: string;
  gold: string;
  goldText: string;
  goldSoft: string;
  saffron: string;
  saffronSoft: string;
  primary: string;
  onPrimary: string;
  danger: string;
  success: string;
  overlay: string;
  shadow: string;
  tabBar: string;
};

export const light: Palette = {
  name: 'light',
  bg: '#F7F1E6',
  bgElevated: '#FBF7EF',
  surface: '#FFFCF6',
  surfaceAlt: '#F0E7D6',
  ink: '#26221C',
  inkSoft: '#5B5245',
  inkMuted: '#877D6C',
  line: '#E6DAC5',
  lineStrong: '#D4C3A4',
  gold: '#A8813A',
  goldText: '#86662A',
  goldSoft: 'rgba(168,129,58,0.12)',
  saffron: '#BF6A2E',
  saffronSoft: 'rgba(191,106,46,0.10)',
  primary: '#14213D',
  onPrimary: '#F7F1E6',
  danger: '#A93D35',
  success: '#3C7A57',
  overlay: 'rgba(20,18,14,0.45)',
  shadow: '#5B4A2A',
  tabBar: 'rgba(251,247,239,0.97)',
};

export const dark: Palette = {
  name: 'dark',
  bg: '#0B1424',
  bgElevated: '#0F1A2E',
  surface: '#121F36',
  surfaceAlt: '#182742',
  ink: '#F2EADB',
  inkSoft: '#CBC2B1',
  inkMuted: '#8F8878',
  line: '#22314D',
  lineStrong: '#31436A',
  gold: '#C9A45C',
  goldText: '#D9BA7A',
  goldSoft: 'rgba(201,164,92,0.14)',
  saffron: '#D98A4B',
  saffronSoft: 'rgba(217,138,75,0.14)',
  primary: '#C9A45C',
  onPrimary: '#0B1424',
  danger: '#E2796E',
  success: '#71BF8F',
  overlay: 'rgba(3,6,12,0.6)',
  shadow: '#000000',
  tabBar: 'rgba(15,26,46,0.97)',
};

export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;
export const radius = { sm: 8, md: 12, lg: 18, xl: 28, pill: 999 } as const;
