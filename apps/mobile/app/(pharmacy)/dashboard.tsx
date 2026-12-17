import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import type { PharmacyDashboard } from '@uposhom/shared';
import { api } from '../../src/api/endpoints';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
import { Header } from '../../src/components/Header';
import { Icon, type IconName } from '../../src/components/Icon';
import { Banner, ErrorState, IconTile, Loading, SectionTitle } from '../../src/components/Misc';
import { Segmented } from '../../src/components/Segmented';
import { Text } from '../../src/components/Text';
import { TourScrollView, TourTarget } from '../../src/components/TourTarget';
import { useMainGuide } from '../../src/hooks/useGuide';
import { qk } from '../../src/hooks/queries';
import { tCount, useT } from '../../src/i18n';
import { colors, type TintName } from '../../src/theme/colors';
import { radius } from '../../src/theme/spacing';
import { toBn } from '../../src/utils/bangla';
import { formatShortDateBn } from '../../src/utils/dates';
import { medicineNames } from '../../src/utils/drug';
import { taka } from '../../src/utils/orders';
import { setupActionTarget } from '../../src/utils/pharmacyProfile';

/**
 * Pharmacy tab 1: what Uposhom brought the store. One hero figure (sales through Uposhom), the
 * orders waiting now, a row of stat tiles, orders per day, the best sellers, the medicines it lost
 * customers for (partners), and what is left to set up. The plan lives behind "See the plan".
 */
export default function Dashboard() {
  const t = useT();
  const [days, setDays] = useState<7 | 30>(7);
  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: qk.pharmacyDashboard(days),
    queryFn: () => api.pharmacyOrders.dashboard(days),
    refetchInterval: 60_000,
  });
  const me = useQuery({ queryKey: qk.pharmacyMe, queryFn: () => api.pharmacies.me() });

  useMainGuide(!!data);

  const refreshAll = useCallback(() => {
    void refetch();
    void me.refetch();
  }, [refetch, me.refetch]);

  useFocusEffect(
    useCallback(() => {
      refreshAll();
    }, [refreshAll]),
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Header title={t('dashboard.title')} noBack />
      <TourScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4, gap: 14, paddingBottom: 32 }}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching || me.isRefetching}
            onRefresh={refreshAll}
          />
        }
      >
        <TourTarget id="shop.range">
          <Segmented
            value={String(days) as '7' | '30'}
            onChange={(v) => setDays(v === '30' ? 30 : 7)}
            options={[
              { value: '7', label: t('dashboard.week') },
              { value: '30', label: t('dashboard.month') },
            ]}
          />
        </TourTarget>
        {isLoading ? <Loading label={t('common.loading')} /> : null}
        {isError && !data ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
        {data ? <Body d={data} setup={me.data ?? null} /> : null}
      </TourScrollView>
    </View>
  );
}

function Body({
  d,
  setup,
}: {
  d: PharmacyDashboard;
  setup: Awaited<ReturnType<typeof api.pharmacies.me>> | null;
}) {
  const t = useT();
  return (
    <>
      {d.waiting > 0 || d.inProgress > 0 ? (
        <Card style={{ gap: 10 }} borderColor={d.waiting > 0 ? colors.tertiary : undefined}>
          {d.waiting > 0 ? (
            <Text variant="titleMedium">{tCount(t, 'dashboard.waiting', d.waiting)}</Text>
          ) : null}
          {d.inProgress > 0 ? (
            <Text variant="bodyLarge">{tCount(t, 'dashboard.inProgress', d.inProgress)}</Text>
          ) : null}
          <Button
            label={t('dashboard.openOrders')}
            icon="clipboard-text-outline"
            onPress={() => router.push('/(pharmacy)/orders')}
          />
        </Card>
      ) : null}

      {/* The one number the dashboard leads with. */}
      <TourTarget id="shop.sales">
        <Card style={{ gap: 4 }}>
          <Text variant="bodyLarge">{t('dashboard.heroLabel')}</Text>
          <Text
            variant="headlineLarge"
            style={{ fontSize: 48, lineHeight: 60 }}
            accessibilityRole="header"
          >
            {taka(d.sales)}
          </Text>
          <Text variant="bodyMedium">
            {t('dashboard.heroSub', { orders: toBn(d.completed), customers: toBn(d.customers) })}
          </Text>
        </Card>
      </TourTarget>

      <TourTarget id="shop.numbers" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <Tile
          icon="eye-outline"
          tint="sky"
          label={t('dashboard.shown')}
          value={tCount(t, 'dashboard.times', d.shown)}
        />
        <Tile
          icon="clipboard-text-outline"
          tint="peach"
          label={t('dashboard.received')}
          value={toBn(d.received)}
        />
        <Tile
          icon="check-decagram-outline"
          tint="mint"
          label={t('dashboard.completed')}
          value={toBn(d.completed)}
        />
        <Tile
          icon="handshake-outline"
          tint="lilac"
          label={t('dashboard.acceptance')}
          value={d.acceptanceRate === null ? '—' : `${toBn(d.acceptanceRate)}%`}
        />
        <Tile
          icon="timer-outline"
          tint="sun"
          label={t('dashboard.reply')}
          value={
            d.avgResponseMinutes === null
              ? '—'
              : t('dashboard.minutes', { n: toBn(d.avgResponseMinutes) })
          }
        />
        <Tile
          icon="moped-outline"
          tint="mint"
          label={t('dashboard.delivery')}
          value={taka(d.deliveryEarned)}
        />
        <Tile
          icon="account-heart-outline"
          tint="rose"
          label={t('dashboard.repeat')}
          value={toBn(d.repeatCustomers)}
        />
        <Tile
          icon="phone-missed-outline"
          tint="rose"
          label={t('dashboard.missed')}
          value={toBn(d.missed)}
        />
      </TourTarget>

      <TourTarget id="shop.chart" style={{ gap: 14 }}>
        <DailyChart daily={d.daily} />
      </TourTarget>

      <SectionTitle>{t('dashboard.topTitle')}</SectionTitle>
      <Card style={{ gap: 14 }}>
        {d.topMedicines.length === 0 ? (
          <Text variant="bodyMedium">{t('dashboard.noOrdersYet')}</Text>
        ) : (
          d.topMedicines.map((m) => (
            <MeterRow
              key={m.drugId}
              name={`${medicineNames(m.nameEn, m.nameBn).primary} ${m.strength}`}
              detail={t('dashboard.topRow', { qty: toBn(m.qty), orders: toBn(m.orders) })}
              value={m.qty}
              max={d.topMedicines[0]!.qty}
            />
          ))
        )}
      </Card>

      <SectionTitle>{t('dashboard.lostTitle')}</SectionTitle>
      <Card style={{ gap: 14 }}>
        {d.missedDemand === null ? (
          <>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <IconTile icon="lock-outline" tint="sun" />
              <Text variant="bodyLarge" style={{ flex: 1 }}>
                {t('dashboard.lostLocked')}
              </Text>
            </View>
            <Button
              label={t('dashboard.becomePartner')}
              icon="crown-outline"
              onPress={() => router.push('/(pharmacy)/subscription')}
            />
          </>
        ) : d.missedDemand.length === 0 ? (
          <Text variant="bodyMedium">{t('dashboard.lostNone')}</Text>
        ) : (
          <>
            <Text variant="bodyMedium">{t('dashboard.lostHint')}</Text>
            {d.missedDemand.map((m) => (
              <MeterRow
                key={m.drugId}
                name={`${medicineNames(m.nameEn, m.nameBn).primary} ${m.strength}`}
                detail={tCount(t, 'dashboard.times', m.times)}
                value={m.times}
                max={d.missedDemand![0]!.times}
              />
            ))}
            <Button
              label={t('pharmacy.stockTitle')}
              icon="package-variant-closed"
              variant="secondary"
              onPress={() => router.push('/(pharmacy)/stock')}
            />
          </>
        )}
      </Card>

      {setup ? <Setup me={setup} /> : null}

      <TourTarget id="shop.plan">
        <Banner
          icon={d.partner ? 'check-decagram' : 'crown-outline'}
          tone={d.partner ? 'mint' : undefined}
          text={d.partner ? t('dashboard.partnerOn') : t('dashboard.partnerOff')}
          actionLabel={t('dashboard.managePlan')}
          onAction={() => router.push('/(pharmacy)/subscription')}
        />
      </TourTarget>
    </>
  );
}

/** Stat tile: a label and one value, two to a row. */
function Tile({
  icon,
  tint,
  label,
  value,
}: {
  icon: IconName;
  tint: TintName;
  label: string;
  value: string;
}) {
  return (
    <Card
      style={{ flexBasis: '47%', flexGrow: 1, gap: 8 }}
      accessible
      accessibilityLabel={`${label}: ${value}`}
    >
      <IconTile icon={icon} tint={tint} size={36} />
      <Text variant="headlineMedium">{value}</Text>
      <Text variant="bodyMedium">{label}</Text>
    </Card>
  );
}

const CHART_HEIGHT = 120;

/**
 * Orders per day: one series, one hue, columns on a shared baseline. Tapping a column shows that
 * day's numbers above the chart (the touch version of a hover tooltip); each column also reads out
 * its numbers to a screen reader.
 */
function DailyChart({ daily }: { daily: PharmacyDashboard['daily'] }) {
  const t = useT();
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => {
    setPicked(null);
  }, [daily.length]);
  const max = Math.max(1, ...daily.map((x) => x.received));
  const total = daily.reduce((n, x) => n + x.received, 0);
  const sel = picked !== null ? daily[picked] : undefined;
  const label = (x: (typeof daily)[number]) =>
    t('dashboard.chartDay', {
      date: formatShortDateBn(`${x.date}T12:00:00+06:00`),
      received: toBn(x.received),
      completed: toBn(x.completed),
    });
  const scrollable = daily.length > 7;
  const bars = (
    <View style={{ gap: 6, flex: scrollable ? undefined : 1 }}>
      <View
        style={{
          height: CHART_HEIGHT,
          flexDirection: 'row',
          alignItems: 'flex-end',
          gap: scrollable ? 4 : 2,
          borderBottomWidth: 1,
          borderBottomColor: colors.outline,
        }}
      >
        {daily.map((x, i) => (
          <Pressable
            key={x.date}
            accessibilityRole="button"
            accessibilityLabel={label(x)}
            onPress={() => setPicked(i === picked ? null : i)}
            // The touch target is the whole column, taller than the bar itself.
            style={
              scrollable
                ? { width: 28, height: '100%', justifyContent: 'flex-end' }
                : { flex: 1, height: '100%', justifyContent: 'flex-end' }
            }
          >
            <View
              style={{
                height: x.received ? Math.max(4, (x.received / max) * (CHART_HEIGHT - 8)) : 0,
                borderTopLeftRadius: 4,
                borderTopRightRadius: 4,
                backgroundColor:
                  picked === null || picked === i ? colors.primary : colors.primaryContainer,
              }}
            />
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: scrollable ? 4 : 2 }}>
        {daily.map((x) => (
          <Text
            key={x.date}
            variant="caption"
            style={scrollable ? { width: 28, textAlign: 'center' } : { flex: 1, textAlign: 'center' }}
          >
            {toBn(Number(x.date.slice(8)))}
          </Text>
        ))}
      </View>
    </View>
  );
  return (
    <>
      <SectionTitle>{t('dashboard.chartTitle')}</SectionTitle>
      <Card style={{ gap: 10 }}>
        <Text variant="bodyMedium">
          {total === 0 ? t('dashboard.noOrdersYet') : sel ? label(sel) : t('dashboard.chartHint')}
        </Text>
        {scrollable ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {bars}
          </ScrollView>
        ) : (
          bars
        )}
      </Card>
    </>
  );
}

/** A name, a figure and a bar measured against the top row (same hue throughout). */
function MeterRow({
  name,
  detail,
  value,
  max,
}: {
  name: string;
  detail: string;
  value: number;
  max: number;
}) {
  return (
    <View style={{ gap: 6 }} accessible accessibilityLabel={`${name}: ${detail}`}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
        <Text variant="titleMedium" style={{ flex: 1 }}>
          {name}
        </Text>
        <Text variant="bodyMedium">{detail}</Text>
      </View>
      <View
        style={{
          height: 8,
          borderRadius: radius.pill,
          backgroundColor: colors.primaryContainer,
          overflow: 'hidden',
        }}
      >
        <View
          style={{
            width: `${Math.max(4, Math.round((value / Math.max(1, max)) * 100))}%`,
            height: '100%',
            borderRadius: radius.pill,
            backgroundColor: colors.primary,
          }}
        />
      </View>
    </View>
  );
}

/** What is left to set up, from the store profile and stock the owner already keeps. */
function Setup({ me }: { me: Awaited<ReturnType<typeof api.pharmacies.me>> }) {
  const t = useT();
  const p = me.profile;
  const checks: Array<[string, boolean]> = [
    [t('dashboard.setup.name'), !!p.name.trim()],
    [t('dashboard.setup.address'), !!p.address.trim()],
    [t('dashboard.setup.phone'), !!p.phone.trim()],
    [t('dashboard.setup.pin'), p.lat != null && p.lng != null],
    [t('dashboard.setup.hours'), !!p.openingHours.trim()],
    [t('dashboard.setup.stock'), me.stock.filter((s) => s.status === 'IN_STOCK').length >= 5],
  ];
  const done = checks.filter(([, ok]) => ok).length;
  const target = setupActionTarget(me);
  if (!target) return null;
  return (
    <>
      <SectionTitle>
        {t('dashboard.setupTitle', { n: toBn(Math.round((done / checks.length) * 100)) })}
      </SectionTitle>
      <Card style={{ gap: 10 }}>
        <Text variant="bodyMedium">{t('dashboard.setupHint')}</Text>
        {checks.map(([label, ok]) => (
          <View key={label} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <Icon
              name={ok ? 'check-circle' : 'circle-outline'}
              size={24}
              color={ok ? colors.taken : colors.outline}
            />
            <Text variant="bodyLarge" style={{ flex: 1 }}>
              {label}
            </Text>
          </View>
        ))}
        <TourTarget id="shop.setup">
          <Button
            label={target.isStockOnly ? t('pharmacy.stockTitle') : t('dashboard.fixSetup')}
            variant="secondary"
            icon={target.isStockOnly ? 'package-variant-closed' : 'store-edit-outline'}
            onPress={() => router.push(target.route)}
          />
        </TourTarget>
      </Card>
    </>
  );
}
