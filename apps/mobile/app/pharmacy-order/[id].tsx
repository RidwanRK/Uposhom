import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import type { DeclineReason, FailReason, PharmacyOrder } from '@uposhom/shared';
import { api } from '../../src/api/endpoints';
import { ApiError } from '../../src/api/client';
import { BottomSheet } from '../../src/components/BottomSheet';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
import { Badge } from '../../src/components/Chip';
import { Header } from '../../src/components/Header';
import { Icon } from '../../src/components/Icon';
import { Banner, ErrorState, Loading, SectionTitle } from '../../src/components/Misc';
import { OtpBoxes } from '../../src/components/OtpBoxes';
import { Screen } from '../../src/components/Screen';
import { Text } from '../../src/components/Text';
import { useNotify } from '../../src/components/Toast';
import { TourTarget } from '../../src/components/TourTarget';
import { useGuide } from '../../src/hooks/useGuide';
import { qk, useNow } from '../../src/hooks/queries';
import { tCount, useT } from '../../src/i18n';
import { colors } from '../../src/theme/colors';
import { MIN_TOUCH, radius } from '../../src/theme/spacing';
import { toBn, toLatinDigits } from '../../src/utils/bangla';
import { formAndStrengthBn, medicineNames } from '../../src/utils/drug';
import { errorMessage } from '../../src/utils/errors';
import {
  minutesLeft,
  pharmacyOrderTotals,
  shouldCollectCash,
  statusLabelKey,
  statusTone,
  taka,
} from '../../src/utils/orders';

const DECLINE: DeclineReason[] = ['OUT_OF_STOCK', 'CLOSED', 'TOO_FAR', 'OTHER'];
const FAIL: FailReason[] = ['CUSTOMER_UNREACHABLE', 'CUSTOMER_REFUSED', 'NO_SHOW', 'OTHER'];
const HAVE = { bg: '#DDF3E6', fg: '#11643C' };

type Sheet = 'decline' | 'code' | 'fail' | null;

/**
 * One order, for the pharmacy: the customer's contact, the medicines with a Have / Don't have
 * choice each (prices are fixed), the cash to collect, and the one next step at the bottom:
 * accept, send out (or mark ready), enter the customer's code, or report a failed delivery.
 */
export default function PharmacyOrderDetail() {
  const t = useT();
  const qc = useQueryClient();
  const notify = useNotify();
  const now = useNow(30_000);
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = String(id);
  const [have, setHave] = useState<Record<string, boolean>>({});
  const [sheet, setSheet] = useState<Sheet>(null);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: qk.pharmacyOrder(orderId),
    queryFn: () => api.pharmacyOrders.get(orderId),
    refetchInterval: 30_000,
  });

  // Reset local availability toggles whenever the viewed order changes.
  useEffect(() => {
    setHave({});
    setSheet(null);
    setCode('');
    setCodeError(null);
    setMessage(null);
  }, [orderId]);

  // Every medicine starts as "have it": the owner only taps the ones the store lacks.
  useEffect(() => {
    if (data?.status === 'REQUESTED') {
      setHave((prev) =>
        Object.keys(prev).length
          ? prev
          : Object.fromEntries(data.items.map((i) => [i.drugId, true])),
      );
    }
  }, [data]);

  const step = useMutation({
    mutationFn: (run: () => Promise<PharmacyOrder>) => run(),
    onMutate: () => setMessage(null),
    onSuccess: (order) => {
      qc.setQueryData(qk.pharmacyOrder(orderId), order);
      void qc.invalidateQueries({ queryKey: qk.pharmacyOrders });
      void qc.invalidateQueries({ queryKey: qk.pharmacyMe }); // an answer updates the stock
      setSheet(null);
      setCode('');
      setCodeError(null);
      notify(t('orders.done'));
    },
    onError: (e) => {
      const details = (e instanceof ApiError ? e.details : undefined) as
        { attemptsLeft?: number; retryAfterMinutes?: number } | undefined;
      // Too many wrong codes: entering a code pauses for a few minutes, then works again.
      const lockedFor =
        e instanceof ApiError &&
        (e.code === 'RATE_LIMITED' || (e.code === 'INVALID_CODE' && details?.attemptsLeft === 0))
          ? Math.max(1, details?.retryAfterMinutes ?? 15)
          : null;
      if (lockedFor !== null && sheet === 'code') {
        setCodeError(t('orders.codeLocked', { min: toBn(lockedFor) }));
        return;
      }
      if (e instanceof ApiError && e.code === 'INVALID_CODE') {
        const left = details?.attemptsLeft;
        setCodeError(
          typeof left === 'number'
            ? tCount(t, 'orders.attemptsLeft', left)
            : t('errors.INVALID_CODE'),
        );
        return;
      }
      setSheet(null);
      setMessage(errorMessage(e, t));
      // Someone else (the customer, the sweep) moved it on: show where it is now.
      if (e instanceof ApiError && e.code === 'ORDER_STATE') void refetch();
    },
  });

  useGuide('shopOrder', data?.status === 'REQUESTED');
  useGuide('shopSend', data?.status === 'ACCEPTED');
  useGuide('shopCode', data?.status === 'OUT_FOR_DELIVERY' || data?.status === 'READY_FOR_PICKUP');

  if (!data) {
    return (
      <>
        <Header title={t('orders.title')} />
        <Screen edges={['bottom']}>
          {isLoading ? <Loading label={t('common.loading')} /> : null}
          {isError ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
        </Screen>
      </>
    );
  }

  const o = data;
  const delivery = o.fulfilment === 'DELIVERY';
  const requested = o.status === 'REQUESTED';
  const { haveCount, itemsTotal, deliveryFee, total } = pharmacyOrderTotals(o, have);
  const left = requested ? minutesLeft(o.expiresAt, now) : null;
  // How long the customer has to agree to the smaller order.
  const customerLeft = o.status === 'AWAITING_CUSTOMER' ? minutesLeft(o.expiresAt, now) : null;
  const closed = ![
    'REQUESTED',
    'AWAITING_CUSTOMER',
    'ACCEPTED',
    'OUT_FOR_DELIVERY',
    'READY_FOR_PICKUP',
  ].includes(o.status);

  const respond = () =>
    step.mutate(() =>
      api.pharmacyOrders.respond(
        o.id,
        o.items.map((i) => ({ drugId: i.drugId, available: have[i.drugId] ?? true })),
      ),
    );

  const footer = requested ? (
    <>
      <TourTarget id="shopOrder.accept">
        <Button
          label={
            haveCount === 0
              ? t('orders.noneAvailable')
              : haveCount < o.items.length
                ? tCount(t, 'orders.acceptSome', haveCount)
                : t('orders.accept')
          }
          size="lg"
          icon="check-circle-outline"
          variant={haveCount === 0 ? 'danger' : 'primary'}
          loading={step.isPending}
          onPress={respond}
        />
      </TourTarget>
      <TourTarget id="shopOrder.decline">
        <Button label={t('orders.decline')} variant="ghost" onPress={() => setSheet('decline')} />
      </TourTarget>
    </>
  ) : o.status === 'AWAITING_CUSTOMER' ? (
    <Button label={t('orders.decline')} variant="ghost" onPress={() => setSheet('decline')} />
  ) : o.status === 'ACCEPTED' ? (
    <>
      <TourTarget id="shopSend.send">
        <Button
          label={delivery ? t('orders.dispatchDelivery') : t('orders.dispatchPickup')}
          size="lg"
          icon={delivery ? 'moped-outline' : 'package-variant-closed-check'}
          loading={step.isPending}
          onPress={() => step.mutate(() => api.pharmacyOrders.dispatch(o.id))}
        />
      </TourTarget>
      <Button label={t('orders.decline')} variant="ghost" onPress={() => setSheet('decline')} />
    </>
  ) : o.status === 'OUT_FOR_DELIVERY' || o.status === 'READY_FOR_PICKUP' ? (
    <>
      <TourTarget id="shopCode.code">
        <Button
          label={t('orders.enterCode')}
          size="lg"
          icon="numeric"
          onPress={() => setSheet('code')}
        />
      </TourTarget>
      <TourTarget id="shopCode.failed">
        <Button
          label={delivery ? t('orders.failed') : t('orders.failedPickup')}
          variant="ghost"
          onPress={() => setSheet('fail')}
        />
      </TourTarget>
    </>
  ) : undefined;

  return (
    <>
      <Header title={t('orders.detailTitle', { code: o.code })} />
      <Screen edges={['bottom']} footer={footer}>
        {message ? <Banner icon="alert-circle-outline" text={message} /> : null}

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Badge label={t(`orders.status.${statusLabelKey(o)}`)} tone={statusTone(o.status)} />
          <Badge
            icon={delivery ? 'moped-outline' : 'storefront-outline'}
            tone="gray"
            label={delivery ? t('orders.delivery') : t('orders.pickup')}
          />
          {left !== null ? (
            <Badge
              icon="timer-sand"
              tone={left <= 10 ? 'red' : 'amber'}
              label={left > 0 ? t('orders.replyWithin', { min: toBn(left) }) : t('orders.replyNow')}
            />
          ) : null}
          {customerLeft !== null && customerLeft > 0 ? (
            <Badge
              icon="timer-sand"
              tone="amber"
              label={t('orders.customerWithin', { min: toBn(customerLeft) })}
            />
          ) : null}
        </View>

        {o.status === 'AWAITING_CUSTOMER' ? (
          <Banner icon="account-clock-outline" text={t('orders.waitingCustomer')} />
        ) : null}
        {closed ? (
          <Banner
            icon={
              o.status === 'DELIVERED' || o.status === 'COLLECTED'
                ? 'check-decagram'
                : 'information-outline'
            }
            tone={o.status === 'DELIVERED' || o.status === 'COLLECTED' ? 'mint' : undefined}
            text={t(`orders.closed.${statusLabelKey(o) as 'DELIVERED'}`)}
          />
        ) : null}

        <SectionTitle>{t('orders.customer')}</SectionTitle>
        <Card style={{ gap: 10 }}>
          {o.contactName || o.contactPhone ? (
            <>
              <Text variant="titleMedium">{o.contactName ?? ''}</Text>
              {o.contactPhone ? <Text variant="bodyLarge">{toBn(o.contactPhone)}</Text> : null}
              {o.address ? <Text variant="bodyLarge">{o.address}</Text> : null}
              {o.distanceKm !== null ? (
                <Text variant="caption">{t('order.km', { n: toBn(o.distanceKm) })}</Text>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                {o.contactPhone && !closed ? (
                  <TourTarget id="shopSend.call">
                    <Button
                      label={t('orders.call')}
                      icon="phone"
                      variant="secondary"
                      fullWidth={false}
                      onPress={() =>
                        void Linking.openURL(
                          `tel:${toLatinDigits(o.contactPhone!).replace(/\s+/g, '')}`,
                        )
                      }
                    />
                  </TourTarget>
                ) : null}
                {delivery && o.lat !== null && o.lng !== null && !closed ? (
                  <TourTarget id="shopSend.map">
                    <Button
                      label={t('orders.openMap')}
                      icon="map-marker-outline"
                      variant="secondary"
                      fullWidth={false}
                      onPress={() =>
                        void Linking.openURL(
                          `https://www.google.com/maps/search/?api=1&query=${o.lat},${o.lng}`,
                        )
                      }
                    />
                  </TourTarget>
                ) : null}
              </View>
            </>
          ) : (
            <Text variant="bodyMedium">{t('orders.contactHidden')}</Text>
          )}
          {o.note ? (
            <View style={{ gap: 2 }}>
              <Text variant="caption">{t('orders.note')}</Text>
              <Text variant="bodyLarge">{o.note}</Text>
            </View>
          ) : null}
        </Card>

        {o.prescription && o.prescription.length > 0 ? (
          <>
            <SectionTitle>{t('orders.prescription')}</SectionTitle>
            <Card style={{ gap: 8 }}>
              {o.prescription.map((p, i) => (
                <View key={`${p.brandName}-${i}`} style={{ flexDirection: 'row', gap: 10 }}>
                  <Icon name="file-document-outline" size={20} color={colors.primary} />
                  <Text variant="bodyLarge" style={{ flex: 1 }}>
                    {[
                      p.brandName,
                      p.strength,
                      toBn(p.pattern),
                      p.durationDays ? tCount(t, 'orders.days', p.durationDays) : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
              ))}
            </Card>
          </>
        ) : null}

        <SectionTitle>{t('orders.items')}</SectionTitle>
        {requested ? <Text variant="bodyMedium">{t('orders.markHint')}</Text> : null}
        {o.items.map((i, nth) => {
          const names = medicineNames(i.nameEn, i.nameBn);
          const yes = requested ? (have[i.drugId] ?? true) : i.available !== false;
          return (
            <Card key={i.drugId} style={{ gap: 10, opacity: yes ? 1 : 0.7 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text
                    variant="titleMedium"
                    style={yes ? undefined : { textDecorationLine: 'line-through' }}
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
              {requested ? (
                <TourTarget
                  id="shopOrder.have"
                  when={nth === 0}
                  style={{ flexDirection: 'row', gap: 8 }}
                >
                  <Choice
                    label={t('orders.have')}
                    selected={yes}
                    tone="have"
                    onPress={() => setHave((h) => ({ ...h, [i.drugId]: true }))}
                  />
                  <Choice
                    label={t('orders.dontHave')}
                    selected={!yes}
                    tone="lack"
                    onPress={() => setHave((h) => ({ ...h, [i.drugId]: false }))}
                  />
                </TourTarget>
              ) : i.available === false ? (
                <Badge label={t('orders.dontHave')} tone="red" />
              ) : null}
            </Card>
          );
        })}

        <Card style={{ gap: 8 }}>
          <Row label={t('orders.itemsTotal')} value={taka(itemsTotal)} />
          {delivery ? <Row label={t('orders.deliveryFee')} value={taka(deliveryFee)} /> : null}
          <View style={{ height: 1, backgroundColor: colors.outline }} />
          <Row label={t('orders.total')} value={taka(total)} strong />
          {shouldCollectCash(o.status, haveCount) ? (
            <Banner
              icon="cash"
              tone="mint"
              text={t('orders.collectCash', { amount: taka(total) })}
            />
          ) : null}
          <Text variant="caption">{t('orders.fixedPrice')}</Text>
        </Card>
      </Screen>

      <BottomSheet
        visible={sheet === 'decline'}
        onClose={() => setSheet(null)}
        title={t('orders.declineTitle')}
      >
        {DECLINE.map((r) => (
          <Button
            key={r}
            label={t(`orders.declineReason.${r}`)}
            variant="secondary"
            disabled={step.isPending}
            onPress={() => step.mutate(() => api.pharmacyOrders.decline(o.id, r))}
          />
        ))}
      </BottomSheet>

      <BottomSheet
        visible={sheet === 'fail'}
        onClose={() => setSheet(null)}
        title={t('orders.failTitle')}
      >
        {FAIL.map((r) => (
          <Button
            key={r}
            label={t(`orders.failReason.${r}`)}
            variant="secondary"
            disabled={step.isPending}
            onPress={() => step.mutate(() => api.pharmacyOrders.fail(o.id, r))}
          />
        ))}
      </BottomSheet>

      <BottomSheet
        visible={sheet === 'code'}
        onClose={() => {
          setSheet(null);
          setCodeError(null);
        }}
        title={t('orders.codeTitle')}
        footer={
          <Button
            label={t('orders.confirmCode')}
            size="lg"
            disabled={code.length !== 4 || step.isPending}
            loading={step.isPending}
            onPress={() => step.mutate(() => api.pharmacyOrders.complete(o.id, code))}
          />
        }
      >
        <Text variant="bodyLarge">{t('orders.codeBody')}</Text>
        <OtpBoxes
          value={code}
          onChange={(v) => {
            setCode(v);
            setCodeError(null);
          }}
          label={t('orders.codeLabel')}
          error={codeError ?? undefined}
          length={4}
          autoFocus
        />
      </BottomSheet>
    </>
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

function Choice({
  label,
  selected,
  tone,
  onPress,
}: {
  label: string;
  selected: boolean;
  tone: 'have' | 'lack';
  onPress: () => void;
}) {
  const on = tone === 'have' ? HAVE : { bg: colors.dangerSoft, fg: colors.emergency };
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        flex: 1,
        minHeight: MIN_TOUCH,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: selected ? on.fg : colors.outline,
        backgroundColor: selected ? on.bg : colors.surface,
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'row',
        gap: 6,
      }}
    >
      {selected ? (
        <Icon name={tone === 'have' ? 'check' : 'close'} size={20} color={on.fg} />
      ) : null}
      <Text variant="titleMedium" style={{ color: selected ? on.fg : colors.onSurface }}>
        {label}
      </Text>
    </Pressable>
  );
}
