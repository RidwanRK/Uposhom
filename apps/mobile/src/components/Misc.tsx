import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useT } from '../i18n';
import { colors, tints, type TintName, themedStyles } from '../theme/colors';
import { MIN_TOUCH, radius } from '../theme/spacing';
import { ApiError } from '../api/client';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { useTheme } from '../theme/useTheme';

/** Soft info banner (battery setup nudge, offline notice, results of an action). */
export function Banner({
  icon = 'alert-outline',
  text,
  actionLabel,
  onAction,
  tone = 'amber',
}: {
  icon?: IconName;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
  tone?: 'amber' | 'mint';
}) {
  useTheme();
  const amber = tone === 'amber';
  const fg = amber ? colors.tertiary : colors.accent;
  return (
    <View
      style={[
        styles.banner,
        {
          backgroundColor: amber ? colors.amberSoft : colors.mintTint,
          borderColor: colors.outlineSoft,
        },
      ]}
    >
      <View style={styles.bannerIcon}>
        <Icon name={icon} size={22} color={fg} />
      </View>
      <Text variant="bodyMedium" color="onSurface" style={{ flex: 1 }}>
        {text}
      </Text>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} style={styles.bannerBtn} accessibilityRole="button">
          <Text variant="labelLarge" style={{ color: fg }}>
            {actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Disclaimer({ text }: { text: string }) {
  useTheme();
  return (
    <View style={styles.disclaimer}>
      <Icon name="information-outline" size={18} color="onSurfaceVariant" />
      <Text variant="caption" style={{ flex: 1 }}>
        {text}
      </Text>
    </View>
  );
}

/** A soft illustrated circle: an icon on white inside a pastel ring. */
export function Halo({
  icon,
  tint = 'mint',
  size = 112,
}: {
  icon: IconName;
  tint?: TintName;
  size?: number;
}) {
  useTheme();
  const c = tints[tint];
  const inner = Math.round(size * 0.72);
  return (
    <View
      style={[
        styles.halo,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: c.bg },
      ]}
    >
      <View
        style={[
          styles.halo,
          { width: inner, height: inner, borderRadius: inner / 2, backgroundColor: colors.surface },
        ]}
      >
        <Icon name={icon} size={Math.round(size * 0.36)} color={c.fg} />
      </View>
    </View>
  );
}

export function EmptyState({
  icon = 'pill',
  title,
  actionLabel,
  onAction,
}: {
  icon?: IconName;
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  useTheme();
  return (
    <View style={styles.empty}>
      <Halo icon={icon} tint="mint" />
      <Text variant="bodyLarge" style={{ textAlign: 'center' }}>
        {title}
      </Text>
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} fullWidth={false} />
      ) : null}
    </View>
  );
}

export function Loading({ label }: { label?: string }) {
  useTheme();
  return (
    <View style={styles.empty} accessibilityLiveRegion="polite">
      <ActivityIndicator size="large" color={colors.primary} />
      {label ? <Text variant="bodyMedium">{label}</Text> : null}
    </View>
  );
}

export function ErrorState({ error, onRetry }: { error?: unknown; onRetry?: () => void }) {
  useTheme();
  const t = useT();
  const offline = error instanceof ApiError && error.isNetwork;
  return (
    <View style={styles.empty}>
      <Halo icon={offline ? 'wifi-off' : 'alert-circle-outline'} tint="peach" />
      <Text variant="bodyLarge" style={{ textAlign: 'center' }}>
        {offline ? t('common.noConnection') : t('common.errorGeneric')}
      </Text>
      {onRetry ? (
        <Button label={t('common.retry')} variant="secondary" onPress={onRetry} fullWidth={false} />
      ) : null}
    </View>
  );
}

export function SectionTitle({ children, right }: { children: string; right?: ReactNode }) {
  useTheme();
  return (
    <View style={styles.sectionTitle}>
      <Text variant="titleLarge" accessibilityRole="header" style={{ flexShrink: 1 }}>
        {children}
      </Text>
      {right}
    </View>
  );
}

/** Number stepper (duration). Both buttons are 56dp. */
export function Stepper({
  value,
  onChange,
  min = 1,
  max = 365,
  label,
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  label: string;
}) {
  useTheme();
  const t = useT();
  return (
    <View style={styles.stepper} accessibilityRole="adjustable" accessibilityLabel={label}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('a11y.decrease')}
        disabled={value <= min}
        onPress={() => onChange(Math.max(min, value - 1))}
        style={[styles.stepBtn, value <= min && { opacity: 0.35 }]}
      >
        <View style={styles.stepDot}>
          <Icon name="minus" size={24} color="accent" />
        </View>
      </Pressable>
      <View style={{ flex: 1, alignItems: 'center' }}>
        <Text variant="titleMedium">{label}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('a11y.increase')}
        disabled={value >= max}
        onPress={() => onChange(Math.min(max, value + 1))}
        style={[styles.stepBtn, value >= max && { opacity: 0.35 }]}
      >
        <View style={styles.stepDot}>
          <Icon name="plus" size={24} color="accent" />
        </View>
      </Pressable>
    </View>
  );
}

/** First letter of a name, keeping a Bangla consonant together with its vowel signs. */
function initialOf(name?: string): string {
  const n = (name ?? '').trim();
  if (!n) return '';
  const chars = Array.from(n);
  let out = chars[0] ?? '';
  for (const ch of chars.slice(1)) {
    const c = ch.codePointAt(0) ?? 0;
    // Bengali vowel signs, candrabindu, anusvara, visarga and nukta follow their consonant.
    if ((c >= 0x09be && c <= 0x09cc) || (c >= 0x0981 && c <= 0x0983) || c === 0x09bc) out += ch;
    else break;
  }
  return out.toUpperCase();
}

/** A round monogram (the person's initial on a soft lime tint); a person icon when there is no name. */
export function Avatar({
  name,
  size = 52,
  ring,
  bg = colors.primaryContainer,
}: {
  name?: string;
  size?: number;
  /** A lime ring, for the person currently selected. */
  ring?: boolean;
  bg?: string;
}) {
  useTheme();
  const initial = initialOf(name);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: ring ? 2 : 0,
        borderColor: colors.primary,
      }}
      importantForAccessibility="no-hide-descendants"
    >
      {initial ? (
        <Text
          variant="titleLarge"
          style={{
            color: colors.onPrimaryContainer,
            fontSize: size * 0.42,
            lineHeight: size * 0.6,
          }}
        >
          {initial}
        </Text>
      ) : (
        <Icon name="account-outline" size={size * 0.52} color="onPrimaryContainer" />
      )}
    </View>
  );
}

/** A rounded-square pastel tile holding one icon (lists, settings rows, quick actions). */
export function IconTile({
  icon,
  tint = 'mint',
  size = 48,
}: {
  icon: IconName;
  tint?: TintName;
  size?: number;
}) {
  useTheme();
  const c = tints[tint];
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.32),
        backgroundColor: c.bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={icon} size={Math.round(size * 0.52)} color={c.fg} />
    </View>
  );
}

/** Pressed feedback without a style function (NativeWind's Pressable wrapper can drop one). */
function usePressed() {
  const [pressed, setPressed] = useState(false);
  return {
    pressed,
    handlers: { onPressIn: () => setPressed(true), onPressOut: () => setPressed(false) },
  };
}

type TileLayout = 'tall' | 'compact' | 'wide';

/**
 * Quick action card for the Home grid. `featured` is the solid lime card (the main action);
 * the others are surface cards with a round icon. `tall` and `compact` stack the icon over the
 * label; `wide` lays them in a row with an arrow.
 */
export function ActionTile({
  icon,
  label,
  onPress,
  featured,
  layout = 'compact',
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  featured?: boolean;
  layout?: TileLayout;
  /** Older callers passed a tint; tiles are now lime or neutral, so it is ignored. */
  tint?: TintName;
}) {
  useTheme();
  const { pressed, handlers } = usePressed();
  const fg = featured ? colors.onPrimary : colors.onSurface;
  const wide = layout === 'wide';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      {...handlers}
      style={[
        styles.tile,
        featured ? styles.tileLime : styles.tileSurface,
        layout === 'tall' && styles.tileTall,
        layout === 'compact' && styles.tileCompact,
        wide && styles.tileWide,
        pressed && styles.pressed,
      ]}
    >
      <View
        style={[
          styles.tileIcon,
          { backgroundColor: featured ? 'rgba(20,26,10,0.12)' : colors.surfaceVariant },
        ]}
      >
        <Icon name={icon} size={24} color={featured ? colors.onPrimary : colors.accent} />
      </View>
      <Text
        variant="titleMedium"
        style={{ color: fg, flex: wide ? 1 : undefined }}
        numberOfLines={3}
      >
        {label}
      </Text>
      {wide ? <Icon name="arrow-top-right" size={22} color="onSurfaceVariant" /> : null}
    </Pressable>
  );
}

/** A wide card with a round icon and a label (two side by side, as in the Vault). */
export function ActionCard({
  icon,
  label,
  onPress,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  /** Older callers passed a tint; cards are now neutral, so it is ignored. */
  tint?: TintName;
}) {
  useTheme();
  const { pressed, handlers } = usePressed();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      {...handlers}
      style={[styles.actionCard, pressed && styles.pressed]}
    >
      <View style={styles.actionCardIcon}>
        <Icon name={icon} size={24} color="accent" />
      </View>
      <Text variant="titleMedium" style={{ flex: 1 }} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = themedStyles(() => ({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  bannerIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerBtn: {
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  disclaimer: {
    flexDirection: 'row',
    gap: 8,
    padding: 14,
    backgroundColor: colors.surfaceVariant,
    borderRadius: radius.md,
    alignItems: 'flex-start',
  },
  empty: { alignItems: 'center', justifyContent: 'center', gap: 14, padding: 28 },
  halo: { alignItems: 'center', justifyContent: 'center' },
  sectionTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: colors.outline,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    paddingHorizontal: 2,
  },
  stepBtn: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  stepDot: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.mintTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tile: { borderRadius: radius.xl, padding: 16, gap: 12 },
  tileSurface: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.outlineSoft },
  tileLime: { backgroundColor: colors.primary },
  tileTall: { flex: 1.15, minHeight: 212, justifyContent: 'space-between' },
  tileCompact: { flex: 1, minHeight: 100, justifyContent: 'space-between' },
  tileWide: { flexDirection: 'row', alignItems: 'center', minHeight: 72, paddingVertical: 12 },
  tileIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionCard: {
    flex: 1,
    minHeight: 76,
    borderRadius: radius.xl,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.outlineSoft,
  },
  actionCardIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surfaceVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.85, transform: [{ scale: 0.97 }] },
}));
