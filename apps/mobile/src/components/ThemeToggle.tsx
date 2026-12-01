import { useT } from '../i18n';
import { useSettings } from '../store/settings';
import { IconButton } from './IconButton';

/**
 * One tap between the night and light themes. The icon shows where a tap takes you: a sun while the
 * night theme is on, a moon while the light theme is on.
 */
export function ThemeToggle({ tone = 'glass' }: { tone?: 'surface' | 'glass' }) {
  const t = useT();
  const theme = useSettings((s) => s.theme);
  const setTheme = useSettings((s) => s.setTheme);
  const toLight = theme === 'dark';
  return (
    <IconButton
      tone={tone}
      icon={toLight ? 'white-balance-sunny' : 'weather-night'}
      label={toLight ? t('settings.themeSwitchToLight') : t('settings.themeSwitchToDark')}
      onPress={() => setTheme(toLight ? 'light' : 'dark')}
    />
  );
}
