import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, View } from 'react-native';
import { api } from '../../src/api/endpoints';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
import { Badge } from '../../src/components/Chip';
import { Header } from '../../src/components/Header';
import { Icon } from '../../src/components/Icon';
import { EmptyState, ErrorState, IconTile, Loading } from '../../src/components/Misc';
import { Screen } from '../../src/components/Screen';
import { Text } from '../../src/components/Text';
import { TourTarget } from '../../src/components/TourTarget';
import { useGuide } from '../../src/hooks/useGuide';
import { qk } from '../../src/hooks/queries';
import { tCount, useT } from '../../src/i18n';
import { colors } from '../../src/theme/colors';
import { relativeAgoBn } from '../../src/utils/dates';
import { statusTone, taka, statusLabelKey } from '../../src/utils/orders';

/** The family account's medicine orders, newest first. Open ones refresh while this is open. */
export default function MyOrders() {
  const t = useT();
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: qk.orders,
    queryFn: () => api.orders.list(),
    refetchInterval: 20_000,
  });
  useGuide('orders', !!data);
  useGuide('orderCard', !!data?.orders.length);

  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );

  return (
    <>
      <Header title={t('order.ordersTitle')} />
      <Screen
        edges={['bottom']}
        footer={
          <TourTarget id="orders.new">
            <Button
              label={t('order.newOrder')}
              icon="cart-plus"
              onPress={() => router.push('/(tabs)/explore')}
            />
          </TourTarget>
        }
      >
        {isLoading ? <Loading label={t('common.loading')} /> : null}
        {isError && !data ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
        {data && data.orders.length === 0 ? (
          <EmptyState icon="clipboard-text-outline" title={t('order.noOrders')} />
        ) : null}
        {data?.orders.map((o, i) => (
          <TourTarget key={o.id} id="orders.card" when={i === 0}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t('order.detailTitle', { code: o.code })}, ${t(`order.status.${statusLabelKey(o)}`)}`}
              onPress={() => router.push(`/orders/${o.id}`)}
            >
              <Card style={{ gap: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <IconTile
                    icon={o.fulfilment === 'DELIVERY' ? 'moped-outline' : 'storefront-outline'}
                    tint={o.status === 'AWAITING_CUSTOMER' ? 'peach' : 'mint'}
                  />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="titleMedium">{o.pharmacy.name}</Text>
                    <Text variant="bodyMedium">
                      {[
                        tCount(t, 'orders.medicines', o.items.length),
                        relativeAgoBn(o.createdAt),
                      ].join(' · ')}
                    </Text>
                  </View>
                  <Text variant="titleLarge">{taka(o.total)}</Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Badge
                    label={t(`order.status.${statusLabelKey(o)}`)}
                    tone={statusTone(o.status)}
                  />
                  <View style={{ flex: 1 }} />
                  <Icon name="chevron-right" size={24} color={colors.onSurfaceVariant} />
                </View>
              </Card>
            </Pressable>
          </TourTarget>
        ))}
      </Screen>
    </>
  );
}
