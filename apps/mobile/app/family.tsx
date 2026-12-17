import { router } from 'expo-router';
import { RefreshControl, StyleSheet, View } from 'react-native';
import type { Profile } from '@uposhom/shared';
import { Button } from '../src/components/Button';
import { Card } from '../src/components/Card';
import { Badge } from '../src/components/Chip';
import { Header } from '../src/components/Header';
import { Icon } from '../src/components/Icon';
import { Avatar, Banner, ErrorState, Loading } from '../src/components/Misc';
import { Meter, PressableScale, PulseDot } from '../src/components/Motion';
import { PremiumBadge } from '../src/components/PremiumBadge';
import { Text } from '../src/components/Text';
import { TourScrollView, TourTarget } from '../src/components/TourTarget';
import { useGuide } from '../src/hooks/useGuide';
import { useCircle, usePremium } from '../src/hooks/queries';
import { bn, useT } from '../src/i18n';
import { TINT_CYCLE, colors, tints, type TintName } from '../src/theme/colors';
import { MIN_TOUCH } from '../src/theme/spacing';
import { formatPercentBn } from '../src/utils/bangla';

type RelKey = keyof typeof bn.family.relationship;

/**
 * Screen 4: Family circle and dependents. Free has the one own profile, Premium up to six more. A
 * screen of its own (from the profile dropdown and the menu), no longer a tab.
 */
export default function Family() {
  const t = useT();
  const { data, isLoading, isError, error, refetch, isRefetching } = useCircle();
  const premium = usePremium();
  useGuide('circle', !!data);
  const atLimit =
    !!data &&
    data.profiles.length >= (data.circle.maxProfiles ?? (data.circle.tier === 'PREMIUM' ? 7 : 2));

  return (
    <>
      <Header title={t('family.title')} />
      <TourScrollView
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => void refetch()}
            colors={[colors.primary]}
          />
        }
      >
        <Text variant="bodyMedium">{t('family.subtitle')}</Text>

        {isLoading && !data ? <Loading label={t('common.loading')} /> : null}
        {isError && !data ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}

        {data?.profiles.map((p, i) => (
          <TourTarget key={p.id} id="circle.card" when={i === 0}>
            <ProfileCard
              profile={p}
              tint={TINT_CYCLE[i % TINT_CYCLE.length] as TintName}
              premium={premium && p.relationship === 'SELF'}
            />
          </TourTarget>
        ))}

        {data ? (
          atLimit && data.circle.tier === 'FREE' ? (
            <>
              <Banner icon="lock-outline" text={t('family.limit')} tone="mint" />
              <TourTarget id="circle.premium">
                <Button
                  label={t('common.premiumTake')}
                  icon="star-circle-outline"
                  onPress={() => router.push('/premium')}
                />
              </TourTarget>
            </>
          ) : (
            <TourTarget id="circle.add">
              <Button
                label={t('family.add')}
                icon="account-plus-outline"
                variant="secondary"
                onPress={() => router.push('/add-dependent')}
              />
            </TourTarget>
          )
        ) : null}
      </TourScrollView>
    </>
  );
}

function ProfileCard({
  profile,
  tint,
  premium,
}: {
  profile: Profile;
  tint: TintName;
  /** The account holder's own card on a Premium account carries the badge. */
  premium?: boolean;
}) {
  const t = useT();
  const missed = profile.status === 'MISSED_CRITICAL';
  const rate = profile.adherenceRate;
  const good = (rate ?? 100) >= 80;
  const rel = (
    profile.relationship in bn.family.relationship ? profile.relationship : 'OTHER'
  ) as RelKey;
  const statusText = missed ? t('family.statusMissed') : t('family.statusOk');
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${profile.name}, ${statusText}`}
      onPress={() => router.push(`/profile/${profile.id}`)}
    >
      {/* Neutral white card; the coloured avatar carries the person's identity. */}
      <Card borderColor={missed ? colors.snooze : undefined} style={styles.card}>
        <View style={styles.topRow}>
          <Avatar
            name={profile.name}
            size={56}
            bg={tints[tint].bg}
            border={colors.outlineVariant}
          />
          <View style={{ flex: 1, gap: 4 }}>
            <View style={styles.nameRow}>
              <Text variant="titleLarge" numberOfLines={2} style={{ flexShrink: 1 }}>
                {profile.name}
              </Text>
              {missed ? <PulseDot color={colors.snooze} size={12} /> : null}
            </View>
            {premium ? <PremiumBadge /> : null}
            <View style={styles.nameRow}>
              <Badge tone="gray" label={t(`family.relationship.${rel}`)} />
              <Text
                variant="bodyMedium"
                style={{ color: missed ? colors.onSnoozeSoft : colors.taken, flexShrink: 1 }}
              >
                {statusText}
              </Text>
            </View>
          </View>
          <Icon name="chevron-right" size={24} color="onSurfaceVariant" />
        </View>
        <View style={{ gap: 4 }}>
          <View style={styles.meterRow}>
            <Text variant="labelSmall">{t('family.adherence')}</Text>
            <Text variant="monoSmall" style={{ color: good ? colors.taken : colors.snooze }}>
              {rate == null ? '—' : formatPercentBn(rate)}
            </Text>
          </View>
          <Meter
            value={Math.max(0, Math.min(100, rate ?? 0)) / 100}
            color={good ? colors.taken : colors.snooze}
          />
        </View>
      </Card>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 4, gap: 16, paddingBottom: 32 },
  card: { gap: 12, minHeight: MIN_TOUCH * 1.6 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  meterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
