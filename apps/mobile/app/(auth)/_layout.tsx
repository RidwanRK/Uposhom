import { Stack } from 'expo-router';
import { colors } from '../../src/theme/colors';
import { useTheme } from '../../src/theme/useTheme';

export default function AuthLayout() {
  useTheme();
  return (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}
    />
  );
}
