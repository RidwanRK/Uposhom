import { StyleSheet, View } from 'react-native';
import { colors } from '../theme/colors';
import { MIN_TOUCH, elevation, radius } from '../theme/spacing';
import { Text } from './Text';
import { Pressable } from './ui/pressable';

interface Props<T extends string> {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  /** 'onDark' sits on a green panel: frosted track, white pill for the chosen option. */
  tone?: 'light' | 'onDark';
}

/** Segmented pill control (meal relation, Vault segments, language). Each option is 56dp tall. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  tone = 'light',
}: Props<T>) {
  const dark = tone === 'onDark';
  return (
    <View style={[styles.track, dark && styles.trackDark]} accessibilityRole="tablist">
      {options.map((o) => {
        const selected = o.value === value;
        const fg = selected
          ? dark
            ? colors.primary
            : colors.onPrimary
          : dark
            ? colors.onPrimary
            : colors.onSurface;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            style={[
              styles.seg,
              selected && (dark ? styles.onDark : styles.on),
              selected && elevation.card,
            ]}
          >
            <Text
              variant="bodyMedium"
              style={{
                color: fg,
                textAlign: 'center',
                fontWeight: selected ? '700' : '500',
              }}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    borderRadius: radius.pill,
    padding: 4,
    gap: 4,
    backgroundColor: colors.surfaceVariant,
  },
  trackDark: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  seg: {
    flex: 1,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  on: { backgroundColor: colors.primary },
  onDark: { backgroundColor: colors.surface },
});
