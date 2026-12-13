import React, { forwardRef, useState } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { fonts, radius, useTheme } from '../theme';
import { Icon, type IconName } from './Icon';
import { Tap } from './Tap';
import { Txt } from './Txt';

type FieldProps = TextInputProps & {
  label: string;
  error?: string | null;
  icon?: IconName;
  secure?: boolean;
  showLabel?: string;
  hideLabel?: string;
};

export const Field = forwardRef<TextInput, FieldProps>(function Field(
  { label, error, icon, secure, showLabel = 'Show password', hideLabel = 'Hide password', style, onFocus, onBlur, ...rest },
  ref,
) {
  const { c } = useTheme();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);
  const borderColor = error ? c.danger : focused ? c.gold : c.line;
  return (
    <View style={styles.wrap}>
      <Txt v="caption" tone="soft" style={styles.label}>
        {label}
      </Txt>
      <View style={[styles.box, { borderColor, backgroundColor: c.surface }]}>
        {icon ? <Icon name={icon} size={19} color={focused ? c.goldText : c.inkMuted} /> : null}
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          placeholderTextColor={c.inkMuted}
          selectionColor={c.gold}
          secureTextEntry={secure && hidden}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, { color: c.ink }, style]}
          {...rest}
        />
        {secure ? (
          <Tap onPress={() => setHidden((h) => !h)} label={hidden ? showLabel : hideLabel} shrink={0.9} style={styles.eye}>
            <Icon name={hidden ? 'eye' : 'eyeOff'} size={20} color={c.inkMuted} />
          </Tap>
        ) : null}
      </View>
      {error ? (
        <Txt v="caption" tone="danger" style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Txt>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  label: { marginLeft: 4 },
  box: {
    minHeight: 54,
    borderWidth: 1.2,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  input: { flex: 1, fontFamily: fonts.ui, fontSize: 16, paddingVertical: 12 },
  eye: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  error: { marginLeft: 4 },
});
