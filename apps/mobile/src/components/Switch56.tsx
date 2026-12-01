import { Pressable, View } from 'react-native';
import { colors, themedStyles } from '../theme/colors';
import { MIN_TOUCH } from '../theme/spacing';
import { Text } from './Text';
import { useTheme } from '../theme/useTheme';

interface Props {
  value: boolean;
  onValueChange: (v: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}

/** A labelled switch whose whole row is at least 56dp tall (design.md 6.3 critical toggle). */
export function Switch56({ value, onValueChange, label, hint, disabled }: Props) {
  useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      style={[styles.row, disabled && { opacity: 0.5 }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="titleMedium">{label}</Text>
        {hint ? <Text variant="caption">{hint}</Text> : null}
      </View>
      <View
        style={[
          styles.track,
          {
            backgroundColor: value ? colors.primary : colors.surfaceVariant,
            borderColor: value ? colors.primary : colors.outline,
          },
        ]}
      >
        <View
          style={[
            styles.thumb,
            {
              alignSelf: value ? 'flex-end' : 'flex-start',
              backgroundColor: value ? colors.onPrimary : colors.onSurfaceVariant,
            },
          ]}
        />
      </View>
    </Pressable>
  );
}

const styles = themedStyles(() => ({
  row: { minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: 12 },
  track: {
    width: 64,
    height: 36,
    borderRadius: 18,
    padding: 3,
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  thumb: { width: 26, height: 26, borderRadius: 13 },
}));
