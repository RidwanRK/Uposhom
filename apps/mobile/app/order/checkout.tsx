import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import type { Fulfilment, QuoteStore } from '@uposhom/shared';
import { api } from '../../src/api/endpoints';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
import { Badge } from '../../src/components/Chip';
import { Header } from '../../src/components/Header';
import { Icon } from '../../src/components/Icon';
import { MapPicker } from '../../src/components/MapPicker';
import type { LatLng } from '../../src/components/MapPicker.types';
import {
  Banner,
  EmptyState,
  ErrorState,
  IconTile,
  Loading,
  SectionTitle,
} from '../../src/components/Misc';
import { PrescriptionPicker } from '../../src/components/PrescriptionPicker';
import { Screen } from '../../src/components/Screen';
import { Segmented } from '../../src/components/Segmented';
import { Text } from '../../src/components/Text';
import { TextField } from '../../src/components/TextField';
import { useNotify } from '../../src/components/Toast';
import { TourTarget } from '../../src/components/TourTarget';
import { useGuide } from '../../src/hooks/useGuide';
import { qk } from '../../src/hooks/queries';
import { useT } from '../../src/i18n';
import { useCart } from '../../src/store/cart';
import { useSession } from '../../src/store/session';
import { colors } from '../../src/theme/colors';
import { MIN_TOUCH, radius } from '../../src/theme/spacing';
import { toBn, toLatinDigits } from '../../src/utils/bangla';
import { addressOf, currentLocation } from '../../src/utils/currentLocation';
import { formAndStrengthBn, medicineNames } from '../../src/utils/drug';
import { errorMessage } from '../../src/utils/errors';
import {
  localBdMobile,
  orderLinesEqual,
  orderStoresForCheckout,
  pickDefaultStore,
  taka,
  validateCheckoutForm,
} from '../../src/utils/orders';

/**
 * Ordering, on one screen: the medicines (quantities can change), delivery or pickup, contact
 * details, an optional prescription, then the stores that can take it with their fixed totals.
 * The best store is chosen already; placing the order sends it there for cash on delivery.
 */
export default function Checkout() {
  const t = useT();
  const qc = useQueryClient();
  const notify = useNotify();
  const user = useSession((s) => s.user);
  const { items, contact, setQty, remove, clear, setContact } = useCart();

  const [fulfilment, setFulfilment] = useState<Fulfilment>('DELIVERY');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  /** The phone only knew roughly where it is: the spot needs a look on the map. */
  const [rough, setRough] = useState(false);
  const [locateFailed, setLocateFailed] = useState(false);
  /** Counts the spots asked for, so a slow location reading never replaces a newer choice. */
  const spot = useRef(0);
  /** The address last filled from a spot: until it is edited, a new spot may replace it. */
  const filled = useRef('');
  /** What to say under the address after it was filled from a spot. */
  const [placeNote, setPlaceNote] = useState<'addressFilled' | 'addressUnknown' | null>(null);
  const [picking, setPicking] = useState(false);
  const [name, setName] = useState(contact.name || user?.name || '');
  const [phone, setPhone] = useState(contact.phone || localBdMobile(user?.msisdn));
  const [address, setAddress] = useState(contact.address);
  const [note, setNote] = useState('');
  const [prescriptionId, setPrescriptionId] = useState<string | null>(null);
  // When retrying after a decline/expiry, `exclude` deprioritizes the store that couldn't take it.
  const params = useLocalSearchParams<{ exclude?: string }>();
  const excludeStoreId = typeof params.exclude === 'string' ? params.exclude : null;
  const [storeId, setStoreId] = useState<string | null>(null);
  const [touched, setTouched] = useState<{ name?: boolean; phone?: boolean; address?: boolean }>(
    {},
  );
  const [message, setMessage] = useState<string | null>(null);

  const delivery = fulfilment === 'DELIVERY';
  const lines = useMemo(() => items.map((i) => ({ drugId: i.drugId, qty: i.qty })), [items]);
  // Debounce quote refetches while the customer taps +/- on quantities so we don't fire a network
  // call per tap. Keep previous quote data visible until the debounced quote settles.
  const [quoteLines, setQuoteLines] = useState(lines);
  useEffect(() => {
    const id = setTimeout(() => setQuoteLines(lines), 450);
    return () => clearTimeout(id);
  }, [lines]);

  // The address box is filled from a spot as a starting point. `replace` is only for "Use my current
  // location": anywhere else, what the customer typed or used last time is never overwritten.
  const describe = async (point: LatLng, replace: boolean) => {
    const own = (text: string) => !!text.trim() && text !== filled.current;
    if (!replace && own(address)) return;
    const line = await addressOf(point);
    if (line) {
      const before = filled.current;
      filled.current = line;
      setAddress((now) => (replace || !now.trim() || now === before ? line : now));
    }
    if (line || replace) setPlaceNote(line ? 'addressFilled' : 'addressUnknown');
  };

  const pickOnMap = async (point: LatLng) => {
    spot.current++;
    setPicking(false);
    setLocating(false);
    setLocateFailed(false);
    setCoords(point);
    setPlaceNote(null);
    setRough(false);
    await describe(point, false);
  };

  const locateMe = async (asked: boolean) => {
    const turn = ++spot.current;
    setLocating(true);
    setLocateFailed(false);
    const found = await currentLocation();
    // A spot was chosen on the map while the phone was still looking: that one stands.
    if (turn !== spot.current) return;
    if (found) {
      setCoords(found.point);
      setRough(found.rough);
      await describe(found.point, asked);
    } else if (asked) {
      setLocateFailed(true);
    }
    if (turn === spot.current) setLocating(false);
  };

  // Use the location straight away if it was allowed before.
  useEffect(() => {
    void Location.getForegroundPermissionsAsync()
      .then((p) => (p.granted ? locateMe(false) : undefined))
      .catch(() => undefined);
  }, []);

  const quote = useQuery({
    queryKey: ['orderQuote', fulfilment, coords?.lat, coords?.lng, quoteLines],
    enabled: quoteLines.length > 0 && (!delivery || !!coords),
    placeholderData: (prev) => prev,
    queryFn: () =>
      api.orders.quote({
        items: quoteLines,
        fulfilment,
        ...(coords ? { lat: coords.lat, lng: coords.lng } : {}),
      }),
  });

  const prescriptions = useQuery({
    queryKey: qk.prescriptions,
    queryFn: () => api.orders.prescriptions(),
  });
  // A switched-off prescription is not offered (the server refuses it too).
  const attachable = (prescriptions.data?.prescriptions ?? []).filter((p) => p.active !== false);

  const stores = useMemo(
    () => orderStoresForCheckout(quote.data?.stores ?? [], excludeStoreId),
    [quote.data?.stores, excludeStoreId],
  );
  // The best non-excluded store is chosen until the customer picks another.
  const chosen: QuoteStore | undefined = pickDefaultStore(stores, storeId, excludeStoreId);

  const place = useMutation({
    mutationFn: () => {
      if (!chosen) throw new Error('no store');
      return api.orders.create({
        pharmacyId: chosen.pharmacyId,
        items: lines,
        fulfilment,
        contactName: name.trim(),
        contactPhone: toLatinDigits(phone).replace(/[\s-]/g, ''),
        ...(delivery && coords
          ? { address: address.trim(), lat: coords.lat, lng: coords.lng }
          : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
        ...(prescriptionId ? { prescriptionId } : {}),
      });
    },
    onMutate: () => setMessage(null),
    onSuccess: (order) => {
      setContact({ name: name.trim(), phone: phone.trim(), address: address.trim() });
      clear();
      void qc.invalidateQueries({ queryKey: qk.orders });
      notify(t('order.placed'));
      router.replace(`/orders/${order.id}`);
    },
    onError: (e) => setMessage(errorMessage(e, t)),
  });

  const validation = validateCheckoutForm({ name, phone, address, delivery });
  const quoteStale = !orderLinesEqual(lines, quoteLines) || quote.isFetching;
  const ready =
    !!chosen &&
    chosen.total !== null &&
    !quoteStale &&
    validation.isValid &&
    (!delivery || !!coords);

  useGuide('checkout', items.length > 0);

  if (items.length === 0) {
    return (
      <>
        <Header title={t('order.checkoutTitle')} />
        <Screen edges={['bottom']}>
          <EmptyState
            icon="cart-outline"
            title={t('order.empty')}
            actionLabel={t('order.findMedicines')}
            onAction={() => router.replace('/(tabs)/explore')}
          />
        </Screen>
      </>
    );
  }

  return (
    <>
      <Header title={t('order.checkoutTitle')} />
      <Screen
        edges={['bottom']}
        footer={
          <TourTarget id="checkout.place">
            <Button
              label={
                chosen?.total != null
                  ? t('order.place', { amount: taka(chosen.total) })
                  : t('order.findStores')
              }
              size="lg"
              icon="send-outline"
              disabled={!ready}
              loading={place.isPending || quoteStale}
              onPress={() => place.mutate()}
            />
          </TourTarget>
        }
      >
        {message ? <Banner icon="alert-circle-outline" text={message} /> : null}

        <SectionTitle>{`${toBn(1)}. ${t('order.stepMedicines')}`}</SectionTitle>
        {items.map((i, nth) => {
          const names = medicineNames(i.nameEn, i.nameBn);
          return (
            <Card key={i.drugId} style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <IconTile icon="pill" tint="mint" />
                <View style={{ flex: 1 }}>
                  <Text variant="titleMedium">{names.primary}</Text>
                  <Text variant="bodyMedium">
                    {[names.secondary, formAndStrengthBn(i.form, i.strength)]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                  <Text variant="caption">
                    {t('order.estimate', {
                      amount: taka(Math.round(i.indicativePrice * i.qty * 100) / 100),
                    })}
                  </Text>
                </View>
              </View>
              <TourTarget
                id="checkout.quantity"
                when={nth === 0}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
              >
                <Step
                  icon="minus"
                  label={t('order.less')}
                  onPress={() => (i.qty <= 1 ? remove(i.drugId) : setQty(i.drugId, i.qty - 1))}
                />
                <Text variant="titleLarge" style={{ minWidth: 56, textAlign: 'center' }}>
                  {toBn(i.qty)}
                </Text>
                <Step
                  icon="plus"
                  label={t('order.more')}
                  onPress={() => setQty(i.drugId, i.qty + 1)}
                />
                <View style={{ flex: 1 }} />
                <Button
                  label={t('order.remove')}
                  variant="ghost"
                  fullWidth={false}
                  onPress={() => remove(i.drugId)}
                />
              </TourTarget>
            </Card>
          );
        })}

        <SectionTitle>{`${toBn(2)}. ${t('order.stepHow')}`}</SectionTitle>
        <TourTarget id="checkout.how">
          <Segmented
            value={fulfilment}
            onChange={(v) => {
              setFulfilment(v);
              setStoreId(null);
            }}
            options={[
              { value: 'DELIVERY', label: t('order.delivery') },
              { value: 'PICKUP', label: t('order.pickup') },
            ]}
          />
        </TourTarget>
        <Card style={{ gap: 12 }}>
          {delivery && !coords ? (
            <Text variant="bodyMedium">{t('order.locationNeeded')}</Text>
          ) : null}
          <TourTarget id="checkout.here">
            <Button
              label={t('order.useCurrent')}
              icon="crosshairs-gps"
              variant="tonal"
              loading={locating}
              onPress={() => void locateMe(true)}
            />
          </TourTarget>
          {locateFailed ? <Banner text={t('order.locationFailed')} /> : null}
          <TourTarget id="checkout.map">
            <Button
              label={coords ? t('order.changeOnMap') : t('order.pickOnMap')}
              icon={coords ? 'check-circle-outline' : 'map-marker-radius-outline'}
              variant="secondary"
              onPress={() => setPicking(true)}
            />
          </TourTarget>
          <MapPicker
            visible={picking}
            initial={coords}
            title={t('order.mapTitle')}
            onClose={() => setPicking(false)}
            onConfirm={(p) => void pickOnMap(p)}
          />
          {rough && coords ? <Banner text={t('order.locationRough')} /> : null}
          {delivery ? (
            <TextField
              label={t('order.address')}
              value={address}
              onChangeText={(v) => {
                setAddress(v);
                setPlaceNote(null);
                setTouched((prev) => ({ ...prev, address: true }));
              }}
              onBlur={() => setTouched((prev) => ({ ...prev, address: true }))}
              hint={placeNote ? t(`order.${placeNote}`) : undefined}
              error={
                touched.address && validation.addressMissing
                  ? t('order.addressRequired')
                  : undefined
              }
              multiline
            />
          ) : null}
          <TextField
            label={t('order.name')}
            value={name}
            onChangeText={(v) => {
              setName(v);
              setTouched((prev) => ({ ...prev, name: true }));
            }}
            onBlur={() => setTouched((prev) => ({ ...prev, name: true }))}
            error={
              touched.name && validation.nameMissing ? t('auth.signup.nameRequired') : undefined
            }
          />
          <TextField
            label={t('order.phone')}
            value={phone}
            onChangeText={(v) => {
              setPhone(v);
              setTouched((prev) => ({ ...prev, phone: true }));
            }}
            onBlur={() => setTouched((prev) => ({ ...prev, phone: true }))}
            keyboardType="phone-pad"
            hint={t('order.phoneHint')}
            error={
              (touched.phone || phone.trim().length > 0) && validation.phoneInvalid
                ? t('auth.phone.invalid')
                : undefined
            }
          />
          <TextField label={t('order.note')} value={note} onChangeText={setNote} />
        </Card>

        {attachable.length > 0 ? (
          <TourTarget id="checkout.prescription">
            <PrescriptionPicker
              prescriptions={attachable}
              selectedId={prescriptionId}
              onSelect={setPrescriptionId}
            />
          </TourTarget>
        ) : null}

        <SectionTitle>{`${toBn(3)}. ${t('order.stepStore')}`}</SectionTitle>
        {delivery && !coords ? <Text variant="bodyMedium">{t('order.locationNeeded')}</Text> : null}
        {quote.isFetching && !quote.data ? <Loading label={t('common.loading')} /> : null}
        {quote.isError ? (
          <ErrorState error={quote.error} onRetry={() => void quote.refetch()} />
        ) : null}
        {quote.data && stores.length === 0 ? (
          <EmptyState
            icon="store-off-outline"
            title={t(delivery ? 'order.noStores' : 'order.noStoresPickup')}
          />
        ) : null}
        {stores.map((s, nth) => (
          <TourTarget key={s.pharmacyId} id="checkout.store" when={nth === 0}>
            <StoreChoice
              store={s}
              selected={chosen?.pharmacyId === s.pharmacyId}
              onPress={() => setStoreId(s.pharmacyId)}
            />
          </TourTarget>
        ))}

        {chosen && chosen.total !== null ? (
          <Card style={{ gap: 8 }}>
            <Row label={t('order.medicinesTotal')} value={taka(chosen.itemsTotal)} />
            {delivery && chosen.deliveryFee !== null ? (
              <Row label={t('order.deliveryFee')} value={taka(chosen.deliveryFee)} />
            ) : null}
            <View style={{ height: 1, backgroundColor: colors.outline }} />
            <Row label={t('order.total')} value={taka(chosen.total)} strong />
            <Banner icon="cash" tone="mint" text={t('order.cash')} />
            <Text variant="caption">{t('order.fixedPrice')}</Text>
            <Text variant="caption">{t('order.share', { store: chosen.name })}</Text>
          </Card>
        ) : null}
      </Screen>
    </>
  );
}

function StoreChoice({
  store,
  selected,
  onPress,
}: {
  store: QuoteStore;
  selected: boolean;
  onPress: () => void;
}) {
  const t = useT();
  const all = store.inStockCount === store.itemCount;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${store.name}, ${store.total !== null ? taka(store.total) : ''}`}
      onPress={onPress}
    >
      <Card style={{ gap: 8 }} borderColor={selected ? colors.primary : undefined}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Icon
            name={selected ? 'radiobox-marked' : 'radiobox-blank'}
            size={26}
            color={selected ? colors.primary : colors.onSurfaceVariant}
          />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="titleMedium">{store.name}</Text>
            <Text variant="bodyMedium">
              {[
                store.address,
                store.distanceKm !== null ? t('order.km', { n: toBn(store.distanceKm) }) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
          {store.total !== null ? <Text variant="titleLarge">{taka(store.total)}</Text> : null}
        </View>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Badge
            tone={all ? 'green' : 'amber'}
            icon={all ? 'check-circle-outline' : 'package-variant'}
            label={
              all
                ? t('order.hasAll')
                : t('order.hasSome', {
                    n: toBn(store.inStockCount),
                    total: toBn(store.itemCount),
                  })
            }
          />
          {store.isPartner ? (
            <Badge tone="primary" icon="check-decagram" label={t('order.partner')} />
          ) : null}
          {store.deliveryFee !== null ? (
            <Badge tone="gray" icon="moped-outline" label={taka(store.deliveryFee)} />
          ) : null}
        </View>
      </Card>
    </Pressable>
  );
}

function Step({
  icon,
  label,
  onPress,
}: {
  icon: 'minus' | 'plus';
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        width: MIN_TOUCH,
        height: MIN_TOUCH,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: colors.outline,
        backgroundColor: colors.surface,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={icon} size={24} color={colors.primary} />
    </Pressable>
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
