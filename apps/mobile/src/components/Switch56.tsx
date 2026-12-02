import { Pressable, View } from 'react-native';
import { colors } from '../theme/colors';
import { MIN_TOUCH } from '../theme/spacing';
import { Text } from './Text';
import { Switch } from './ui/switch';

interface Props {
  value: boolean;
  onValueChange: (v: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}

/**
 * A labelled switch (gluestack-ui Switch, large) whose whole row is at least 56dp tall and tappable,
 * not only the small switch itself (design.md 6.3 critical toggle).
 */
export function Switch56({ value, onValueChange, label, hint, disabled }: Props) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      style={{
        minHeight: MIN_TOUCH,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 4,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="titleMedium">{label}</Text>
        {hint ? <Text variant="caption">{hint}</Text> : null}
      </View>
      {/* The row is the control for screen readers; the switch is only its picture. */}
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Switch
          size="lg"
          value={value}
          onValueChange={onValueChange}
          isDisabled={disabled}
          trackColor={{ false: colors.outline, true: colors.primary }}
          thumbColor={colors.surface}
          ios_backgroundColor={colors.outline}
        />
      </View>
    </Pressable>
  );
}
