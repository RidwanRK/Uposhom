import { StatusBar } from 'expo-status-bar';
import { useTheme } from '../theme/useTheme';

/** System status bar icons: light on the night theme, dark on the light theme. */
export function ThemedStatusBar() {
  const { isDark } = useTheme();
  return <StatusBar style={isDark ? 'light' : 'dark'} />;
}
