import React, { useMemo } from 'react';
import { View } from 'react-native';
import { Button, Group, Header, IconButton, ListRow, ProgressRing, Screen, Txt, toast } from '../../components';
import { chapters } from '../../content';
import packsJson from '../../content/data/packs.json';
import { useT } from '../../i18n';
import {
  chapterAudioState,
  clearAudio,
  deletePack,
  downloadPack,
  formatBytes,
  isPackDownloaded,
  storageUsage,
  useDownloads,
  type PackInfo,
} from '../../services/downloads';
import { useOnline } from '../../services/network';
import { space, useTheme } from '../../theme';

const PACKS = packsJson as PackInfo[];

export default function Downloads() {
  const { c } = useTheme();
  const t = useT();
  const online = useOnline();
  const version = useDownloads((s) => s.version);
  const progress = useDownloads((s) => s.progress);
  const usage = useMemo(() => storageUsage(), [version]);
  const audioChapters = useMemo(() => chapters.filter((ch) => chapterAudioState(ch.id).downloaded > 0).length, [version]);

  return (
    <Screen scroll>
      <Header title={t('set.downloads')} />
      <View style={{ gap: space.xl, marginTop: space.sm }}>
        <View style={{ gap: 4 }}>
          <Txt v="title2">{t('set.storageUsed', { size: formatBytes(usage.audio + usage.packs) })}</Txt>
          <Txt v="caption" tone="muted">{`Audio ${formatBytes(usage.audio)} · ${audioChapters} chapters · Commentaries ${formatBytes(usage.packs)}`}</Txt>
          <Txt v="caption" tone="muted">
            The 700 verses, translations and lessons are built into the app and always work offline.
          </Txt>
        </View>

        <Group title={t('verse.classicalCommentaries')}>
          {PACKS.map((p) => {
            const have = isPackDownloaded(p);
            const pr = progress[p.id];
            return (
              <ListRow
                key={p.id}
                title={p.author}
                subtitle={`${p.era} · ${p.verses} ${t('common.verses')} · ${formatBytes(p.bytes)}`}
                right={
                  pr !== undefined ? (
                    <ProgressRing value={pr} size={30} stroke={2.5} />
                  ) : (
                    <IconButton
                      name={have ? 'trash' : 'download'}
                      label={have ? t('common.remove') : t('common.download')}
                      color={have ? c.inkMuted : c.goldText}
                      onPress={() => {
                        if (have) {
                          deletePack(p);
                          return;
                        }
                        if (online === false) {
                          toast(t('common.networkError'), 'wifiOff');
                          return;
                        }
                        downloadPack(p).then(
                          () => toast(t('common.downloaded'), 'download'),
                          () => toast(t('common.networkError'), 'alert'),
                        );
                      }}
                    />
                  )
                }
              />
            );
          })}
        </Group>

        <Button
          title={t('set.clearCache')}
          kind="secondary"
          icon="trash"
          disabled={usage.audio === 0}
          onPress={() => {
            clearAudio();
            toast(t('common.done'), 'trash');
          }}
        />
      </View>
    </Screen>
  );
}
