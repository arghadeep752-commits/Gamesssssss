import { router } from 'expo-router';
import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Icon, Tap, Txt } from '../../components';
import { bodyLines, type Verse } from '../../content';
import { fonts, space, useTheme } from '../../theme';
import { usePreferredTranslation } from './useTranslation';

/** A verse in a list: number, first Sanskrit line and the start of the translation. */
export const VerseRow = memo(function VerseRow({ verse, read, snippet, showChapter }: { verse: Verse; read?: boolean; snippet?: string; showChapter?: boolean }) {
  const { c } = useTheme();
  const tr = usePreferredTranslation(verse);
  const first = bodyLines(verse, 'sa')[0] ?? '';
  return (
    <Tap onPress={() => router.push(`/verse/${verse.id}`)} label={`Verse ${verse.id}`} shrink={0.99} style={styles.row}>
      <View style={[styles.num, { borderColor: read ? c.gold : c.line, backgroundColor: read ? c.goldSoft : 'transparent' }]}>
        <Txt style={{ fontFamily: fonts.display, fontSize: showChapter ? 15 : 18, color: read ? c.goldText : c.inkSoft }}>{showChapter ? verse.id : verse.v}</Txt>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt v="body" numberOfLines={1} style={{ fontFamily: fonts.sanskrit, fontSize: 17, lineHeight: 28 }}>
          {first.replace(/\s*[।॥]\s*$/, '')}
        </Txt>
        <Txt v="caption" tone="muted" numberOfLines={2}>
          {snippet ?? tr.text}
        </Txt>
      </View>
      {verse.extra ? <Icon name="info" size={16} color={c.inkMuted} /> : null}
    </Tap>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
  num: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
