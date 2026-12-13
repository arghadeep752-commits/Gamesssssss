import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Group, Header, Icon, ListRow, Screen, Segmented, Tap, Txt, toast } from '../../components';
import { displayName, useSession } from '../../features/auth/SessionProvider';
import { useT } from '../../i18n';
import { languageByCode } from '../../i18n/languages';
import { signOut } from '../../services/auth';
import { usePrefs, type ThemePref } from '../../store/prefs';
import { fonts, space, useTheme } from '../../theme';

export default function Settings() {
  const { c } = useTheme();
  const t = useT();
  const prefs = usePrefs();
  const { user, profile } = useSession();
  const name = displayName(profile, user);
  const version = Constants.expoConfig?.version ?? '1.0.0';
  const build = (Constants.expoConfig?.extra as { buildNumber?: string } | undefined)?.buildNumber ?? 'dev';

  return (
    <Screen scroll edges={['top']}>
      <Header title={t('set.title')} />
      <View style={{ gap: space.xl, marginTop: space.sm }}>
        <Tap onPress={() => router.push(user ? '/settings/account' : '/sign-in')} label={t('set.profile')} style={[styles.profile, { backgroundColor: c.surface, borderColor: c.line }]}>
          <View style={[styles.avatar, { borderColor: c.lineStrong }]}>
            {profile?.avatar_url ? (
              <Image source={{ uri: profile.avatar_url }} style={styles.avatar} contentFit="cover" />
            ) : user && name ? (
              <Txt style={{ fontFamily: fonts.display, fontSize: 26, color: c.goldText }}>{name[0]?.toUpperCase()}</Txt>
            ) : (
              <Icon name="user" size={24} color={c.goldText} />
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Txt v="title3">{user ? profile?.full_name || name || user.email : t('common.guest')}</Txt>
            <Txt v="caption" tone="muted" numberOfLines={1}>
              {user ? t('set.signedInAs', { email: user.email ?? '' }) : t('set.guestMode')}
            </Txt>
          </View>
          <Txt v="bodyStrong" tone="gold">
            {user ? t('common.edit') : t('common.signIn')}
          </Txt>
        </Tap>

        <View style={{ gap: space.sm }}>
          <Txt v="overline" tone="muted" style={{ marginLeft: 4 }}>
            {t('set.theme')}
          </Txt>
          <Segmented<ThemePref>
            value={prefs.theme}
            onChange={(v) => prefs.set({ theme: v })}
            options={[
              { value: 'system', label: t('set.themeSystem') },
              { value: 'light', label: t('set.themeLight') },
              { value: 'dark', label: t('set.themeDark') },
            ]}
          />
        </View>

        <Group>
          <ListRow icon="globe" title={t('set.language')} subtitle={`${languageByCode(prefs.uiLanguage)?.native ?? 'English'} · ${prefs.contentLanguage === 'hi' ? 'हिन्दी' : 'English'}`} onPress={() => router.push('/settings/language')} />
          <ListRow icon="read" title={t('set.reading')} onPress={() => router.push('/settings/reading')} />
          <ListRow icon="listen" title={t('set.audio')} onPress={() => router.push('/settings/audio')} />
          <ListRow icon="sun" title={t('set.notifications')} value={prefs.reminders.enabled ? t('common.on') : t('common.off')} onPress={() => router.push('/settings/notifications')} />
          <ListRow icon="download" title={t('set.downloads')} onPress={() => router.push('/settings/downloads')} />
        </Group>

        <Group>
          <ListRow icon="info" title={t('set.sources')} onPress={() => router.push('/settings/sources')} />
          <ListRow icon="lock" title={t('set.privacy')} onPress={() => router.push({ pathname: '/settings/legal', params: { doc: 'privacy' } })} />
          <ListRow icon="note" title={t('set.terms')} onPress={() => router.push({ pathname: '/settings/legal', params: { doc: 'terms' } })} />
          <ListRow icon="mail" title={t('set.help')} onPress={() => router.push('/settings/help')} />
          <ListRow icon="sparkle" title={t('set.about')} onPress={() => router.push('/settings/about')} />
        </Group>

        {user ? (
          <Group>
            <ListRow
              icon="logout"
              title={t('common.signOut')}
              chevron={false}
              onPress={async () => {
                await signOut();
                toast(t('common.signOut'), 'logout');
                router.replace('/(tabs)');
              }}
            />
            <ListRow icon="trash" title={t('set.deleteAccount')} danger onPress={() => router.push('/settings/account')} />
          </Group>
        ) : null}

        <Txt v="caption" tone="muted" center>
          {`Gitazen · ${t('set.version', { v: `${version} (${build})` })}`}
        </Txt>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth },
  avatar: { width: 56, height: 56, borderRadius: 28, borderWidth: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
