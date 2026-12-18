import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import type { CustomerOrder, OrderStatus } from '@uposhom/shared';
import { api } from '../../src/api/endpoints';
import { ApiError } from '../../src/api/client';
import { BottomSheet } from '../../src/components/BottomSheet';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
import { Badge } from '../../src/components/Chip';
import { Header } from '../../src/components/Header';
import { Icon } from '../../src/components/Icon';
import { Banner, ErrorState, Loading, SectionTitle } from '../../src/components/Misc';
import { Screen } from '../../src/components/Screen';
import { Text } from '../../src/components/Text';
import { TourTarget } from '../../src/components/TourTarget';
import { useGuide } from '../../src/hooks/useGuide';
import { qk, useNow } from '../../src/hooks/queries';
import { useT } from '../../src/i18n';
import { useCart } from '../../src/store/cart';
import { colors } from '../../src/theme/colors';
import { radius } from '../../src/theme/spacing';
import { toBn, toLatinDigits } from '../../src/utils/bangla';
import { formAndStrengthBn, medicineNames } from '../../src/utils/drug';
import { errorMessage } from '../../src/utils/errors';
import {
  minutesLeft,
  shouldShowHandoverCode,
  statusTone,
  taka,
  statusLabelKey,
} from '../../src/utils/orders';

const OPEN: OrderStatus[] = [
  'REQUESTED',
  'AWAITING_CUSTOMER',
  'ACCEPTED',
  'OUT_FOR_DELIVERY',
  'READY_FOR_PICKUP',
];

/**
 * One order, for the customer: where it is (a short step list), the code to give the pharmacy,
 * the medicines and the cash to pay. Asks for approval when the store lacks some medicines, can
 * be cancelled before it leaves, and a declined or unanswered order can go to another store.
 */
export default function OrderDetail() {
  const t = useT();
  const qc = useQueryClient();
  const now = useNow(30_000);
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = String(id);
  const replaceCart = useCart((s) => s.replace);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: qk.order(orderId),
    queryFn: () => api.orders.get(orderId),
    refetchInterval: (q) => (q.state.data && OPEN.includes(q.state.data.status) ? 15_000 : false),
  });

  const act = useMutation({
    mutationFn: (run: () => Promise<CustomerOrder>) => run(),
    onMutate: () => setMessage(null),
    onSuccess: (order) => {
      qc.setQueryData(qk.order(orderId), order);
      void qc.invalidateQueries({ queryKey: qk.orders });
      setConfirmCancel(false);
    },
    onError: (e) => {
      setConfirmCancel(false);
      setMessage(errorMessage(e, t));
      if (e instanceof ApiError && e.code === 'ORDER_STATE') void refetch();
    },
  });

  useGuide(
    'orderSent',
    !!data && OPEN.includes(data.status) && data.status !== 'AWAITING_CUSTOMER',
  );
  useGuide('orderPartial', data?.status === 'AWAITING_CUSTOMER');
  useGuide('orderCode', !!data?.handoverCode && shouldShowHandoverCode(data.status));
  useGuide('orderRetry', data?.status === 'DECLINED' || data?.status === 'EXPIRED');

  if (!data) {
    return (
      <>
        <Header title={t('order.ordersTitle')} />
        <Screen edges={['bottom']}>
          {isLoading ? <Loading label={t('common.loading')} /> : null}
          {isError ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
        </Screen>
      </>
    );
  }

  const o = data;
  const delivery = o.fulfilment === 'DELIVERY';
  const open = OPEN.includes(o.status);
  const left =
    o.status === 'REQUESTED' || o.status === 'AWAITING_CUSTOMER'
      ? minutesLeft(o.expiresAt, now)
      : null;
  const canCancel = ['REQUESTED', 'AWAITING_CUSTOMER', 'ACCEPTED'].includes(o.status);
  const retry = o.status === 'DECLINED' || o.status === 'EXPIRED';

  /** Puts the same medicines back in the order, to choose another store. */
  const sendElsewhere = () => {
    replaceCart(
      o.items.map((i) => ({
        drugId: i.drugId,
        nameEn: i.nameEn,
        nameBn: i.nameBn,
        strength: i.strength,
        form: i.form,
        indicativePrice: i.unitPrice,
        qty: i.qty,
      })),
    );
    router.push({ pathname: '/order/checkout', params: { exclude: o.pharmacy.id } });
  };

  const footer =
    o.status === 'AWAITING_CUSTOMER' ? (
      <>
        <TourTarget id="order.approve">
          <Button
            label={t('order.approve')}
            size="lg"
            icon="check-circle-outline"
            loading={act.isPending}
            onPress={() => act.mutate(() => api.orders.approve(o.id))}
          />
        </TourTarget>
        <Button label={t('order.cancel')} variant="ghost" onPress={() => setConfirmCancel(true)} />
      </>
    ) : canCancel ? (
      <TourTarget id="order.cancel">
        <Button
          label={t('order.cancel')}
          variant="secondary"
          onPress={() => setConfirmCancel(true)}
        />
      </TourTarget>
    ) : retry ? (
      <TourTarget id="order.retry">
        <Button
          label={t('order.tryAnother')}
          size="lg"
          icon="store-search-outline"
          onPress={sendElsewhere}
        />
      </TourTarget>
    ) : undefined;

  return (
    <>
      <Header title={t('order.detailTitle', { code: o.code })} />
      <Screen edges={['bottom']} footer={footer}>
        {message ? <Banner icon="alert-circle-outline" text={message} /> : null}

        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Badge label={t(`order.status.${statusLabelKey(o)}`)} tone={statusTone(o.status)} />
          <Badge
            icon={delivery ? 'moped-outline' : 'storefront-outline'}
            tone="gray"
            label={delivery ? t('order.delivery') : t('order.pickup')}
          />
          {left !== null ? (
            <Badge
              icon="timer-sand"
              tone={left <= 10 ? 'red' : 'amber'}
              label={left > 0 ? t('order.expiresIn', { min: toBn(left) }) : t('order.expiringSoon')}
            />
          ) : null}
        </View>

        {open ? (
          <TourTarget id="order.progress">
            <Steps order={o} />
          </TourTarget>
        ) : null}

        {o.status === 'REQUESTED' ? (
          <Banner icon="timer-sand" text={t('order.waitingStore', { store: o.pharmacy.name })} />
        ) : null}
        {o.status === 'AWAITING_CUSTOMER' ? (
          <Banner
            icon="alert-outline"
            text={t('order.partialBody', { store: o.pharmacy.name, amount: taka(o.total) })}
          />
        ) : null}
        {!open ? (
          <Banner
            icon={
              o.status === 'DELIVERED' || o.status === 'COLLECTED'
                ? 'check-decagram'
                : 'information-outline'
            }
            tone={o.status === 'DELIVERED' || o.status === 'COLLECTED' ? 'mint' : undefined}
            text={t(`order.closed.${statusLabelKey(o) as 'DELIVERED'}`)}
          />
        ) : null}

        {o.handoverCode && shouldShowHandoverCode(o.status) ? (
          <TourTarget id="order.code">
            <Card style={{ gap: 8, alignItems: 'center' }} borderColor={colors.primary}>
              <Text variant="titleMedium">{t('order.codeTitle')}</Text>
              <View
                style={{ flexDirection: 'row', gap: 10 }}
                accessibilityLabel={o.handoverCode.split('').join(' ')}
              >
                {o.handoverCode.split('').map((d, i) => (
                  <View
                    key={i}
                    style={{
                      width: 56,
                      height: 64,
                      borderRadius: radius.md,
                      backgroundColor: colors.primaryContainer,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text variant="headlineMedium" style={{ color: colors.onPrimaryContainer }}>
                      {toBn(d)}
                    </Text>
                  </View>
                ))}
              </View>
              <Text variant="bodyMedium" style={{ textAlign: 'center' }}>
                {t('order.codeBody')}
              </Text>
            </Card>
          </TourTarget>
        ) : null}

        <SectionTitle>{o.pharmacy.name}</SectionTitle>
        <Card style={{ gap: 8 }}>
          {o.pharmacy.address ? (
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Icon name="map-marker-outline" size={20} color={colors.onSurfaceVariant} />
              <Text variant="bodyLarge" style={{ flex: 1 }}>
                {o.pharmacy.address}
              </Text>
            </View>
          ) : null}
          {o.pharmacy.phone && open ? (
            <TourTarget id="order.call">
              <Button
                label={`${t('order.callStore')} · ${toBn(o.pharmacy.phone)}`}
                icon="phone"
                variant="tonal"
                onPress={() =>
                  void Linking.openURL(`tel:${toLatinDigits(o.pharmacy.phone).replace(/\s+/g, '')}`)
                }
              />
            </TourTarget>
          ) : null}
        </Card>

        <SectionTitle>{t('order.stepMedicines')}</SectionTitle>
        {o.items.map((i) => {
          const names = medicineNames(i.nameEn, i.nameBn);
          const missing = i.available === false;
          return (
            <Card key={i.drugId} style={{ gap: 6, opacity: missing ? 0.7 : 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text
                    variant="titleMedium"
                    style={missing ? { textDecorationLine: 'line-through' } : undefined}
                  >
                    {names.primary}
                  </Text>
                  <Text variant="bodyMedium">
                    {[names.secondary, formAndStrengthBn(i.form, i.strength)]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                  <Text variant="caption">{`${toBn(i.qty)} × ${taka(i.unitPrice)}`}</Text>
                </View>
                <Text variant="titleMedium">{taka(i.lineTotal)}</Text>
              </View>
              {missing ? <Badge label={t('order.unavailable')} tone="red" /> : null}
            </Card>
          );
        })}

        <Card style={{ gap: 8 }}>
          <Row label={t('order.medicinesTotal')} value={taka(o.itemsTotal)} />
          {delivery ? <Row label={t('order.deliveryFee')} value={taka(o.deliveryFee)} /> : null}
          <View style={{ height: 1, backgroundColor: colors.outline }} />
          <Row label={t('order.total')} value={taka(o.total)} strong />
          {open ? <Banner icon="cash" tone="mint" text={t('order.cash')} /> : null}
        </Card>
      </Screen>

      <BottomSheet
        visible={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        title={t('order.cancel')}
        footer={
          <>
            <Button
              label={t('order.cancel')}
              variant="danger"
              loading={act.isPending}
              onPress={() => act.mutate(() => api.orders.cancel(o.id))}
            />
            <Button
              label={t('order.keep')}
              variant="ghost"
              onPress={() => setConfirmCancel(false)}
            />
          </>
        }
      >
        <Text variant="bodyLarge">{t('order.cancelConfirm')}</Text>
      </BottomSheet>
    </>
  );
}

/** Sent → accepted → on the way (or ready) → received, with the current step marked. */
function Steps({ order }: { order: CustomerOrder }) {
  const t = useT();
  const delivery = order.fulfilment === 'DELIVERY';
  const reached =
    order.status === 'OUT_FOR_DELIVERY' || order.status === 'READY_FOR_PICKUP'
      ? 2
      : order.status === 'ACCEPTED'
        ? 1
        : 0;
  const steps = [
    t('order.steps.sent'),
    t('order.steps.accepted'),
    delivery ? t('order.steps.onWay') : t('order.steps.ready'),
    t('order.steps.done'),
  ];
  return (
    <Card style={{ gap: 10 }}>
      {steps.map((label, i) => {
        const done = i <= reached;
        return (
          <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Icon
              name={done ? 'check-circle' : 'circle-outline'}
              size={26}
              color={done ? colors.taken : colors.outline}
            />
            <Text
              variant={i === reached ? 'titleMedium' : 'bodyLarge'}
              style={done ? undefined : { color: colors.onSurfaceVariant }}
            >
              {label}
            </Text>
          </View>
        );
      })}
    </Card>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      <Text variant={strong ? 'titleMedium' : 'bodyLarge'}>{label}</Text>
      <Text variant={strong ? 'titleLarge' : 'bodyLarge'}>{value}</Text>
    </View>
  );
}
