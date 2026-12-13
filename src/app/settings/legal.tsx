import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { Header, Screen, Txt } from '../../components';
import { PRIVACY, TERMS } from '../../content/legal';
import { useT } from '../../i18n';
import { space } from '../../theme';

export default function Legal() {
  const t = useT();
  const { doc } = useLocalSearchParams<{ doc?: string }>();
  const privacy = doc !== 'terms';
  return (
    <Screen scroll>
      <Header title={privacy ? t('set.privacy') : t('set.terms')} />
      <Txt v="reading" style={{ fontSize: 15, lineHeight: 25, marginTop: space.md }} selectable>
        {privacy ? PRIVACY : TERMS}
      </Txt>
    </Screen>
  );
}
