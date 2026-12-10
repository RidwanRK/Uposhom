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
import { Text } from './Text';

if (Platform.OS === 'android') UIManager.setLayoutAnimationEnabledExperimental?.(true);

type Filter = 'ALL' | TimelineEntry['kind'];

const DAY_MS = 86_400_000;

/** Whole days from a 'YYYY-MM-DD' to today, both read as Dhaka calendar days. */
function daysAgo(date: string, now: number): number {
  const today = Date.parse(`${dhakaDateKey(now)}T00:00:00+06:00`);
  return Math.max(0, Math.round((today - Date.parse(`${date}T00:00:00+06:00`)) / DAY_MS));
}

/** The medicines of a prescription entry: the server joins them with commas. */
const medicinesOf = (title: string) =>
  title
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const animate = () =>
  LayoutAnimation.configureNext(LayoutAnimation.create(180, 'easeInEaseOut', 'opacity'));

/**
 * The health history as a timeline: newest first, month by month on one rail. Filter chips narrow it
 * to symptoms or medicines; a month folds away; an entry opens in place to show what it holds and
 * where to go next (the doctor's summary for a symptom, each medicine of a prescription).
 */
export function HistoryTimeline({ entries }: { entries: TimelineEntry[] }) {
  const t = useT();
  const [filter, setFilter] = useState<Filter>('ALL');
  const [openId, setOpenId] = useState<string | null>(null);
  const [folded, setFolded] = useState<Set<string>>(() => new Set());
  const now = Date.now();

  const counts = useMemo(
    () => ({
      SYMPTOM: entries.filter((e) => e.kind === 'SYMPTOM').length,
      PRESCRIPTION: entries.filter((e) => e.kind === 'PRESCRIPTION').length,
    }),
    [entries],
  );

  const months = useMemo(() => {
    const shown = (filter === 'ALL' ? entries : entries.filter((e) => e.kind === filter))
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
    { value: 'PRESCRIPTION', label: t('insights.filterRx'), icon: 'pill', n: counts.PRESCRIPTION },
  ];

  return (
    <View style={{ gap: 14 }}>
      <View style={styles.filters} accessibilityRole="tablist">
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
      </View>

      {months.length === 0 ? (
        <EmptyState icon="filter-variant-remove" title={t('insights.emptyFiltered')} />
      ) : (
        months.map(([key, list]) => {
          const isFolded = folded.has(key);
          const symptoms = list.filter((e) => e.kind === 'SYMPTOM').length;
          const rx = list.length - symptoms;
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
                    />
                  ))}
            </View>
          );
        })
      )}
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

/** One entry on the rail: a coloured node, then a card that opens in place. */
function TimelineRow({
  entry: e,
  now,
  first,
  last,
  open,
  onToggle,
}: {
  entry: TimelineEntry;
  now: number;
  first: boolean;
  last: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const t = useT();
  const symptom = e.kind === 'SYMPTOM';
  const tint = symptom ? tints.rose : tints.mint;
  const accent = symptom ? tints.rose.fg : colors.primary;
  const ago = daysAgo(e.date, now);
  const when =
    ago === 0
      ? t('insights.today')
      : ago === 1
        ? t('insights.yesterday')
        : tCount(t, 'insights.daysAgo', ago);
  const medicines = symptom ? [] : medicinesOf(e.title);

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
          <Icon name={symptom ? 'stethoscope' : 'pill'} size={16} color={accent} />
        </View>
      </View>

      <PressableScale
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityHint={t('insights.tapForMore')}
        onPress={onToggle}
        style={[
          styles.card,
          { borderLeftColor: accent },
          open && { backgroundColor: colors.surfaceContainerLow },
        ]}
      >
        <View style={styles.cardTop}>
          <Badge label={symptom ? t('insights.kindSymptom') : t('insights.kindRx')} />
          <Text variant="caption" style={{ flex: 1, textAlign: 'right' }} numberOfLines={1}>
            {formatShortDateBn(`${e.date}T12:00:00+06:00`)} · {when}
          </Text>
        </View>
        <Text variant="titleMedium" numberOfLines={open ? undefined : 2}>
          {e.title}
        </Text>
        {e.therapeuticClass ? <Badge label={e.therapeuticClass} tone="primary" /> : null}

        {open ? (
          <View style={styles.details}>
            {symptom ? (
              <>
                <Button
                  label={t('insights.openSummary')}
                  icon="file-document-outline"
                  variant="secondary"
                  onPress={() =>
                    router.push({ pathname: '/doctor-summary', params: { summaryId: e.id } })
                  }
                />
                <Button
                  label={t('insights.reportAgain')}
                  icon="microphone"
                  variant="ghost"
                  onPress={() => router.push('/symptoms')}
                />
              </>
            ) : (
              <>
                <Text variant="labelLarge">{t('insights.medicinesInRx')}</Text>
                <View style={styles.medicines}>
                  {medicines.map((m) => (
                    <Chip
                      key={m}
                      icon="magnify"
                      label={m}
                      onPress={() =>
                        router.push({
                          pathname: '/explore',
                          params: { q: m.replace(/\s+\d.*$/, '') },
                        })
                      }
                    />
                  ))}
                </View>
                <Text variant="caption">{t('insights.findCheaper')}</Text>
              </>
            )}
          </View>
        ) : (
          <View style={styles.more}>
            <Text variant="caption">{t('insights.tapForMore')}</Text>
            <Icon name="chevron-down" size={18} color="onSurfaceVariant" />
          </View>
        )}
      </PressableScale>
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
  medicines: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  more: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
