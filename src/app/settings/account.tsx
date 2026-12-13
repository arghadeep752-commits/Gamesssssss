import { File } from 'expo-file-system';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { Button, Field, Header, Icon, Screen, Tap, Txt, toast } from '../../components';
import { useSession } from '../../features/auth/SessionProvider';
import { useT } from '../../i18n';
import { deleteAccount } from '../../services/auth';
import { supabase } from '../../services/supabase';
import { radius, space, useTheme } from '../../theme';

export default function Account() {
  const { c } = useTheme();
  const t = useT();
  const { user, profile, refreshProfile } = useSession();
  const [name, setName] = useState(profile?.full_name ?? '');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (!user) {
    return (
      <Screen>
        <Header title={t('set.profile')} />
        <Button title={t('common.signIn')} onPress={() => router.replace('/sign-in')} />
      </Screen>
    );
  }

  const saveName = async () => {
    const clean = name.trim().slice(0, 80);
    if (!clean) return;
    setSaving(true);
    const { error } = await supabase.from('profiles').update({ full_name: clean }).eq('id', user.id);
    setSaving(false);
    if (error) toast(t('common.networkError'), 'alert');
    else {
      await refreshProfile();
      toast(t('common.saved'));
    }
  };

  const changePhoto = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.6 });
    if (res.canceled || !res.assets[0]) return;
    setUploading(true);
    try {
      const asset = res.assets[0];
      const bytes = await new File(asset.uri).bytes();
      const type = asset.mimeType === 'image/png' ? 'image/png' : 'image/jpeg';
      const path = `${user.id}/avatar-${Date.now()}.${type === 'image/png' ? 'png' : 'jpg'}`;
      const { error } = await supabase.storage.from('avatars').upload(path, bytes, { contentType: type, upsert: true });
      if (error) throw error;
      const url = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
      const { error: upErr } = await supabase.from('profiles').update({ avatar_url: url }).eq('id', user.id);
      if (upErr) throw upErr;
      await refreshProfile();
      toast(t('common.saved'));
    } catch {
      toast(t('common.networkError'), 'alert');
    } finally {
      setUploading(false);
    }
  };

  const confirmDelete = () =>
    Alert.alert(t('set.deleteTitle'), t('set.deleteBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('set.deleteConfirm'),
        style: 'destructive',
        onPress: async () => {
          setDeleting(true);
          try {
            await deleteAccount();
            toast(t('set.deleted'));
            router.replace('/(tabs)');
          } catch {
            toast(t('common.networkError'), 'alert');
          } finally {
            setDeleting(false);
          }
        },
      },
    ]);

  return (
    <Screen scroll>
      <Header title={t('set.profile')} />
      <View style={{ gap: space.xl, marginTop: space.md }}>
        <View style={styles.center}>
          <View style={[styles.avatar, { borderColor: c.lineStrong, backgroundColor: c.surface }]}>
            {profile?.avatar_url ? <Image source={{ uri: profile.avatar_url }} style={styles.avatar} contentFit="cover" /> : <Icon name="user" size={36} color={c.goldText} />}
          </View>
          <Tap onPress={changePhoto} label={t('set.changePhoto')} style={{ paddingVertical: 8 }}>
            <Txt v="bodyStrong" tone="gold">
              {uploading ? t('common.loading') : t('set.changePhoto')}
            </Txt>
          </Tap>
          <Txt v="caption" tone="muted">
            {user.email}
          </Txt>
        </View>
        <Field label={t('auth.fullName')} icon="user" value={name} onChangeText={setName} maxLength={80} autoCapitalize="words" />
        <Button title={t('common.save')} onPress={saveName} loading={saving} disabled={!name.trim() || name.trim() === profile?.full_name} />
        <Button title={t('auth.setPassword')} kind="secondary" icon="lock" onPress={() => router.push('/reset-password')} />
        <View style={[styles.danger, { borderColor: c.danger }]}>
          <Txt v="bodyStrong" tone="danger">
            {t('set.deleteAccount')}
          </Txt>
          <Txt v="caption" tone="soft">
            {t('set.deleteBody')}
          </Txt>
          <Button title={t('set.deleteConfirm')} kind="danger" compact onPress={confirmDelete} loading={deleting} />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', gap: 4 },
  avatar: { width: 96, height: 96, borderRadius: 48, borderWidth: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  danger: { borderWidth: 1, borderRadius: radius.lg, padding: space.lg, gap: space.sm, marginTop: space.lg },
});
