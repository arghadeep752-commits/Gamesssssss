import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTheme } from '../theme';

// Gitazen's own line icon set, drawn on a 24px grid with a 1.6px stroke.
const PATHS = {
  home: ['M5 20.5V11.5a7 7 0 0 1 14 0v9', 'M3 20.5h18', 'M12 4.5V2.8', 'M10 20.5v-3.8a2 2 0 0 1 4 0v3.8'],
  read: ['M12 6.6C10.4 5.3 8.1 4.6 4 4.6v13.3c4.1 0 6.4.7 8 2 1.6-1.3 3.9-2 8-2V4.6c-4.1 0-6.4.7-8 2z', 'M12 6.6v13.3'],
  experience: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M10.2 8.6v6.8l5.4-3.4z'],
  listen: ['M4 14.5v-2.5a8 8 0 0 1 16 0v2.5', 'M4 14.5h2.4a1 1 0 0 1 1 1v3.7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z', 'M20 14.5h-2.4a1 1 0 0 0-1 1v3.7a1 1 0 0 0 1 1H19a1 1 0 0 0 1-1z'],
  library: ['M5 4h3v16H5z', 'M10.5 4h3v16h-3z', 'M15.6 5.2l2.9-.7 3.4 14.7-2.9.7z'],
  search: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M20 20l-4-4'],
  bookmark: ['M7 3.5h10a1 1 0 0 1 1 1V21l-6-4.2L6 21V4.5a1 1 0 0 1 1-1z'],
  share: ['M12 3.5v11.5', 'M8 7.5l4-4 4 4', 'M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6'],
  copy: ['M8.5 8.5h11v12h-11z', 'M5 16V5a1 1 0 0 1 1-1h10'],
  next: ['M6 6.5l8.5 5.5L6 17.5z', 'M17.5 6v12'],
  prev: ['M18 6.5L9.5 12l8.5 5.5z', 'M6.5 6v12'],
  back10: ['M4.5 12a7.5 7.5 0 1 0 2.2-5.3', 'M4.5 4.2v4h4'],
  fwd10: ['M19.5 12a7.5 7.5 0 1 1-2.2-5.3', 'M19.5 4.2v4h-4'],
  chevronLeft: ['M15 5l-7 7 7 7'],
  chevronRight: ['M9 5l7 7-7 7'],
  chevronDown: ['M5 9l7 7 7-7'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  settings: ['M4 7h9', 'M17 7h3', 'M4 17h3', 'M11 17h9', 'M15 9.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z', 'M9 19.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z'],
  user: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4.5 20.5a7.5 7.5 0 0 1 15 0'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  plus: ['M12 5v14', 'M5 12h14'],
  download: ['M12 4v11', 'M7.5 10.5L12 15l4.5-4.5', 'M5 20h14'],
  trash: ['M5 7h14', 'M10 7V5h4v2', 'M7 7l1 13h8l1-13'],
  note: ['M4 20h4L19 9l-4-4L4 16z', 'M13.5 6.5l4 4'],
  moon: ['M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z'],
  sun: ['M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M12 2.5v2', 'M12 19.5v2', 'M2.5 12h2', 'M19.5 12h2', 'M5.3 5.3l1.4 1.4', 'M17.3 17.3l1.4 1.4', 'M5.3 18.7l1.4-1.4', 'M17.3 6.7l1.4-1.4'],
  timer: ['M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M12 9v4l2.5 1.5', 'M10 2.5h4'],
  speed: ['M4.5 17.5a8 8 0 1 1 15 0', 'M12 13.5l3.6-4'],
  subtitles: ['M3.5 5.5h17v13h-17z', 'M7 12.5h4', 'M13 12.5h4', 'M7 15.5h10'],
  globe: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M3 12h18', 'M12 3c2.4 2.5 3.7 5.5 3.7 9s-1.3 6.5-3.7 9c-2.4-2.5-3.7-5.5-3.7-9S9.6 5.5 12 3z'],
  focus: ['M4 9V5h4', 'M20 9V5h-4', 'M4 15v4h4', 'M20 15v4h-4'],
  textSize: ['M3.5 18.5l4.5-12 4.5 12', 'M5.2 14.2h5.6', 'M14.5 18.5l3-7.5 3 7.5', 'M15.4 16.2h4.2'],
  refresh: ['M20 12a8 8 0 1 1-2.3-5.7', 'M20 4v4h-4'],
  mail: ['M3.5 6.5h17v11h-17z', 'M4 7l8 6 8-6'],
  lock: ['M6 11h12v9H6z', 'M8.5 11V8a3.5 3.5 0 0 1 7 0v3'],
  eye: ['M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
  eyeOff: ['M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M4 4l16 16'],
  info: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 11v5', 'M12 8h.01'],
  heart: ['M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z'],
  sparkle: ['M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z'],
  wifiOff: ['M3 3l18 18', 'M8.5 16.5a5 5 0 0 1 7 0', 'M5 12.8a10 10 0 0 1 4.6-2.5', 'M19 12.8a10 10 0 0 0-3-2.1', 'M12 20h.01'],
  alert: ['M12 4l9 16H3z', 'M12 10v4', 'M12 17h.01'],
  history: ['M4 12a8 8 0 1 0 2.3-5.7', 'M4 4v4h4', 'M12 8v4l3 2'],
  layers: ['M12 4l9 5-9 5-9-5z', 'M3 14l9 5 9-5'],
  volume: ['M5 9.5h3l4-4v13l-4-4H5z', 'M16 9a4 4 0 0 1 0 6'],
  logout: ['M10 5H5v14h5', 'M14 8l4 4-4 4', 'M18 12H9'],
  quote: ['M6 17c-1.5-1.5-2-3-2-5 0-3 2-5.5 5-6.5l.6 1.4C8 7.6 7 9 7 10.5h2.5V17z', 'M15 17c-1.5-1.5-2-3-2-5 0-3 2-5.5 5-6.5l.6 1.4C17 7.6 16 9 16 10.5h2.5V17z'],
  image: ['M4 5h16v14H4z', 'M4 16l5-5 4 4 3-3 4 4', 'M15.5 9.5h.01'],
} as const;

const FILLED = { play: 'M8 5.3v13.4L18.8 12z', pause: 'M7 5h3.2v14H7zM13.8 5H17v14h-3.2z', bookmarkFill: 'M7 3.5h10a1 1 0 0 1 1 1V21l-6-4.2L6 21V4.5a1 1 0 0 1 1-1z', heartFill: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z' } as const;

export type IconName = keyof typeof PATHS | keyof typeof FILLED;

export function Icon({ name, size = 22, color, strokeWidth = 1.6 }: { name: IconName; size?: number; color?: string; strokeWidth?: number }) {
  const { c } = useTheme();
  const col = color ?? c.ink;
  if (name in FILLED) {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path d={FILLED[name as keyof typeof FILLED]} fill={col} />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {PATHS[name as keyof typeof PATHS].map((d, i) => (
        <Path key={i} d={d} stroke={col} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </Svg>
  );
}

/** The official multicolour Google "G", as required on Google sign-in buttons. */
export function GoogleMark({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <Path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <Path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <Path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </Svg>
  );
}

/** Small gold dot used as a quiet separator. */
export function Dot({ size = 4, color }: { size?: number; color?: string }) {
  const { c } = useTheme();
  return (
    <Svg width={size} height={size}>
      <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={color ?? c.gold} />
    </Svg>
  );
}
