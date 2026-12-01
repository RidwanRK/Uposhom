import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useT } from '../i18n';
import { colors, tints, type TintName } from '../theme/colors';
import { MIN_TOUCH, radius } from '../theme/spacing';
import { ApiError } from '../api/client';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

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
  const amber = tone === 'amber';
  const fg = amber ? colors.tertiary : colors.primary;
  return (
    <View
      style={[
        styles.banner,
        {
          backgroundColor: amber ? colors.amberSoft : colors.mintTint,
          borderColor: amber ? '#F6CDB2' : '#BFE3D3',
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
  return (
    <View style={styles.empty} accessibilityLiveRegion="polite">
      <ActivityIndicator size="large" color={colors.primary} />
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
        style={[styles.stepBtn, value >= max && { opacity: 0.35 }]}
      >
        <View style={styles.stepDot}>
          <Icon name="plus" size={24} color="primary" />
        </View>
      </Pressable>
    </View>
  );
}

export function Avatar({
  emoji,
  size = 52,
  ring,
  bg = colors.primaryContainer,
}: {
  emoji?: string;
  size?: number;
  /** White ring, for avatars on a coloured background. */
  ring?: boolean;
  bg?: string;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: ring ? 2.5 : 0,
        borderColor: colors.surface,
      }}
    >
      <Text variant="headlineSmall" style={{ fontSize: size * 0.5, lineHeight: size * 0.7 }}>
        {emoji ?? '🙂'}
      </Text>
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

/** Quick action: a big pastel icon tile with a short label under it (Home grid). */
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
  const { pressed, handlers } = usePressed();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      {...handlers}
      style={[styles.actionTile, pressed && styles.pressed]}
    >
      <View style={[styles.actionIcon, { backgroundColor: tints[tint].bg }]}>
        <Icon name={icon} size={30} color={tints[tint].fg} />
      </View>
      <Text variant="bodyMedium" color="onSurface" style={styles.actionLabel} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A wide pastel card with an icon and a label (two side by side, as in the Vault). */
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
  const { pressed, handlers } = usePressed();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      {...handlers}
      style={[styles.actionCard, { backgroundColor: tints[tint].bg }, pressed && styles.pressed]}
    >
      <View style={styles.actionCardIcon}>
        <Icon name={icon} size={26} color={tints[tint].fg} />
      </View>
      <Text variant="titleMedium" style={{ flex: 1 }} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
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
  actionTile: { flex: 1, alignItems: 'center', gap: 8, minHeight: MIN_TOUCH, paddingVertical: 4 },
  actionIcon: {
    width: 64,
    height: 64,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: { textAlign: 'center', fontWeight: '600' },
  actionCard: {
    flex: 1,
    minHeight: 76,
    borderRadius: radius.lg,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  actionCardIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.85, transform: [{ scale: 0.97 }] },
});
