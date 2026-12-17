import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { MyPharmacyResponse, StockStatus } from '@uposhom/shared';
import { api } from '../../src/api/endpoints';
import { Button } from '../../src/components/Button';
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
import { ScanSourceSheet } from '../../src/components/ScanSourceSheet';
import { Segmented } from '../../src/components/Segmented';
import { AnimatedSwitch } from '../../src/components/Switch56';
import { Text } from '../../src/components/Text';
import { TextField } from '../../src/components/TextField';
import { TourScrollView, TourTarget } from '../../src/components/TourTarget';
import { useGuide } from '../../src/hooks/useGuide';
import { qk } from '../../src/hooks/queries';
import { useStockUpload } from '../../src/hooks/useStockUpload';
import { useT } from '../../src/i18n';
import { useStockReview } from '../../src/store/stockReview';
import { colors, type TintName } from '../../src/theme/colors';
import { MIN_TOUCH, radius } from '../../src/theme/spacing';
import { toBn } from '../../src/utils/bangla';
import { relativeAgoBn } from '../../src/utils/dates';
import { formAndStrengthBn, medicineNames } from '../../src/utils/drug';
import { errorMessage } from '../../src/utils/errors';
import { filterStockRows, type StockFilter } from '../../src/utils/pharmacyProfile';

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
 * Pharmacy tab 1: the store's medicines as one dense list, a row each with a switch at the end (the
 * item-availability list of food-delivery and shop partner apps). The search box and the filter, with
 * a count on each choice, stay in place while the list scrolls. Typing also searches the full drug
 * catalogue, so an owner can add medicines the store has not listed yet (a new store starts with
 * none). For many at once, an Excel or CSV file or a photo of any list goes to the review screen.
 */
export default function Stock() {
  const t = useT();
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<StockFilter>('ALL');
  const dq = useDebounced(q.trim(), 350);
  const [message, setMessage] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const waiting = useStockReview((s) => s.rows.length);
  const startReview = useStockReview((s) => s.start);
  const upload = useStockUpload((res) => {
    startReview(res);
    router.push('/pharmacy-stock/review');
  });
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

  const rows = useMemo(() => filterStockRows(data?.stock ?? [], q, filter), [data, q, filter]);

  const counts = useMemo(() => {
    const stock = data?.stock ?? [];
    const inStock = stock.filter((r) => r.status === 'IN_STOCK').length;
    return { all: stock.length, inStock, out: stock.length - inStock };
  }, [data]);

  /** Catalogue matches the store has not listed yet. */
  const additions = useMemo(() => {
    if (q.trim().length < 2) return [];
    const listed = new Set((data?.stock ?? []).map((r) => r.drugId));
    return (catalogue.data?.results ?? []).filter((d) => !listed.has(d.id));
  }, [catalogue.data, data, q]);

  const searching = q.trim().length >= 2;
  useGuide('shopStock', rows.length > 0 && !searching);
  const nothingFound =
    data && rows.length === 0 && additions.length === 0 && (!searching || !catalogue.isFetching);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Header title={t('pharmacy.stockTitle')} noBack />
      <View style={styles.tools}>
        <TourTarget id="shop.stockSearch">
          <TextField
            compact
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
        </TourTarget>
        {data && data.stock.length > 0 ? (
          <TourTarget id="shopStock.filter">
            <Segmented
              compact
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'ALL', label: `${t('pharmacy.stockAll')} (${toBn(counts.all)})` },
                {
                  value: 'IN_STOCK',
                  label: `${t('pharmacy.inStock')} (${toBn(counts.inStock)})`,
                },
                {
                  value: 'OUT_OF_STOCK',
                  label: `${t('pharmacy.outOfStock')} (${toBn(counts.out)})`,
                },
              ]}
            />
          </TourTarget>
        ) : null}
      </View>
      <TourScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {!searching ? (
          <View style={styles.uploads}>
            <TourTarget id="shop.stockFile">
              <Button
                label={t('stockUpload.file')}
                icon="file-excel-outline"
                variant="secondary"
                loading={upload.busy === 'file'}
                disabled={upload.busy !== null}
                onPress={() => void upload.pickFile()}
              />
            </TourTarget>
            <TourTarget id="shop.stockScan">
              <Button
                label={t('stockUpload.scan')}
                icon="camera-outline"
                variant="secondary"
                loading={upload.busy === 'scan'}
                disabled={upload.busy !== null}
                onPress={() => setScanning(true)}
              />
            </TourTarget>
          </View>
        ) : null}
        {upload.busy ? <Text variant="caption">{t('stockUpload.checking')}</Text> : null}
        {waiting > 0 && !upload.busy ? (
          <Banner
            icon="clipboard-text-outline"
            tone="info"
            text={t('stockUpload.waiting', { n: toBn(waiting) })}
            actionLabel={t('stockUpload.continue')}
            onAction={() => router.push('/pharmacy-stock/review')}
          />
        ) : null}
        {upload.error ? <Banner icon="alert-circle-outline" text={upload.error} /> : null}
        {message ? <Banner icon="alert-circle-outline" text={message} /> : null}
        {isLoading ? <Loading label={t('common.loading')} /> : null}
        {isError && !data ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
        {data && data.stock.length === 0 && !searching ? (
          <Banner icon="information-outline" text={t('pharmacy.stockEmptyHint')} />
        ) : null}
        {nothingFound && (searching || data.stock.length > 0) ? (
          <EmptyState icon="package-variant" title={t('explore.none')} />
        ) : null}
        {rows.length > 0 ? (
          <Card style={styles.list}>
            {rows.map((r, i) => {
              const inStock = r.status === 'IN_STOCK';
              const names = medicineNames(r.nameEn, r.nameBn);
              const status = inStock ? t('pharmacy.inStock') : t('pharmacy.outOfStock');
              return (
                <MedicineRow
                  key={r.drugId}
                  first={i === 0}
                  tint={inStock ? 'mint' : 'rose'}
                  name={names.primary}
                  detail={[names.secondary, formAndStrengthBn(undefined, r.strength)]
                    .filter(Boolean)
                    .join(' · ')}
                  note={
                    <Text variant="caption" numberOfLines={1}>
                      <Text
                        variant="caption"
                        style={{
                          color: inStock ? colors.taken : colors.emergency,
                          fontWeight: '600',
                        }}
                      >
                        {status}
                      </Text>
                      {r.updatedAt ? ` · ${relativeAgoBn(r.updatedAt)}` : ''}
                    </Text>
                  }
                >
                  {/* Only the switch changes the stock, so a tap while scrolling never does. */}
                  <TourTarget id="shopStock.toggle" when={i === 0} style={{ alignSelf: 'stretch' }}>
                    <Pressable
                      accessibilityRole="switch"
                      accessibilityState={{ checked: inStock }}
                      accessibilityLabel={`${names.primary} ${status}`}
                      onPress={() =>
                        toggle.mutate({ drug: r, status: inStock ? 'OUT_OF_STOCK' : 'IN_STOCK' })
                      }
                      style={[styles.action, { flexGrow: 1 }]}
                    >
                      <AnimatedSwitch value={inStock} size="sm" />
                    </Pressable>
                  </TourTarget>
                </MedicineRow>
              );
            })}
          </Card>
        ) : null}
        {searching && catalogue.isFetching && additions.length === 0 ? (
          <Loading label={t('common.loading')} />
        ) : null}
        {searching && catalogue.isError ? (
          <ErrorState error={catalogue.error} onRetry={() => void catalogue.refetch()} />
        ) : null}
        {additions.length > 0 ? <SectionTitle>{t('pharmacy.fromCatalogue')}</SectionTitle> : null}
        {additions.length > 0 ? (
          <Card style={styles.list}>
            {additions.map((d, i) => {
              const names = medicineNames(d.nameEn, d.nameBn);
              return (
                <MedicineRow
                  key={d.id}
                  first={i === 0}
                  tint="sky"
                  name={names.primary}
                  detail={[names.secondary, formAndStrengthBn(d.form, d.strength)]
                    .filter(Boolean)
                    .join(' · ')}
                  note={
                    d.manufacturer ? (
                      <Text variant="caption" numberOfLines={1}>
                        {d.manufacturer}
                      </Text>
                    ) : null
                  }
                >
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
                    style={styles.action}
                  >
                    <View style={styles.add}>
                      <Icon name="plus" size={18} color="primary" />
                      <Text variant="labelLarge" style={styles.addLabel}>
                        {t('pharmacy.add')}
                      </Text>
                    </View>
                  </Pressable>
                </MedicineRow>
              );
            })}
          </Card>
        ) : null}
      </TourScrollView>
      <ScanSourceSheet
        visible={scanning}
        onClose={() => setScanning(false)}
        onPick={(from) => void upload.scan(from)}
      />
    </View>
  );
}

/** One medicine in a list: icon, name, details and a short note, with its control at the end. */
function MedicineRow({
  first,
  tint,
  name,
  detail,
  note,
  children,
}: {
  first: boolean;
  tint: TintName;
  name: string;
  detail: string;
  note: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={[styles.row, !first && styles.divider]}>
      <IconTile icon="pill" tint={tint} size={36} />
      <View style={styles.info}>
        <Text variant="titleMedium" numberOfLines={2}>
          {name}
        </Text>
        {detail ? (
          <Text variant="caption" numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
        {note}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  tools: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 10, gap: 10 },
  content: { paddingHorizontal: 20, paddingTop: 2, gap: 12, paddingBottom: 32 },
  uploads: { gap: 10 },
  list: { padding: 0, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 14 },
  divider: { borderTopWidth: 1, borderTopColor: colors.outlineVariant },
  info: { flex: 1, paddingVertical: 10 },
  /** The control fills the row's height, so its touch area stays at least 56dp. */
  action: {
    alignSelf: 'stretch',
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minWidth: 104,
    minHeight: 36,
    paddingHorizontal: 10,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  addLabel: { flex: 1, textAlign: 'center', color: colors.primary },
});
