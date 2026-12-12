import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useT } from '../i18n';
import { colors, tints, type TintName } from '../theme/colors';
import { BORDER_WIDTH, MIN_TOUCH, radius } from '../theme/spacing';
import { ApiError } from '../api/client';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { PressableScale } from './Motion';
import { Text } from './Text';
import { Pressable } from './ui/pressable';
import { Spinner } from './ui/spinner';

const BANNER = {
  amber: { bg: colors.snoozeSoft, border: 'rgba(180,83,9,0.22)', fg: colors.snooze },
  mint: { bg: colors.tintMint, border: 'rgba(0,97,79,0.12)', fg: colors.primary },
  info: { bg: colors.tintSky, border: 'rgba(0,100,125,0.14)', fg: colors.tertiary },
} as const;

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
  /** amber: needs attention (snooze-soft). mint: good news. info: tertiary, for explainers. */
  tone?: 'amber' | 'mint' | 'info';
}) {
  const c = BANNER[tone];
  const fg = c.fg;
  return (
    <View style={[styles.banner, { backgroundColor: c.bg, borderColor: c.border }]}>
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
  return (
    <View style={styles.disclaimer}>
      <Icon name="information-outline" size={18} color="onSurfaceVariant" />
      <Text variant="caption" style={{ flex: 1 }}>
        {text}
      </Text>
    </View>
  );
}

/** A quiet circle holding one line icon (empty and error states, onboarding steps). */
export function Halo({
  icon,
  tint = 'mint',
  size = 112,
}: {
  icon: IconName;
  tint?: TintName;
  size?: number;
}) {
  const c = tints[tint];
  const inner = Math.round(size * 0.78);
  return (
    <View
      style={[
        styles.halo,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 1,
          borderColor: colors.outlineVariant,
        },
      ]}
    >
      <View
        style={[
          styles.halo,
          { width: inner, height: inner, borderRadius: inner / 2, backgroundColor: c.bg },
        ]}
      >
        <Icon name={icon} size={Math.round(size * 0.32)} color={c.fg} />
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
  return (
    <View style={styles.empty}>
      <Halo icon={icon} tint="mint" />
      <Text variant="bodyLarge" style={{ textAlign: 'center' }}>
        {title}
      </Text>
      {actionLabel && onAction ? (
        // Centred under the message: a button that is not full width otherwise hugs the left edge.
        <Button
          label={actionLabel}
          onPress={onAction}
          fullWidth={false}
          style={{ alignSelf: 'center' }}
        />
      ) : null}
    </View>
  );
}

export function Loading({ label }: { label?: string }) {
  return (
    <View style={styles.empty} accessibilityLiveRegion="polite">
      <Spinner size="large" color={colors.primary} />
      {label ? <Text variant="bodyMedium">{label}</Text> : null}
    </View>
  );
}

export function ErrorState({ error, onRetry }: { error?: unknown; onRetry?: () => void }) {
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
  return (
    <View style={styles.sectionTitle}>
      {/* The whole row, not its own measured width: Android measures Bangla a hair short and wraps. */}
      <Text variant="headlineMedium" accessibilityRole="header" style={{ flex: 1 }}>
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
  const t = useT();
  return (
    <View style={styles.stepper} accessibilityRole="adjustable" accessibilityLabel={label}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('a11y.decrease')}
        disabled={value <= min}
        onPress={() => onChange(Math.max(min, value - 1))}
        style={styles.stepBtn}
      >
        <View style={styles.stepDot}>
          <Icon name="minus" size={24} color="primary" />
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
        style={styles.stepBtn}
      >
        <View style={styles.stepDot}>
          <Icon name="plus" size={24} color="primary" />
        </View>
      </Pressable>
    </View>
  );
}

/** The first letter of a name, for a monogram ('Rahim' -> 'R', 'আমি' -> 'আ'). */
function initialOf(name?: string | null): string | null {
  const first = Array.from((name ?? '').trim())[0];
  return first ? first.toLocaleUpperCase() : null;
}

/**
 * A person's monogram: their initial in a quiet tinted circle (a person glyph when there is no
 * name). `emoji` is accepted for older call sites and ignored: the app no longer draws emoji faces.
 */
export function Avatar({
  name,
  size = 52,
  ring,
  bg = colors.tintMint,
  border,
}: {
  name?: string | null;
  emoji?: string;
  size?: number;
  /** White ring, for avatars on a coloured background. */
  ring?: boolean;
  bg?: string;
  /** A hairline edge (outline-variant) for avatars on white. */
  border?: string;
}) {
  const initial = initialOf(name);
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: ring ? 2 : border ? 1 : 0,
        borderColor: border ?? colors.surface,
      }}
    >
      {initial ? (
        <Text
          variant="titleLarge"
          style={{
            fontSize: size * 0.4,
            lineHeight: size * 0.56,
            color: colors.primary,
            fontWeight: '600',
          }}
        >
          {initial}
        </Text>
      ) : (
        <Icon name="account-outline" size={Math.round(size * 0.5)} color={colors.primary} />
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
  const c = tints[tint];
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size >= 40 ? radius.md : radius.sm,
        backgroundColor: c.bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={icon} size={Math.round(size * 0.52)} color={c.fg} />
    </View>
  );
}

/**
 * Quick action (home "দ্রুত কাজ"): a plain white tile with a hairline edge, a white icon in a circle of
 * the tint's deep colour and a short label under it, four in a row, with the spring press.
 */
export function ActionTile({
  icon,
  label,
  tint,
  onPress,
}: {
  icon: IconName;
  label: string;
  tint: TintName;
  onPress: () => void;
}) {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.actionTile}
    >
      <View style={[styles.actionWell, { backgroundColor: tints[tint].fg }]}>
        <Icon name={icon} size={22} color={colors.surface} />
      </View>
      <Text
        variant="labelSmall"
        style={[styles.actionLabel, { color: colors.onSurface }]}
        numberOfLines={2}
      >
        {label}
      </Text>
    </PressableScale>
  );
}

/** A wide white card with a tinted icon well and a label (two side by side, as in the Vault). */
export function ActionCard({
  icon,
  label,
  tint,
  onPress,
}: {
  icon: IconName;
  label: string;
  tint: TintName;
  onPress: () => void;
}) {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.actionCard}
    >
      <View style={[styles.actionCardIcon, { backgroundColor: tints[tint].bg }]}>
        <Icon name={icon} size={26} color={tints[tint].fg} />
      </View>
      <Text variant="titleMedium" style={{ flex: 1 }} numberOfLines={2}>
        {label}
      </Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: radius.lg,
    borderWidth: BORDER_WIDTH,
  },
  bannerIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.7)',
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
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radius.lg,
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
    borderWidth: BORDER_WIDTH,
    borderColor: colors.outlineVariant,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    paddingHorizontal: 2,
  },
  stepBtn: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  stepDot: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceContainerLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: MIN_TOUCH + 28,
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderRadius: radius.lg,
    borderWidth: BORDER_WIDTH,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surface,
  },
  actionWell: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: { textAlign: 'center' },
  actionCard: {
    flex: 1,
    minHeight: 76,
    borderWidth: BORDER_WIDTH,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  actionCardIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
