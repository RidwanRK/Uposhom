import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { DrugBrand } from '@uposhom/shared';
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
import { TourScrollView, TourTarget } from '../../src/components/TourTarget';
import { useGuide } from '../../src/hooks/useGuide';
import { tCount, useLang, useT } from '../../src/i18n';
import { defaultQty, useCart } from '../../src/store/cart';
import { useSession } from '../../src/store/session';
import { colors } from '../../src/theme/colors';
import { formatMoneyBn, toBn } from '../../src/utils/bangla';
import { formAndStrengthBn, medicineNames, savingPercent } from '../../src/utils/drug';

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

/** Screen 6 (Services): find a medicine, compare cheaper generics and order. */
export default function Explore() {
  const t = useT();
  const [q, setQ] = useState('');
  const dq = useDebounced(q.trim(), 350);
  const [selected, setSelected] = useState<DrugBrand | null>(null);

  const search = useQuery({
    queryKey: ['drug-search', dq],
    enabled: dq.length >= 2,
    queryFn: () => api.drugs.search(dq),
  });

  return (
    <TourScrollView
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
      <TourTarget id="explore.search">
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
      </TourTarget>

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
    </TourScrollView>
  );
}

function Comparison({ drug }: { drug: DrugBrand }) {
  const t = useT();
  const lang = useLang();
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['generics', drug.id],
    queryFn: () => api.drugs.generics(drug.nameEn),
  });
  const canOrder = useSession((s) => s.user?.role === 'FAMILY_ADMIN');
  useGuide('compare', canOrder && !!data && data.original.indicativePrice > 0);
  if (isLoading) return <Loading />;
  if (isError || !data) return <ErrorState error={error} onRetry={() => void refetch()} />;
  const original = data.original;
  return (
    <View style={{ gap: 12 }}>
      <SectionTitle>{t('explore.original')}</SectionTitle>
      <DrugCard drug={original} guided />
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
  useGuide('cart', canOrder && count > 0);
  if (!canOrder) return null;
  return (
    <View style={{ gap: 8 }}>
      {count > 0 ? (
        <TourTarget id="cart.open">
          <Button
            label={tCount(t, 'order.cartBar', count)}
            icon="cart-outline"
            onPress={() => router.push('/order/checkout')}
          />
        </TourTarget>
      ) : null}
      <TourTarget id="explore.orders">
        <Button
          label={t('order.myOrders')}
          icon="clipboard-text-outline"
          variant="secondary"
          onPress={() => router.push('/orders')}
        />
      </TourTarget>
    </View>
  );
}

function DrugCard({
  drug,
  saving,
  guided = false,
}: {
  drug: DrugBrand;
  saving?: number | null;
  /** The card whose button the guide points at. */
  guided?: boolean;
}) {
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
        <TourTarget id="compare.add" when={guided}>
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
        </TourTarget>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 16, gap: 18, paddingBottom: 32 },
  result: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
