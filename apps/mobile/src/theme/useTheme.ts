import { useSettings } from '../store/settings';
import { colors, type ThemeMode } from './colors';

/**
 * Subscribes the calling component to the theme setting, so it repaints when the person switches
 * between night and light. Colours themselves are read from `colors` / `tints` / themed styles.
 */
export function useTheme(): { mode: ThemeMode; isDark: boolean; colors: typeof colors } {
  const mode = useSettings((s) => s.theme);
  return { mode, isDark: mode === 'dark', colors };
}
