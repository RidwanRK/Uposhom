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
import { qk } from '../../src/hooks/queries';
import { useT } from '../../src/i18n';
import { colors } from '../../src/theme/colors';
import { toBn } from '../../src/utils/bangla';
import { relativeAgoBn } from '../../src/utils/dates';
import { statusTone, taka } from '../../src/utils/orders';

/** The family account's medicine orders, newest first. Open ones refresh while this is open. */
export default function MyOrders() {
  const t = useT();
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: qk.orders,
    queryFn: () => api.orders.list(),
    refetchInterval: 20_000,
  });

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
          <Button
            label={t('order.newOrder')}
            icon="cart-plus"
            onPress={() => router.push('/(tabs)/explore')}
          />
        }
      >
        {isLoading ? <Loading label={t('common.loading')} /> : null}
        {isError && !data ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
        {data && data.orders.length === 0 ? (
          <EmptyState icon="clipboard-text-outline" title={t('order.noOrders')} />
        ) : null}
        {data?.orders.map((o) => (
          <Pressable
            key={o.id}
            accessibilityRole="button"
            accessibilityLabel={`${t('order.detailTitle', { code: o.code })}, ${t(`order.status.${o.status}`)}`}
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
                      t('orders.medicines', { n: toBn(o.items.length) }),
                      relativeAgoBn(o.createdAt),
                    ].join(' · ')}
                  </Text>
                </View>
                <Text variant="titleLarge">{taka(o.total)}</Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Badge label={t(`order.status.${o.status}`)} tone={statusTone(o.status)} />
                <View style={{ flex: 1 }} />
                <Icon name="chevron-right" size={24} color={colors.onSurfaceVariant} />
              </View>
            </Card>
          </Pressable>
        ))}
      </Screen>
    </>
  );
}
