import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { LayoutAnimation, Platform, Pressable, StyleSheet, UIManager, View } from 'react-native';
import type { TimelineEntry } from '@uposhom/shared';
import { tCount, useT } from '../i18n';
import { colors, tints } from '../theme/colors';
import { MIN_TOUCH, radius } from '../theme/spacing';
import { toBn } from '../utils/bangla';
import { dhakaDateKey, formatMonthKeyBn, formatShortDateBn } from '../utils/dates';
import { Button } from './Button';
import { Badge, Chip } from './Chip';
import { Icon, type IconName } from './Icon';
import { EmptyState } from './Misc';
import { PressableScale } from './Motion';
import { TourTarget } from './TourTarget';
import { PrescriptionSheet } from './PrescriptionDetails';
import { Text } from './Text';

if (Platform.OS === 'android') UIManager.setLayoutAnimationEnabledExperimental?.(true);

/**
 * What an entry is called. Only medicines read from a scan are a prescription; those typed in by hand
 * are just medicines (the server marks the scanned ones).
 */
type EntryType = 'SYMPTOM' | 'SCANNED' | 'TYPED';
type Filter = 'ALL' | EntryType;

const typeOf = (e: TimelineEntry): EntryType =>
  e.kind === 'SYMPTOM' ? 'SYMPTOM' : e.scanned ? 'SCANNED' : 'TYPED';

const LOOK = {
  SYMPTOM: {
    icon: 'stethoscope',
    tint: tints.rose,
    accent: tints.rose.fg,
    label: 'insights.kindSymptom',
  },
  SCANNED: {
    icon: 'file-document-outline',
    tint: tints.mint,
    accent: colors.primary,
    label: 'insights.kindRx',
  },
  TYPED: {
    icon: 'pill',
    tint: tints.sky,
    accent: tints.sky.fg,
    label: 'insights.kindMedicine',
  },
} as const;

const DAY_MS = 86_400_000;

/** Whole days from a 'YYYY-MM-DD' to today, both read as Dhaka calendar days. */
function daysAgo(date: string, now: number): number {
  const today = Date.parse(`${dhakaDateKey(now)}T00:00:00+06:00`);
  return Math.max(0, Math.round((today - Date.parse(`${date}T00:00:00+06:00`)) / DAY_MS));
}

const animate = () =>
  LayoutAnimation.configureNext(LayoutAnimation.create(180, 'easeInEaseOut', 'opacity'));

/**
 * The health history as a timeline: newest first, month by month on one rail. Filter chips narrow it
 * to symptoms, prescriptions or medicines; a month folds away. A symptom opens in place for its
 * doctor's summary, a scanned prescription has a button to view it, and medicines typed in by hand
 * only show their names: there is nothing more to open.
 */
export function HistoryTimeline({ entries }: { entries: TimelineEntry[] }) {
  const t = useT();
  const [filter, setFilter] = useState<Filter>('ALL');
  const [openId, setOpenId] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [folded, setFolded] = useState<Set<string>>(() => new Set());
  const now = Date.now();

  const counts = useMemo(
    () => ({
      SYMPTOM: entries.filter((e) => typeOf(e) === 'SYMPTOM').length,
      SCANNED: entries.filter((e) => typeOf(e) === 'SCANNED').length,
      TYPED: entries.filter((e) => typeOf(e) === 'TYPED').length,
    }),
    [entries],
  );

  const months = useMemo(() => {
    const shown = (filter === 'ALL' ? entries : entries.filter((e) => typeOf(e) === filter))
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date));
    const byMonth = new Map<string, TimelineEntry[]>();
    for (const e of shown) {
      const key = e.date.slice(0, 7);
      byMonth.set(key, [...(byMonth.get(key) ?? []), e]);
    }
    return [...byMonth.entries()];
  }, [entries, filter]);

  if (entries.length === 0)
    return <EmptyState icon="history" title={t('insights.emptyTimeline')} />;

  const toggleMonth = (key: string) => {
    animate();
    setFolded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const filters: Array<{ value: Filter; label: string; icon: IconName; n: number }> = [
    {
      value: 'ALL',
      label: t('insights.filterAll'),
      icon: 'timeline-text-outline',
      n: entries.length,
    },
    {
      value: 'SYMPTOM',
      label: t('insights.filterSymptoms'),
      icon: 'stethoscope',
      n: counts.SYMPTOM,
    },
    {
      value: 'SCANNED',
      label: t('insights.filterRx'),
      icon: 'file-document-outline',
      n: counts.SCANNED,
    },
    { value: 'TYPED', label: t('insights.filterMedicines'), icon: 'pill', n: counts.TYPED },
  ];

  return (
    <View style={{ gap: 14 }}>
      <TourTarget id="history.filter" style={styles.filters} accessibilityRole="tablist">
        {filters.map((f) => (
          <Chip
            key={f.value}
            icon={f.icon}
            label={`${f.label} · ${toBn(f.n)}`}
            selected={filter === f.value}
            onPress={() => {
              animate();
              setFilter(f.value);
              setOpenId(null);
            }}
          />
        ))}
      </TourTarget>

      {months.length === 0 ? (
        <EmptyState icon="filter-variant-remove" title={t('insights.emptyFiltered')} />
      ) : (
        months.map(([key, list]) => {
          const isFolded = folded.has(key);
          const symptoms = list.filter((e) => typeOf(e) === 'SYMPTOM').length;
          const rx = list.filter((e) => typeOf(e) === 'SCANNED').length;
          const typed = list.length - symptoms - rx;
          return (
            <View key={key}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: !isFolded }}
                accessibilityHint={t(isFolded ? 'insights.expandMonth' : 'insights.collapseMonth')}
                onPress={() => toggleMonth(key)}
                style={styles.monthHeader}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="titleMedium" color="secondary">
                    {formatMonthKeyBn(key)}
                  </Text>
                  <View style={styles.monthCounts}>
                    {symptoms > 0 ? (
                      <CountDot
                        color={tints.rose.fg}
                        label={tCount(t, 'insights.symptomCount', symptoms)}
                      />
                    ) : null}
                    {rx > 0 ? (
                      <CountDot color={colors.primary} label={tCount(t, 'insights.rxCount', rx)} />
                    ) : null}
                    {typed > 0 ? (
                      <CountDot
                        color={tints.sky.fg}
                        label={tCount(t, 'insights.medicineCount', typed)}
                      />
                    ) : null}
                  </View>
                </View>
                <Icon
                  name={isFolded ? 'chevron-down' : 'chevron-up'}
                  size={24}
                  color="onSurfaceVariant"
                />
              </Pressable>

              {isFolded
                ? null
                : list.map((e, i) => (
                    <TimelineRow
                      key={e.id}
                      entry={e}
                      now={now}
                      first={i === 0}
                      last={i === list.length - 1}
                      open={openId === e.id}
                      onToggle={() => {
                        animate();
                        setOpenId((cur) => (cur === e.id ? null : e.id));
                      }}
                      onView={() => setViewing(e.id)}
                    />
                  ))}
            </View>
          );
        })
      )}
      <PrescriptionSheet id={viewing} onClose={() => setViewing(null)} />
    </View>
  );
}

function CountDot({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <View style={[styles.countDot, { backgroundColor: color }]} />
      <Text variant="caption">{label}</Text>
    </View>
  );
}

/** One entry on the rail: a coloured node, then its card. Only a symptom's card opens in place. */
function TimelineRow({
  entry: e,
  now,
  first,
  last,
  open,
  onToggle,
  onView,
}: {
  entry: TimelineEntry;
  now: number;
  first: boolean;
  last: boolean;
  open: boolean;
  onToggle: () => void;
  /** Shows the scanned prescription. */
  onView: () => void;
}) {
  const t = useT();
  const type = typeOf(e);
  const { icon, tint, accent, label } = LOOK[type];
  const ago = daysAgo(e.date, now);
  const when =
    ago === 0
      ? t('insights.today')
      : ago === 1
        ? t('insights.yesterday')
        : tCount(t, 'insights.daysAgo', ago);
  const cardStyle = [styles.card, { borderLeftColor: accent }];
  const body = (
    <>
      <View style={styles.cardTop}>
        <Badge label={t(label)} />
        <Text variant="caption" style={{ flex: 1, textAlign: 'right' }} numberOfLines={1}>
          {formatShortDateBn(`${e.date}T12:00:00+06:00`)} · {when}
        </Text>
      </View>
      {/* Cut short only where a tap shows the rest. */}
      <Text variant="titleMedium" numberOfLines={type === 'SYMPTOM' && !open ? 2 : undefined}>
        {e.title}
      </Text>
      {e.therapeuticClass ? <Badge label={e.therapeuticClass} tone="primary" /> : null}
    </>
  );

  return (
    <View style={styles.row}>
      {/* The rail: a line through every entry of the month, and this entry's node on it. */}
      <View style={styles.railCol}>
        <View
          style={[
            styles.rail,
            first && { top: 22 },
            last && { bottom: undefined, height: first ? 0 : 22 },
          ]}
        />
        <View style={[styles.node, { backgroundColor: tint.bg, borderColor: accent }]}>
          <Icon name={icon} size={16} color={accent} />
        </View>
      </View>

      {type === 'SYMPTOM' ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityHint={t('insights.tapForMore')}
          onPress={onToggle}
          style={[...cardStyle, open && { backgroundColor: colors.surfaceContainerLow }]}
        >
          {body}
          {open ? (
            <View style={styles.details}>
              <Button
                label={t('insights.openSummary')}
                icon="file-document-outline"
                variant="secondary"
                onPress={() =>
                  router.push({ pathname: '/doctor-summary', params: { summaryId: e.id } })
                }
              />
            </View>
          ) : (
            <View style={styles.more}>
              <Text variant="caption">{t('insights.tapForMore')}</Text>
              <Icon name="chevron-down" size={18} color="onSurfaceVariant" />
            </View>
          )}
        </PressableScale>
      ) : (
        <View style={cardStyle}>
          {body}
          {type === 'SCANNED' ? (
            <View style={styles.details}>
              <Button
                label={t('insights.viewRx')}
                icon="file-eye-outline"
                variant="secondary"
                onPress={onView}
              />
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

const RAIL_W = 36;

const styles = StyleSheet.create({
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: MIN_TOUCH,
    paddingVertical: 6,
    gap: 8,
  },
  monthCounts: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  countDot: { width: 8, height: 8, borderRadius: 4 },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  railCol: { width: RAIL_W, alignItems: 'center' },
  rail: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: colors.outlineVariant,
  },
  node: {
    marginTop: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    flex: 1,
    gap: 6,
    marginBottom: 10,
    padding: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderLeftWidth: 4,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceContainerLowest,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  details: { gap: 10, paddingTop: 6 },
  more: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
