import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import type { MyPharmacyResponse, StockStatus } from '@uposhom/shared';
import { api } from '../../src/api/endpoints';
import { Card } from '../../src/components/Card';
import { Header } from '../../src/components/Header';
import { Icon } from '../../src/components/Icon';
import {
  Banner,
  EmptyState,
  ErrorState,
  IconTile,
  Loading,
  SectionTitle,
} from '../../src/components/Misc';
import { Segmented } from '../../src/components/Segmented';
import { AnimatedSwitch } from '../../src/components/Switch56';
import { Text } from '../../src/components/Text';
import { TextField } from '../../src/components/TextField';
import { qk } from '../../src/hooks/queries';
import { useT } from '../../src/i18n';
import { colors } from '../../src/theme/colors';
import { MIN_TOUCH } from '../../src/theme/spacing';
import { relativeAgoBn } from '../../src/utils/dates';
import { formAndStrengthBn, medicineNames } from '../../src/utils/drug';
import { errorMessage } from '../../src/utils/errors';
import { filterStockRows, type StockFilter } from '../../src/utils/pharmacyProfile';

/** Soft green with dark green text (6.2:1). */
const IN_STOCK = { bg: colors.takenSoft, fg: colors.onTakenSoft };

type StockRow = MyPharmacyResponse['stock'][number];
type StockChange = {
  drug: Pick<StockRow, 'drugId' | 'nameEn' | 'nameBn' | 'strength'>;
  status: StockStatus;
};

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

/**
 * Pharmacy tab 1: the store's medicines with a large In Stock / Out of Stock toggle. Typing also
 * searches the full drug catalogue, so an owner can add medicines the store has not listed yet
 * (a new store starts with none).
 */
export default function Stock() {
  const t = useT();
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<StockFilter>('ALL');
  const dq = useDebounced(q.trim(), 350);
  const [message, setMessage] = useState<string | null>(null);
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: qk.pharmacyMe,
    queryFn: () => api.pharmacies.me(),
  });
  const catalogue = useQuery({
    queryKey: ['drug-search', dq],
    enabled: dq.length >= 2,
    queryFn: () => api.drugs.search(dq),
  });

  const toggle = useMutation({
    mutationFn: ({ drug, status }: StockChange) => api.pharmacies.setStock(drug.drugId, status),
    // Optimistic: the switch moves at once (a new medicine joins the list) and rolls back if the
    // server refuses.
    onMutate: async ({ drug, status }) => {
      setMessage(null);
      await qc.cancelQueries({ queryKey: qk.pharmacyMe });
      const prev = qc.getQueryData<MyPharmacyResponse>(qk.pharmacyMe);
      if (prev) {
        const updatedAt = new Date().toISOString();
        const known = prev.stock.some((r) => r.drugId === drug.drugId);
        qc.setQueryData<MyPharmacyResponse>(qk.pharmacyMe, {
          ...prev,
          stock: known
            ? prev.stock.map((r) => (r.drugId === drug.drugId ? { ...r, status, updatedAt } : r))
            : [...prev.stock, { ...drug, status, updatedAt }],
        });
      }
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.pharmacyMe, ctx.prev);
      setMessage(errorMessage(e, t));
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: qk.pharmacyMe }),
  });

  const rows = useMemo(
    () => filterStockRows(data?.stock ?? [], q, filter),
    [data, q, filter],
  );

  /** Catalogue matches the store has not listed yet. */
  const additions = useMemo(() => {
    if (q.trim().length < 2) return [];
    const listed = new Set((data?.stock ?? []).map((r) => r.drugId));
    return (catalogue.data?.results ?? []).filter((d) => !listed.has(d.id));
  }, [catalogue.data, data, q]);

  const searching = q.trim().length >= 2;
  const nothingFound =
    data && rows.length === 0 && additions.length === 0 && (!searching || !catalogue.isFetching);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Header title={t('pharmacy.stockTitle')} noBack />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4, gap: 12, paddingBottom: 32 }}
        keyboardShouldPersistTaps="handled"
      >
        <TextField
          icon="magnify"
          value={q}
          onChangeText={setQ}
          placeholder={t('pharmacy.stockSearch')}
          accessibilityLabel={t('pharmacy.stockSearch')}
          trailing={
            q.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('pharmacy.clearSearch')}
                onPress={() => setQ('')}
                hitSlop={10}
              >
                <Icon name="close-circle" size={22} color={colors.onSurfaceVariant} />
              </Pressable>
            ) : undefined
          }
        />
        {data && data.stock.length > 0 ? (
          <Segmented
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'ALL', label: t('pharmacy.stockAll') },
              { value: 'IN_STOCK', label: t('pharmacy.inStock') },
              { value: 'OUT_OF_STOCK', label: t('pharmacy.outOfStock') },
            ]}
          />
        ) : null}
        {message ? <Banner icon="alert-circle-outline" text={message} /> : null}
        {isLoading ? <Loading label={t('common.loading')} /> : null}
        {isError && !data ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
        {data && data.stock.length === 0 && !searching ? (
          <Banner icon="information-outline" text={t('pharmacy.stockEmptyHint')} />
        ) : null}
        {nothingFound && (searching || data.stock.length > 0) ? (
          <EmptyState icon="package-variant" title={t('explore.none')} />
        ) : null}
        {rows.map((r) => {
          const inStock = r.status === 'IN_STOCK';
          const names = medicineNames(r.nameEn, r.nameBn);
          return (
            <Card key={r.drugId} style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <IconTile icon="pill" tint={inStock ? 'mint' : 'rose'} />
                <View style={{ flex: 1 }}>
                  <Text variant="titleMedium">{names.primary}</Text>
                  <Text variant="bodyMedium">
                    {[names.secondary, formAndStrengthBn(undefined, r.strength)]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                  {r.updatedAt ? (
                    <Text variant="caption">
                      {t('pharmacy.updated', { when: relativeAgoBn(r.updatedAt) })}
                    </Text>
                  ) : null}
                </View>
              </View>
              <Pressable
                accessibilityRole="switch"
                accessibilityState={{ checked: inStock }}
                accessibilityLabel={`${names.primary} ${inStock ? t('pharmacy.inStock') : t('pharmacy.outOfStock')}`}
                onPress={() =>
                  toggle.mutate({ drug: r, status: inStock ? 'OUT_OF_STOCK' : 'IN_STOCK' })
                }
                style={{
                  minHeight: MIN_TOUCH + 4,
                  borderRadius: 999,
                  paddingLeft: 18,
                  paddingRight: 12,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  backgroundColor: inStock ? IN_STOCK.bg : colors.emergencySoft,
                  borderWidth: 1.5,
                  borderColor: inStock ? 'rgba(0,108,75,0.3)' : 'rgba(186,26,26,0.3)',
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Icon
                    name={inStock ? 'check-circle' : 'close-circle'}
                    size={20}
                    color={inStock ? IN_STOCK.fg : colors.onEmergencySoft}
                  />
                  <Text
                    variant="labelLarge"
                    style={{ color: inStock ? IN_STOCK.fg : colors.onEmergencySoft }}
                  >
                    {inStock ? t('pharmacy.inStock') : t('pharmacy.outOfStock')}
                  </Text>
                </View>
                <AnimatedSwitch value={inStock} />
              </Pressable>
            </Card>
          );
        })}
        {searching && catalogue.isFetching && additions.length === 0 ? (
          <Loading label={t('common.loading')} />
        ) : null}
        {searching && catalogue.isError ? (
          <ErrorState error={catalogue.error} onRetry={() => void catalogue.refetch()} />
        ) : null}
        {additions.length > 0 ? <SectionTitle>{t('pharmacy.fromCatalogue')}</SectionTitle> : null}
        {additions.map((d) => {
          const names = medicineNames(d.nameEn, d.nameBn);
          return (
            <Card key={d.id} style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <IconTile icon="pill" tint="sky" />
                <View style={{ flex: 1 }}>
                  <Text variant="titleMedium">{names.primary}</Text>
                  <Text variant="bodyMedium">
                    {[names.secondary, formAndStrengthBn(d.form, d.strength)]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                  {d.manufacturer ? <Text variant="caption">{d.manufacturer}</Text> : null}
                </View>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${names.primary} ${t('pharmacy.addInStock')}`}
                onPress={() =>
                  toggle.mutate({
                    drug: {
                      drugId: d.id,
                      nameEn: d.nameEn,
                      nameBn: d.nameBn,
                      strength: d.strength,
                    },
                    status: 'IN_STOCK',
                  })
                }
                style={{
                  minHeight: MIN_TOUCH + 4,
                  borderRadius: 999,
                  paddingHorizontal: 18,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  backgroundColor: colors.surface,
                  borderWidth: 1.5,
                  borderColor: colors.taken,
                }}
              >
                <Icon name="plus" size={22} color={IN_STOCK.fg} />
                <Text variant="titleMedium" style={{ color: IN_STOCK.fg }}>
                  {t('pharmacy.addInStock')}
                </Text>
              </Pressable>
            </Card>
          );
        })}
      </ScrollView>
    </View>
  );
}
