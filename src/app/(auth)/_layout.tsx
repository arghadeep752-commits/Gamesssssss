import { Stack } from 'expo-router';
import React from 'react';
import { useTheme } from '../../theme';

export default function AuthLayout() {
  const { c, reduceMotion } = useTheme();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: reduceMotion ? 'fade' : 'slide_from_right' }} />;
}
