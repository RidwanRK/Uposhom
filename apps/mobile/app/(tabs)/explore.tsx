import { useQuery } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { DrugBrand, NearbyPharmacy } from '@uposhom/shared';
import { api } from '../../src/api/endpoints';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
import { Badge } from '../../src/components/Chip';
import { Icon } from '../../src/components/Icon';
import {
  Disclaimer,
  EmptyState,
  ErrorState,
  IconTile,
  Loading,
  SectionTitle,
} from '../../src/components/Misc';
import { PressableScale } from '../../src/components/Motion';
import { Text } from '../../src/components/Text';
import { TextField } from '../../src/components/TextField';
import { useNotify } from '../../src/components/Toast';
import { tCount, useLang, useT } from '../../src/i18n';
import { defaultQty, useCart } from '../../src/store/cart';
import { useSession } from '../../src/store/session';
import { colors } from '../../src/theme/colors';
import { bilingualLabel, toBn } from '../../src/utils/bangla';
import { relativeAgoBn } from '../../src/utils/dates';
import { formAndStrengthBn, medicineNames, savingPercent } from '../../src/utils/drug';
import { formatMoneyBn } from '../../src/utils/bangla';
import { canStartOrderFromStore, EXPLORE_RADIUS_KM } from '../../src/utils/orders';

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

/** Screen 6: Generic drug finder and nearby pharmacy discovery. */
export default function Explore() {
  const t = useT();
  const [q, setQ] = useState('');
  const dq = useDebounced(q.trim(), 350);
  const [selected, setSelected] = useState<DrugBrand | null>(null);
  // Opened from another screen with a medicine in mind (Health history): start the search with it.
  const { q: linked } = useLocalSearchParams<{ q?: string }>();
  useEffect(() => {
    if (linked) {
      setQ(linked);
      setSelected(null);
    }
  }, [linked]);

  const search = useQuery({
    queryKey: ['drug-search', dq],
    enabled: dq.length >= 2,
    queryFn: () => api.drugs.search(dq),
  });

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={{ gap: 2 }}>
        <Text variant="displayLarge" accessibilityRole="header">
          {t('explore.heading')}
        </Text>
        <Text variant="bodyMedium">{t('explore.subtitle')}</Text>
      </View>
      <OrderBar />
      <TextField
        icon="magnify"
        value={q}
        onChangeText={(v) => {
          setQ(v);
          setSelected(null);
        }}
        placeholder={t('explore.search')}
        returnKeyType="search"
        accessibilityLabel={t('explore.search')}
      />

      {dq.length >= 2 && !selected ? (
        search.isLoading ? (
          <Loading />
        ) : search.isError ? (
          <ErrorState error={search.error} onRetry={() => void search.refetch()} />
        ) : (search.data?.results.length ?? 0) === 0 ? (
          <EmptyState icon="magnify-close" title={t('explore.none')} />
        ) : (
          <View style={{ gap: 8 }}>
            {search.data?.results.map((d) => (
              <PressableScale key={d.id} accessibilityRole="button" onPress={() => setSelected(d)}>
                <Card style={styles.result}>
                  <IconTile icon="pill" tint="mint" />
                  <View style={{ flex: 1 }}>
                    <Text variant="titleMedium">{medicineNames(d.nameEn, d.nameBn).primary}</Text>
                    <Text variant="bodyMedium">
                      {[medicineNames(d.nameEn, d.nameBn).secondary, d.generic]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                    <Text variant="caption">{formAndStrengthBn(d.form, d.strength)}</Text>
                  </View>
                  <Icon name="chevron-right" size={26} color="onSurfaceVariant" />
                </Card>
              </PressableScale>
            ))}
          </View>
        )
      ) : null}

      {selected ? <Comparison drug={selected} /> : null}

      <Pharmacies drug={selected} />
    </ScrollView>
  );
}

function Comparison({ drug }: { drug: DrugBrand }) {
  const t = useT();
  const lang = useLang();
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['generics', drug.id],
    queryFn: () => api.drugs.generics(drug.nameEn),
  });
  if (isLoading) return <Loading />;
  if (isError || !data) return <ErrorState error={error} onRetry={() => void refetch()} />;
  const original = data.original;
  return (
    <View style={{ gap: 12 }}>
      <SectionTitle>{t('explore.original')}</SectionTitle>
      <DrugCard drug={original} />
      <SectionTitle>{t('explore.alternatives')}</SectionTitle>
      {data.alternatives.length === 0 ? (
        <Text variant="bodyLarge">{t('explore.noAlternative')}</Text>
      ) : null}
      {data.alternatives.map((a) => {
        // Computed from the two indicative prices and labelled indicative. Never "bioequivalent".
        const pct = a.savingPercent ?? savingPercent(original.indicativePrice, a.indicativePrice);
        return <DrugCard key={a.id} drug={a} saving={pct} />;
      })}
      {/* The server's note is in Bangla; English uses the same advice from the dictionary. */}
      <Disclaimer text={(lang === 'bn' ? data.note : undefined) ?? t('explore.advisory')} />
    </View>
  );
}

/** The family account's way into ordering: what is in the order, and past orders. */
function OrderBar() {
  const t = useT();
  const canOrder = useSession((s) => s.user?.role === 'FAMILY_ADMIN');
  const count = useCart((s) => s.items.length);
  if (!canOrder) return null;
  return (
    <View style={{ gap: 8 }}>
      {count > 0 ? (
        <Button
          label={tCount(t, 'order.cartBar', count)}
          icon="cart-outline"
          onPress={() => router.push('/order/checkout')}
        />
      ) : null}
      <Button
        label={t('order.myOrders')}
        icon="clipboard-text-outline"
        variant="secondary"
        onPress={() => router.push('/orders')}
      />
    </View>
  );
}

function DrugCard({ drug, saving }: { drug: DrugBrand; saving?: number | null }) {
  const t = useT();
  const notify = useNotify();
  const canOrder = useSession((s) => s.user?.role === 'FAMILY_ADMIN');
  const add = useCart((s) => s.add);
  const names = medicineNames(drug.nameEn, drug.nameBn);
  return (
    <Card style={{ gap: 8 }} borderColor={saving ? colors.taken : undefined}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <IconTile icon="pill" tint={saving ? 'mint' : 'sky'} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="titleMedium">
            {names.primary} ({drug.manufacturer})
          </Text>
          <Text variant="bodyMedium">
            {[names.secondary, formAndStrengthBn(drug.form, drug.strength)]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
      </View>
      <Text variant="bodyLarge">
        {t('explore.price')} ({t('explore.indicative')}):{' '}
        <Text variant="monoSmall" style={{ fontSize: 14, lineHeight: 21, color: colors.onSurface }}>
          {/* 0 means the catalogue has no price. Solid forms are priced per piece; liquids,
              injections and the like per container (bottle, vial), so no unit is shown for them. */}
          {drug.indicativePrice > 0 ? formatMoneyBn(drug.indicativePrice) : '—'}
          {drug.indicativePrice > 0 && /^(tablet|capsule)/i.test(drug.form)
            ? t('explore.perPiece')
            : ''}
        </Text>
      </Text>
      {saving ? (
        <Badge
          tone="green"
          icon="tag-outline"
          label={`${t('explore.cheaperBadge', { n: toBn(saving) })} (${t('explore.indicative')})`}
        />
      ) : null}
      {canOrder && drug.indicativePrice > 0 ? (
        <Button
          label={t('order.add')}
          icon="cart-plus"
          variant="tonal"
          onPress={() => {
            const added = add(
              {
                drugId: drug.id,
                nameEn: drug.nameEn,
                nameBn: drug.nameBn,
                strength: drug.strength,
                form: drug.form,
                indicativePrice: drug.indicativePrice,
              },
              defaultQty(drug.form),
            );
            if (added) notify(t('order.added'));
            else notify(t('order.cartFull'), 'error');
          }}
        />
      ) : null}
    </Card>
  );
}

function Pharmacies({ drug }: { drug: DrugBrand | null }) {
  const t = useT();
  const drugId = drug?.id;
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [area, setArea] = useState('');
  const [denied, setDenied] = useState(false);
  const darea = useDebounced(area.trim(), 500);

  // If location was already allowed earlier, use it without asking again.
  useEffect(() => {
    void (async () => {
      try {
        const p = await Location.getForegroundPermissionsAsync();
        if (p.granted) await locate();
      } catch {
        // ignore
      }
    })();
  }, []);

  const locate = async () => {
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setDenied(true);
        return;
      }
      const pos =
        (await Location.getLastKnownPositionAsync()) ??
        (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }));
      setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      setDenied(false);
    } catch {
      setDenied(true);
    }
  };

  const ready = !!coords || darea.length > 0;
  const q = useQuery({
    queryKey: ['pharmacies', coords?.lat, coords?.lng, darea, drugId],
    enabled: ready,
    queryFn: () =>
      api.pharmacies.nearby({
        lat: coords?.lat,
        lng: coords?.lng,
        area: darea || undefined,
        drugId,
        radiusKm: EXPLORE_RADIUS_KM,
      }),
  });

  return (
    <View style={{ gap: 12 }}>
      <SectionTitle>{t('explore.pharmacies')}</SectionTitle>
      {!drugId ? <Text variant="bodyMedium">{t('explore.selectDrug')}</Text> : null}
      {denied ? (
        <Text variant="bodyMedium" style={{ color: colors.snooze }}>
          {t('explore.locationDenied')}
        </Text>
      ) : null}
      <TextField
        icon="map-marker-outline"
        value={area}
        onChangeText={setArea}
        placeholder={t('explore.areaPlaceholder')}
        accessibilityLabel={t('explore.findArea')}
      />
      {!coords ? (
        <Button
          label={t('explore.useLocation')}
          variant="secondary"
          icon="crosshairs-gps"
          onPress={locate}
        />
      ) : null}

      {!ready ? null : q.isLoading ? (
        <Loading />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (q.data?.pharmacies.length ?? 0) === 0 ? (
        <EmptyState
          icon="store-off-outline"
          title={t(drugId ? 'explore.noPharmacyWithDrug' : 'explore.noPharmacy')}
        />
      ) : (
        q.data?.pharmacies.map((p) => <PharmacyCard key={p.id} p={p} drug={drug} />)
      )}
      {drugId ? <Text variant="caption">{t('explore.stockNote')}</Text> : null}
    </View>
  );
}

/** A store near you. Ordering is online: the chosen medicine goes into the order, this store first. */
function PharmacyCard({ p, drug }: { p: NearbyPharmacy; drug: DrugBrand | null }) {
  const t = useT();
  const notify = useNotify();
  const canOrder = useSession((s) => s.user?.role === 'FAMILY_ADMIN');
  const add = useCart((s) => s.add);
  const cartCount = useCart((s) => s.items.length);
  const inOrder = useCart((s) => (drug ? s.items.some((i) => i.drugId === drug.id) : false));
  const orderHere = () => {
    if (!canStartOrderFromStore(drug, cartCount)) {
      notify(t('explore.selectDrug'));
      return;
    }
    if (drug && drug.indicativePrice > 0 && !inOrder) {
      add(
        {
          drugId: drug.id,
          nameEn: drug.nameEn,
          nameBn: drug.nameBn,
          strength: drug.strength,
          form: drug.form,
          indicativePrice: drug.indicativePrice,
        },
        defaultQty(drug.form),
      );
    }
    router.push({ pathname: '/order/checkout', params: { store: p.id } });
  };
  return (
    <Card style={{ gap: 10 }} borderColor={p.isPartner ? colors.primary : undefined}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <IconTile icon="storefront-outline" tint="peach" />
        <View style={{ flex: 1, gap: 4 }}>
          <Text variant="titleMedium">{p.name}</Text>
          {p.isPartner ? (
            <Badge
              tone="primary"
              icon="check-decagram"
              label={bilingualLabel(t('explore.partner'), 'Partner')}
            />
          ) : null}
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6 }}>
        <Icon name="map-marker-outline" size={20} color="onSurfaceVariant" />
        <Text variant="bodyMedium" style={{ flex: 1 }}>
          {p.address}
          {p.distanceKm != null ? ` · ${toBn(p.distanceKm)} ${t('explore.km')}` : ''}
        </Text>
      </View>
      {p.stockStatus ? (
        <View style={{ gap: 4 }}>
          {p.stockStatus === 'IN_STOCK' ? (
            <Badge
              tone="green"
              icon="check-circle"
              label={bilingualLabel(t('explore.inStock'), 'In Stock')}
            />
          ) : (
            <Badge tone="red" icon="close-circle" label={t('explore.outOfStock')} />
          )}
          {p.stockUpdatedAt ? (
            <Text variant="caption">
              {t('explore.updated', { when: relativeAgoBn(p.stockUpdatedAt) })}
            </Text>
          ) : null}
        </View>
      ) : null}
      {canOrder ? (
        <Button label={t('order.orderOnline')} icon="cart-arrow-right" onPress={orderHere} />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 16, gap: 18, paddingBottom: 32 },
  result: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
