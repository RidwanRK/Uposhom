import { Pressable, View } from 'react-native';
import { colors, themedStyles } from '../theme/colors';
import { MIN_TOUCH, radius } from '../theme/spacing';
import { useTheme } from '../theme/useTheme';
import { Text } from './Text';

interface Props<T extends string> {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  /** Kept for screens that sat on a coloured panel; the control now looks the same everywhere. */
  tone?: 'light' | 'onDark';
}

/** Segmented pill control (meal relation, Vault segments, language). Each option is 48dp tall. */
export function Segmented<T extends string>({ options, value, onChange }: Props<T>) {
  useTheme();
  return (
    <View style={styles.track} accessibilityRole="tablist">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            style={[styles.seg, selected && styles.on]}
          >
            <Text
              variant="bodyMedium"
              style={{
                color: selected ? colors.onPrimary : colors.onSurface,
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

const styles = themedStyles(() => ({
  track: {
    flexDirection: 'row',
    borderRadius: radius.pill,
    padding: 4,
    gap: 4,
    backgroundColor: colors.surfaceVariant,
    borderWidth: 1,
    borderColor: colors.outlineSoft,
  },
  seg: {
    flex: 1,
    minHeight: MIN_TOUCH - 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  on: { backgroundColor: colors.primary },
}));
