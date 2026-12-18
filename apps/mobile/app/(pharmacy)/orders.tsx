import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';
import type { PharmacyOrder } from '@uposhom/shared';
import { api } from '../../src/api/endpoints';
import { Card } from '../../src/components/Card';
import { Badge } from '../../src/components/Chip';
import { Header } from '../../src/components/Header';
import { Icon } from '../../src/components/Icon';
import { Banner, EmptyState, ErrorState, IconTile, Loading } from '../../src/components/Misc';
import { Segmented } from '../../src/components/Segmented';
import { Text } from '../../src/components/Text';
import { TourScrollView, TourTarget } from '../../src/components/TourTarget';
import { qk, useNow } from '../../src/hooks/queries';
import { tCount, useT } from '../../src/i18n';
import { colors } from '../../src/theme/colors';
import { toBn } from '../../src/utils/bangla';
import { relativeAgoBn } from '../../src/utils/dates';
import {
  minutesLeft,
  segmentOf,
  statusTone,
  taka,
  type OrderSegment,
  statusLabelKey,
} from '../../src/utils/orders';

/**
 * Pharmacy tab 1: incoming medicine orders, in three lists. New orders wait for an answer (with
 * the minutes left), in-progress ones need the next step, done ones are history. It refreshes
 * every 30 seconds while open, on pull, and when a push brings the owner here.
 */
export default function Orders() {
  const t = useT();
  const now = useNow(30_000);
  const [segment, setSegment] = useState<OrderSegment>('NEW');
  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: qk.pharmacyOrders,
    queryFn: () => api.pharmacyOrders.list(),
    refetchInterval: 30_000,
  });

  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );

  const counts = useMemo(() => {
    const c: Record<OrderSegment, number> = { NEW: 0, ACTIVE: 0, DONE: 0 };
    for (const o of data?.orders ?? []) c[segmentOf(o.status)]++;
    return c;
  }, [data]);
  const rows = (data?.orders ?? []).filter((o) => segmentOf(o.status) === segment);
  const label = (text: string, n: number) => (n > 0 ? `${text} (${toBn(n)})` : text);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Header title={t('orders.title')} noBack />
      <TourScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4, gap: 12, paddingBottom: 32 }}
        refreshControl={
          <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />
        }
      >
        <TourTarget id="shop.orderLists">
          <Segmented
            value={segment}
            onChange={setSegment}
            options={[
              { value: 'NEW', label: label(t('orders.segNew'), counts.NEW) },
              { value: 'ACTIVE', label: label(t('orders.segActive'), counts.ACTIVE) },
              { value: 'DONE', label: t('orders.segDone') },
            ]}
          />
        </TourTarget>
        {isLoading ? <Loading label={t('common.loading')} /> : null}
        {isError && !data ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
        {data && rows.length === 0 ? (
          <>
            <EmptyState
              icon="clipboard-text-outline"
              title={
                segment === 'NEW'
                  ? t('orders.emptyNew')
                  : segment === 'ACTIVE'
                    ? t('orders.emptyActive')
                    : t('orders.emptyDone')
              }
            />
            {segment === 'NEW' ? (
              <Banner icon="lightbulb-on-outline" text={t('orders.tip')} />
            ) : null}
          </>
        ) : null}
        {rows.map((o) => (
          <OrderCard key={o.id} order={o} now={now} />
        ))}
      </TourScrollView>
    </View>
  );
}

function OrderCard({ order, now }: { order: PharmacyOrder; now: number }) {
  const t = useT();
  const left = order.status === 'REQUESTED' ? minutesLeft(order.expiresAt, now) : null;
  const delivery = order.fulfilment === 'DELIVERY';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t('orders.detailTitle', { code: order.code })}, ${t(`orders.status.${statusLabelKey(order)}`)}`}
      onPress={() => router.push(`/pharmacy-order/${order.id}`)}
    >
      <Card style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <IconTile
            icon={delivery ? 'moped-outline' : 'storefront-outline'}
            tint={order.status === 'REQUESTED' ? 'peach' : 'mint'}
          />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="titleMedium">{t('orders.detailTitle', { code: order.code })}</Text>
            <Text variant="bodyMedium">
              {[
                tCount(t, 'orders.medicines', order.items.length),
                delivery ? t('orders.delivery') : t('orders.pickup'),
                relativeAgoBn(order.createdAt, now),
              ].join(' · ')}
            </Text>
          </View>
          <Text variant="titleLarge">{taka(order.total)}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Badge
            label={t(`orders.status.${statusLabelKey(order)}`)}
            tone={statusTone(order.status)}
          />
          {left !== null ? (
            <Badge
              icon="timer-sand"
              tone={left <= 10 ? 'red' : 'amber'}
              label={left > 0 ? t('orders.replyWithin', { min: toBn(left) }) : t('orders.replyNow')}
            />
          ) : null}
          <View style={{ flex: 1 }} />
          <Icon name="chevron-right" size={24} color={colors.onSurfaceVariant} />
        </View>
      </Card>
    </Pressable>
  );
}
