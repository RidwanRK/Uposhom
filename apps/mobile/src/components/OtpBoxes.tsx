import { useRef, type ComponentRef } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { colors } from '../theme/colors';
import { fonts } from '../theme/typography';
import { radius } from '../theme/spacing';
import { toBn } from '../utils/bangla';
import { OTP_LENGTH, cleanOtp } from '../utils/otp';
import { Text } from './Text';

interface Props {
  value: string;
  onChange: (otp: string) => void;
  /** Read aloud by screen readers. */
  label: string;
  error?: string | null;
  autoFocus?: boolean;
  /** How many digits: the SMS code's (5) by default, EMAIL_OTP_LENGTH (6) for emailed codes. */
  length?: number;
}

/**
 * One box per digit (`length` of them), over a single hidden input, so the keyboard, paste and
 * one-time-code autofill all work as usual. Tapping any box opens the keyboard. Digits are shown
 * in Bangla; the value stays Latin for the server.
 */
export function OtpBoxes({ value, onChange, label, error, autoFocus, length = OTP_LENGTH }: Props) {
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const boxes = Array.from({ length }, (_, i) => value[i] ?? '');
  const active = Math.min(value.length, length - 1);
  // Six boxes must still fit a 360dp-wide phone.
  const boxWidth = length > 5 ? 48 : 56;

  return (
    <View style={{ gap: 8 }}>
      <Pressable
        accessibilityRole="none"
        onPress={() => input.current?.focus()}
        style={styles.row}
        importantForAccessibility="no-hide-descendants"
      >
        {boxes.map((d, i) => (
          <View
            key={i}
            style={[
              styles.box,
              { width: boxWidth },
              d ? styles.filled : null,
              i === active && value.length < length ? styles.current : null,
              error ? styles.errorBox : null,
            ]}
          >
            <Text variant="headlineLarge" color="onSurface" style={styles.digit}>
              {d ? toBn(d) : ''}
            </Text>
          </View>
        ))}
      </Pressable>
      <TextInput
        ref={input}
        accessibilityLabel={label}
        value={value}
        onChangeText={(v) => onChange(cleanOtp(v, length))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={length}
        autoFocus={autoFocus}
        caretHidden
        style={styles.hidden}
      />
      {error ? (
        <Text
          variant="bodyMedium"
          style={{ color: colors.emergency, textAlign: 'center' }}
          accessibilityLiveRegion="polite"
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', gap: 10 },
  box: {
    width: 56,
    height: 66,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceContainerLowest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filled: { borderColor: colors.primary, backgroundColor: colors.tintMint },
  current: { borderColor: colors.primary, borderWidth: 2.5, backgroundColor: colors.surface },
  errorBox: { borderColor: colors.emergency },
  digit: { fontFamily: fonts.monoBold, textAlign: 'center', fontVariant: ['tabular-nums'] },
  // Off screen but still focusable, so the system keyboard and SMS autofill target it.
  hidden: { position: 'absolute', opacity: 0, height: 1, width: 1 },
});
