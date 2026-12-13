// Everything static lives in app.json. This file adds values that differ per build:
// the Android versionCode (CI run number), the Expo/EAS project link, and the public
// Supabase endpoint. The Supabase publishable key is designed to ship inside apps;
// row-level security on every table is what protects user data.
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://sfiwtrkmyzewdthdztbv.supabase.co';
const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY || 'sb_publishable_dXVlaL6oI3JFwDmP-P_hFw_sjAxq4rV';
const MEDIA_BASE =
  process.env.EXPO_PUBLIC_MEDIA_BASE || 'https://github.com/arghadeep752-commits/Gamesssssss/releases/download';

module.exports = ({ config }) => {
  const easProjectId = process.env.EAS_PROJECT_ID || config.extra?.eas?.projectId;
  const owner = process.env.EXPO_OWNER || config.owner;
  return {
    ...config,
    ...(owner ? { owner } : {}),
    android: {
      ...config.android,
      versionCode: Number(process.env.VERSION_CODE) || config.android.versionCode,
    },
    extra: {
      ...config.extra,
      supabaseUrl: SUPABASE_URL,
      supabaseKey: SUPABASE_KEY,
      mediaBase: MEDIA_BASE,
      buildNumber: process.env.VERSION_CODE || 'dev',
      ...(easProjectId ? { eas: { projectId: easProjectId } } : {}),
    },
  };
};
