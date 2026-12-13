import * as Linking from 'expo-linking';
import React from 'react';
import { View } from 'react-native';
import { Button, Header, Screen, Txt } from '../../components';
import { SUPPORT_URL } from '../../content/legal';
import { useT } from '../../i18n';
import { space } from '../../theme';

const FAQ: [string, string][] = [
  ['Does Gitazen work offline?', 'Yes. All 700 verses, both English translations, the Hindi translation, word meanings, search and the lessons are built in. Recitation audio and classical commentaries can be downloaded for offline use.'],
  ['Why is a verse numbered 13.0?', 'Some manuscripts open chapter 13 with a question from Arjuna. Gitazen shows it, but follows the standard count of 700 verses, in which chapter 13 begins with "idaṃ śarīraṃ kaunteya".'],
  ['Who is reciting the verses?', 'The recitations come from The Gita Initiative’s open dataset, which does not name the reciter. Narrations marked "AI voice" are generated speech used only for explanations.'],
  ['Why don’t I see my language?', 'We show a scripture translation only when a published or reviewed translation exists. The app language and more translations are being added; the original Sanskrit is always available.'],
  ['How do I move my library to a new phone?', 'Create an account or sign in. Bookmarks, collections, notes and progress sync automatically.'],
  ['I found a mistake in a text.', 'Please report it with the verse number using the button below.'],
];

export default function Help() {
  const t = useT();
  return (
    <Screen scroll>
      <Header title={t('set.help')} />
      <View style={{ gap: space.lg, marginTop: space.md }}>
        {FAQ.map(([q, a]) => (
          <View key={q} style={{ gap: 4 }}>
            <Txt v="heading">{q}</Txt>
            <Txt v="body" tone="soft">
              {a}
            </Txt>
          </View>
        ))}
        <Button title="Report a problem" icon="mail" onPress={() => void Linking.openURL(SUPPORT_URL)} />
      </View>
    </Screen>
  );
}
