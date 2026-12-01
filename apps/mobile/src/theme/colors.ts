import { StyleSheet } from 'react-native';
import { darkTokens, lightTokens } from './colorTokens';

export type ThemeMode = 'dark' | 'light';
export const DEFAULT_THEME: ThemeMode = 'dark';

export const palettes = { dark: darkTokens, light: lightTokens } as const;
export type Palette = typeof darkTokens;
export type ColorName = keyof Palette;

let activeMode: ThemeMode = DEFAULT_THEME;

/** The mode the app is painting in right now. Set through `applyThemeMode`, read by `themed`. */
export function getThemeMode(): ThemeMode {
  return activeMode;
}

/**
 * Switches the palette every `colors.*`, `tints.*` and themed stylesheet reads. This only changes
 * the value; screens repaint because each component also calls `useTheme()` (src/theme/useTheme.ts),
 * which subscribes it to the stored setting.
 */
export function applyThemeMode(mode: ThemeMode): void {
  activeMode = mode;
}

/**
 * A lazily built object that is rebuilt once per theme mode. Property reads, spreads and
 * Object.keys all resolve against the active mode, so a module-level `colors.primary` or a style
 * sheet written once keeps following the theme. Use it for any module-level value that holds a
 * colour; a plain `const x = colors.primary` at module level would freeze the first mode.
 */
export function themed<T extends object>(factory: () => T): T {
  const cache: Partial<Record<ThemeMode, T>> = {};
  const cur = (): T => (cache[activeMode] ??= factory());
  return new Proxy({} as T, {
    get: (_t, key) => Reflect.get(cur(), key),
    has: (_t, key) => key in cur(),
    ownKeys: () => Reflect.ownKeys(cur()),
    getOwnPropertyDescriptor: (_t, key) => {
      const d = Reflect.getOwnPropertyDescriptor(cur(), key);
      return d ? { ...d, configurable: true } : undefined;
    },
  });
}

type StyleMap = Parameters<typeof StyleSheet.create>[0];

/** `StyleSheet.create` for styles that hold colours: rebuilt for each theme mode on first use. */
export function themedStyles<S extends StyleMap>(factory: () => S & StyleMap): Readonly<S> {
  return themed(() => StyleSheet.create(factory()) as Readonly<S>);
}

export const colors = themed(() => {
  const p = palettes[activeMode];
  return { ...p, status: { taken: p.taken, snooze: p.snooze, skip: p.skip } };
}) as Palette & { status: { taken: string; snooze: string; skip: string } };

type TintPair = { bg: string; fg: string };

const tintSets: Record<ThemeMode, Record<string, TintPair>> = {
  dark: {
    mint: { bg: '#3E4A2C', fg: '#D5F39F' },
    sky: { bg: '#40413F', fg: '#E3E6DC' },
    peach: { bg: '#3D3226', fg: '#FFB784' },
    rose: { bg: '#3E2B29', fg: '#FF9C94' },
    lilac: { bg: '#40413F', fg: '#E3E6DC' },
    sun: { bg: '#384328', fg: '#E4F7B8' },
  },
  light: {
    mint: { bg: '#E6F2C8', fg: '#3C5A0A' },
    sky: { bg: '#ECEFE3', fg: '#3C4436' },
    peach: { bg: '#FFEEDD', fg: '#9A4400' },
    rose: { bg: '#FDE7E6', fg: '#B02A2A' },
    lilac: { bg: '#ECEFE3', fg: '#3C4436' },
    sun: { bg: '#F1F7D6', fg: '#44640C' },
  },
};

/**
 * Tinted tiles for icons and small cards. One lime family, one neutral family and two warning
 * tints (amber, red): no rainbow. Each `fg` is at least 4.5:1 on its `bg`.
 */
export const tints = themed(() => tintSets[activeMode]) as Record<TintName, TintPair>;

export type TintName = 'mint' | 'sky' | 'peach' | 'rose' | 'lilac' | 'sun';

/** Alternating tints for lists of people or items. */
export const TINT_CYCLE: TintName[] = ['mint', 'sky', 'sun', 'sky'];
