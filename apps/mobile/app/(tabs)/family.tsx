import { router } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import type { Profile } from '@uposhom/shared';
import { Button } from '../../src/components/Button';
import { Icon } from '../../src/components/Icon';
import { IconButton } from '../../src/components/IconButton';
import { Avatar, Banner, ErrorState, Loading } from '../../src/components/Misc';
import { Text } from '../../src/components/Text';
import { useCircle } from '../../src/hooks/queries';
import { bn, useT } from '../../src/i18n';
import { colors, themedStyles } from '../../src/theme/colors';
import { MIN_TOUCH, radius } from '../../src/theme/spacing';
import { formatPercentBn } from '../../src/utils/bangla';
import { useTheme } from '../../src/theme/useTheme';

type RelKey = keyof typeof bn.family.relationship;

/** Screen 4: Family circle and dependents. Free has the one own profile, Premium up to six more. */
export default function Family() {
  useTheme();
  const t = useT();
  const { data, isLoading, isError, error, refetch, isRefetching } = useCircle();
  const atLimit =
    !!data &&
    data.profiles.length >= (data.circle.maxProfiles ?? (data.circle.tier === 'PREMIUM' ? 7 : 1));

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={isRefetching}
          onRefresh={() => void refetch()}
          colors={[colors.primary]}
        />
      }
    >
      <View style={styles.titleRow}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headlineMedium" accessibilityRole="header">
            {t('family.title')}
          </Text>
          <Text variant="bodyMedium">{t('family.subtitle')}</Text>
        </View>
        <IconButton
          icon="cog-outline"
          label={t('family.settings')}
          onPress={() => router.push('/settings')}
        />
      </View>

      {isLoading && !data ? <Loading label={t('common.loading')} /> : null}
      {isError && !data ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}

      {data?.profiles.map((p) => (
        <ProfileCard key={p.id} profile={p} />
      ))}

      {data ? (
        atLimit && data.circle.tier === 'FREE' ? (
          <>
            <Banner icon="lock-outline" text={t('family.limit')} tone="mint" />
            <Button
              label={t('common.premiumTake')}
              icon="star-circle-outline"
              onPress={() => router.push('/premium')}
            />
          </>
        ) : (
          <Button
            label={t('family.add')}
            icon="account-plus-outline"
            variant="secondary"
            onPress={() => router.push('/add-dependent')}
          />
        )
      ) : null}
    </ScrollView>
  );
}

function ProfileCard({ profile }: { profile: Profile }) {
  useTheme();
  const t = useT();
  const missed = profile.status === 'MISSED_CRITICAL';
  const rate = profile.adherenceRate;
  const good = (rate ?? 100) >= 80;
  const rel = (
    profile.relationship in bn.family.relationship ? profile.relationship : 'OTHER'
  ) as RelKey;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={profile.name}
      onPress={() => router.push(`/profile/${profile.id}`)}
    >
      <View style={[styles.card, missed && { borderWidth: 2, borderColor: colors.tertiary }]}>
        <Avatar name={profile.name} size={64} />
        <View style={{ flex: 1, gap: 6 }}>
          <View style={styles.nameRow}>
            <Text variant="titleMedium" numberOfLines={2} style={{ flexShrink: 1 }}>
              {profile.name}
            </Text>
            <View style={styles.rel}>
              <Text variant="caption" color="accent" style={{ fontWeight: '700' }}>
                {t(`family.relationship.${rel}`)}
              </Text>
            </View>
          </View>
          <View style={styles.statusRow}>
            <StatusDot
              missed={missed}
              label={missed ? t('family.statusMissed') : t('family.statusOk')}
            />
            <Text variant="caption" color="onSurface" style={{ flex: 1 }}>
              {missed ? t('family.statusMissed') : t('family.statusOk')}
            </Text>
          </View>
          <View style={styles.meter}>
            <View style={styles.track}>
              <View
                style={[
                  styles.fill,
                  {
                    width: `${Math.max(0, Math.min(100, rate ?? 0))}%`,
                    backgroundColor: good ? colors.primary : colors.tertiary,
                  },
                ]}
              />
            </View>
            <Text variant="caption" color="onSurface" style={{ fontWeight: '700' }}>
              {rate == null ? '—' : formatPercentBn(rate)} {t('family.adherence')}
            </Text>
          </View>
        </View>
        <View style={styles.chevron}>
          <Icon name="chevron-right" size={24} color="onSurface" />
        </View>
      </View>
    </Pressable>
  );
}

/** Green dot when all is well, pulsing amber dot while a missed critical dose waits for the caregiver. */
function StatusDot({ missed, label }: { missed: boolean; label: string }) {
  useTheme();
  const reduce = useReducedMotion();
  const scale = useSharedValue(1);
  useEffect(() => {
    if (missed && !reduce) scale.value = withRepeat(withTiming(1.5, { duration: 800 }), -1, true);
    else scale.value = 1;
  }, [missed, reduce, scale]);
  const style = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: missed ? 2 - scale.value : 1,
  }));
  return (
    <Animated.View
      accessibilityLabel={label}
      style={[styles.dot, { backgroundColor: missed ? colors.tertiary : colors.accent }, style]}
    />
  );
}

const styles = themedStyles(() => ({
  content: { paddingHorizontal: 20, paddingTop: 4, gap: 14, paddingBottom: 32 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: MIN_TOUCH * 1.6,
    padding: 14,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.outlineSoft,
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  rel: {
    backgroundColor: colors.surfaceVariant,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
  },
  meter: { gap: 4 },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.surfaceVariant, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  chevron: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surfaceVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 12, height: 12, borderRadius: 6 },
}));
