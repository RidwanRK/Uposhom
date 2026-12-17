import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, SectionList, StyleSheet, View } from 'react-native';
import { MAX_STOCK_ITEMS, type DrugBrand, type StockMatch } from '@uposhom/shared';
import { api } from '../../src/api/endpoints';
import { BottomSheet } from '../../src/components/BottomSheet';
import { Button } from '../../src/components/Button';
import { Header } from '../../src/components/Header';
import { Icon } from '../../src/components/Icon';
import { Banner, EmptyState, Loading } from '../../src/components/Misc';
import { ScanSourceSheet } from '../../src/components/ScanSourceSheet';
import { Screen } from '../../src/components/Screen';
import { Text } from '../../src/components/Text';
import { TextField } from '../../src/components/TextField';
import { useNotify } from '../../src/components/Toast';
import { TourTarget } from '../../src/components/TourTarget';
import { useGuide } from '../../src/hooks/useGuide';
import { qk } from '../../src/hooks/queries';
import { useStockUpload } from '../../src/hooks/useStockUpload';
import { useT } from '../../src/i18n';
import { useStockReview } from '../../src/store/stockReview';
import { colors } from '../../src/theme/colors';
import { BORDER_WIDTH, MIN_TOUCH, radius } from '../../src/theme/spacing';
import { toBn } from '../../src/utils/bangla';
import { formAndStrengthBn, medicineNames } from '../../src/utils/drug';
import { errorMessage } from '../../src/utils/errors';
import { reviewSections, toStockItems, type ReviewRow } from '../../src/utils/stockReview';

const SECTION_TITLE: Record<
  StockMatch['result'],
  'stockUpload.check' | 'stockUpload.verified' | 'stockUpload.notFound'
> = {
  CHECK: 'stockUpload.check',
  VERIFIED: 'stockUpload.verified',
  NOT_FOUND: 'stockUpload.notFound',
};

/**
 * What an uploaded file or scanned list was read as, beside the catalogue medicine each line
 * matched. Exact matches are ticked; for the rest the owner picks the medicine or leaves it out.
 * Only then is the stock saved.
 */
export default function StockReview() {
  const t = useT();
  const qc = useQueryClient();
  const notify = useNotify();
  const { rows, truncated, append, choose, toggle, clear } = useStockReview();
  const [picking, setPicking] = useState<ReviewRow | null>(null);
  const [scanning, setScanning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const upload = useStockUpload(append);
  const me = useQuery({ queryKey: qk.pharmacyMe, queryFn: () => api.pharmacies.me() });

  const listed = useMemo(() => new Set((me.data?.stock ?? []).map((r) => r.drugId)), [me.data]);
  const sections = useMemo(() => reviewSections(rows), [rows]);
  const items = useMemo(() => toStockItems(rows), [rows]);
  // The button guide points at the first line that was matched to a medicine.
  const guideKey = sections.flatMap((s) => s.data).find((r) => r.drug)?.key;
  useGuide('shopReview', !!guideKey);

  const toStock = () => (router.canGoBack() ? router.back() : router.replace('/(pharmacy)/stock'));

  const save = useMutation({
    mutationFn: async () => {
      // Several scanned pages can add up to more than one request takes.
      for (let i = 0; i < items.length; i += MAX_STOCK_ITEMS) {
        await api.pharmacies.setStockMany(items.slice(i, i + MAX_STOCK_ITEMS));
      }
      return items.length;
    },
    onMutate: () => setMessage(null),
    onSuccess: (saved) => {
      clear();
      notify(t('stockUpload.saved', { n: toBn(saved) }));
      toStock();
    },
    onError: (e) => setMessage(errorMessage(e, t)),
    onSettled: () => void qc.invalidateQueries({ queryKey: qk.pharmacyMe }),
  });

  const openPicker = useCallback((row: ReviewRow) => setPicking(row), []);
  const problem = message ?? upload.error;

  if (rows.length === 0) {
    return (
      <>
        <Header title={t('stockUpload.reviewTitle')} />
        <Screen edges={['bottom']}>
          <EmptyState
            icon="clipboard-text-outline"
            title={t('stockUpload.empty')}
            actionLabel={t('pharmacy.stockTitle')}
            onAction={toStock}
          />
        </Screen>
      </>
    );
  }

  return (
    <>
      <Header title={t('stockUpload.reviewTitle')} />
      <Screen
        edges={['bottom']}
        scroll={false}
        contentStyle={styles.screen}
        footer={
          <>
            <TourTarget id="shopReview.save">
              <Button
                label={t('stockUpload.save', { n: toBn(items.length) })}
                size="lg"
                icon="check"
                disabled={items.length === 0 || upload.busy !== null}
                loading={save.isPending}
                onPress={() => save.mutate()}
              />
            </TourTarget>
            <TourTarget id="shopReview.more">
              <Button
                label={t('stockUpload.scanMore')}
                icon="camera-plus-outline"
                variant="secondary"
                disabled={save.isPending}
                loading={upload.busy === 'scan'}
                onPress={() => setScanning(true)}
              />
            </TourTarget>
          </>
        }
      >
        <SectionList
          sections={sections}
          keyExtractor={(r) => r.key}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            <View style={styles.intro}>
              {problem ? <Banner icon="alert-circle-outline" text={problem} /> : null}
              {truncated ? (
                <Banner
                  icon="information-outline"
                  text={t('stockUpload.truncated', { n: toBn(MAX_STOCK_ITEMS) })}
                />
              ) : null}
              <Text variant="bodyMedium">{t('stockUpload.reviewHint')}</Text>
            </View>
          }
          renderSectionHeader={({ section }) => (
            <Text variant="titleMedium" accessibilityRole="header" style={styles.section}>
              {`${t(SECTION_TITLE[section.result])} (${toBn(section.data.length)})`}
            </Text>
          )}
          renderItem={({ item }) => (
            <Row
              row={item}
              listed={!!item.drug && listed.has(item.drug.id)}
              guided={item.key === guideKey}
              onToggle={toggle}
              onPick={openPicker}
            />
          )}
        />
      </Screen>
      <MedicinePicker
        row={picking}
        onClose={() => setPicking(null)}
        onChoose={(drug) => {
          if (picking) choose(picking.key, drug);
          setPicking(null);
        }}
      />
      <ScanSourceSheet
        visible={scanning}
        onClose={() => setScanning(false)}
        onPick={(from) => void upload.scan(from)}
      />
    </>
  );
}

const detailOf = (d: DrugBrand) =>
  [medicineNames(d.nameEn, d.nameBn).secondary, formAndStrengthBn(d.form, d.strength)]
    .filter(Boolean)
    .join(' · ');
/** The generic and the maker tell apart medicines that share a name. */
const makerOf = (d: DrugBrand) => [d.generic, d.manufacturer].filter(Boolean).join(' · ');

/** One line: the tick, what was read, the medicine it stands for, and a button to change that. */
const Row = memo(function Row({
  row,
  listed,
  guided,
  onToggle,
  onPick,
}: {
  row: ReviewRow;
  listed: boolean;
  /** The line whose buttons the guide points at. */
  guided: boolean;
  onToggle: (key: string) => void;
  onPick: (row: ReviewRow) => void;
}) {
  const t = useT();
  const { drug, included, match } = row;
  const name = drug ? medicineNames(drug.nameEn, drug.nameBn).primary : null;
  const action = drug ? t('stockUpload.change') : t('stockUpload.choose');
  const notes = [
    match.status === 'OUT_OF_STOCK' ? t('pharmacy.outOfStock') : null,
    listed ? t('stockUpload.listed') : null,
  ].filter(Boolean);
  return (
    <View style={[styles.row, included && styles.included]}>
      {drug ? (
        <TourTarget id="shopReview.tick" when={guided} style={styles.full}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: included }}
            accessibilityLabel={`${name} ${drug.strength}`}
            onPress={() => onToggle(row.key)}
            style={[styles.control, { flexGrow: 1 }]}
          >
            <Icon
              name={included ? 'checkbox-marked' : 'checkbox-blank-outline'}
              size={26}
              color={included ? colors.primary : colors.onSurfaceVariant}
            />
          </Pressable>
        </TourTarget>
      ) : (
        <View style={styles.control}>
          <Icon name="help-circle-outline" size={26} color={colors.snooze} />
        </View>
      )}
      <View style={styles.info}>
        <Text variant="caption">{t('stockUpload.read', { text: match.input })}</Text>
        {drug ? (
          <>
            <Text variant="titleMedium">{name}</Text>
            <Text variant="caption">{detailOf(drug)}</Text>
            <Text variant="caption">{makerOf(drug)}</Text>
          </>
        ) : null}
        {notes.length ? (
          <Text variant="caption" style={{ color: colors.snooze }}>
            {notes.join(' · ')}
          </Text>
        ) : null}
      </View>
      <TourTarget id="shopReview.change" when={guided} style={styles.full}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${match.input}: ${action}`}
          onPress={() => onPick(row)}
          style={[styles.pick, { flexGrow: 1 }]}
        >
          <Text variant="labelLarge" style={{ color: colors.primary }}>
            {action}
          </Text>
        </Pressable>
      </TourTarget>
    </View>
  );
});

/** The likely medicines for one line, and a search of the whole catalogue. */
function MedicinePicker({
  row,
  onClose,
  onChoose,
}: {
  row: ReviewRow | null;
  onClose: () => void;
  onChoose: (drug: DrugBrand) => void;
}) {
  const t = useT();
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  useEffect(() => setQ(''), [row?.key]);
  useEffect(() => {
    const id = setTimeout(() => setDq(q.trim()), 350);
    return () => clearTimeout(id);
  }, [q]);
  const searching = q.trim().length >= 2;
  const settled = dq === q.trim();
  const search = useQuery({
    queryKey: ['drug-search', dq],
    enabled: searching && settled,
    queryFn: () => api.drugs.search(dq),
  });
  const loading = searching && (!settled || search.isFetching);
  const options = !searching
    ? (row?.match.suggestions ?? [])
    : settled
      ? (search.data?.results ?? [])
      : [];
  return (
    <BottomSheet visible={row !== null} onClose={onClose} title={t('stockUpload.choose')}>
      {row ? (
        <Text variant="bodyMedium">{t('stockUpload.read', { text: row.match.input })}</Text>
      ) : null}
      <TextField
        icon="magnify"
        value={q}
        onChangeText={setQ}
        placeholder={t('pharmacy.stockSearch')}
        accessibilityLabel={t('pharmacy.stockSearch')}
      />
      {!searching && options.length > 0 ? (
        <Text variant="titleMedium">{t('stockUpload.suggestions')}</Text>
      ) : null}
      {loading && options.length === 0 ? <Loading /> : null}
      {searching && !loading && options.length === 0 ? (
        <Text variant="bodyMedium">
          {search.isError ? errorMessage(search.error, t) : t('explore.none')}
        </Text>
      ) : null}
      {options.map((d) => (
        <Pressable
          key={d.id}
          accessibilityRole="button"
          onPress={() => onChoose(d)}
          style={styles.option}
        >
          <Text variant="titleMedium">{medicineNames(d.nameEn, d.nameBn).primary}</Text>
          <Text variant="caption">{detailOf(d)}</Text>
          <Text variant="caption">{makerOf(d)}</Text>
        </Pressable>
      ))}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  screen: { paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, gap: 0 },
  list: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 24, gap: 8 },
  intro: { gap: 10 },
  section: { paddingTop: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: radius.md,
    borderWidth: BORDER_WIDTH,
    borderColor: colors.outlineVariant,
  },
  included: { borderColor: colors.primary },
  /** As tall as the row, so the buttons in it are too. */
  full: { alignSelf: 'stretch' },
  control: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
  },
  info: { flex: 1, paddingVertical: 10 },
  pick: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    maxWidth: 110,
    alignSelf: 'stretch',
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  option: {
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: BORDER_WIDTH,
    borderColor: colors.outlineVariant,
  },
});
