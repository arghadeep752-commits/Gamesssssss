import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { Share, type View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { bodyLines, type Verse } from '../content';

export function verseText(v: Verse, translation: string, translator: string): string {
  return [
    bodyLines(v, 'sa').join('\n'),
    '',
    bodyLines(v, 'tr').join('\n'),
    '',
    `“${translation}”`,
    `— Bhagavad Gita ${v.id} · ${translator}`,
    '',
    'Shared from Gitazen',
  ].join('\n');
}

export async function shareText(text: string): Promise<void> {
  await Share.share({ message: text });
}

export async function copyText(text: string): Promise<void> {
  await Clipboard.setStringAsync(text);
}

/** Captures a rendered verse card and opens the system share sheet with the PNG. */
export async function shareViewAsImage(ref: React.RefObject<View | null>, title: string): Promise<boolean> {
  if (!ref.current) return false;
  const uri = await captureRef(ref, { format: 'png', quality: 1, result: 'tmpfile' });
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: title });
  return true;
}
