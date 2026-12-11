import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { doseOpensAt, type Dose } from '@uposhom/shared';
import type { useDoseAction } from '../hooks/queries';
import { tCount, useLang, useT } from '../i18n';
import { colors } from '../theme/colors';
import { MIN_TOUCH, radius } from '../theme/spacing';
import { bucketOfHour, bucketWord, formatClockBn, pad2, toBn, type Bucket } from '../utils/bangla';
import { formAndStrengthBn, medicineNames } from '../utils/drug';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { BUCKET_TINT, formIcon } from './DoseCard';
import { PENDING, groupByBucket, isTaken } from './DoseDay';
import { Icon } from './Icon';
import { IconTile } from './Misc';
import { PressableScale } from './Motion';
import { SkyBackdrop, SunMoon, deviceHour, skyAt } from './SkyScene';
import { Text } from './Text';
import { mealLabel } from '../utils/meal';

/** The arc runs from 5 in the morning (left) to midnight (right). After midnight sits at the end. */
const DAY_START_H = 5;
const DAY_END_H = 24;
/** Where the first and last node may sit on the arc (0..1), so their labels stay inside the card. */
const P_MIN = 0.09;
const P_MAX = 0.91;
/** The least distance between two nodes on the arc, so a morning and a noon dose never overlap. */
const P_GAP = 0.25;

/** The page margin: the panel runs edge to edge, its content lines up with the page below. */
const PAD = 20;
const ARC_H = 170;
/** With no stops there are no node labels under the arc to make room for: only the arc and a caption. */
const ARC_H_EMPTY = 112;
const Y_END = 92; // the arc's two low ends
const Y_PEAK = 56; // its top, leaving room for the sun above it
const NODE = 50;
const NODE_NEXT = 56;
const LABEL_W = 88;
/** The sun rides this far above the arc, and higher still when a stop sits right under it. */
const SUN_LIFT = 38;
const SUN_LIFT_CLEAR = 56;

type SlotState = 'done' | 'missed' | 'late' | 'due' | 'next' | 'later';

/**
 * A moment to its place on the arc, 0 (dawn) to 1 (midnight), by the device's own clock: the same
 * clock the sun and the sky follow, so a stop and the sun line up.
 */
function dayFraction(input: string | number): number {
  let h = deviceHour(new Date(input).getTime());
  if (h < DAY_START_H - 1) h += 24; // 00:00 to 03:59 belongs to the night that just went by
  return Math.max(0, Math.min(1, (h - DAY_START_H) / (DAY_END_H - DAY_START_H)));
}

/** Arc fraction to the node range, then nodes pushed apart so none overlap. */
function spread(fractions: number[]): number[] {
  const p = fractions.map((f) => P_MIN + f * (P_MAX - P_MIN));
  for (let i = 1; i < p.length; i++) p[i] = Math.max(p[i]!, p[i - 1]! + P_GAP);
  if (p.length && p[p.length - 1]! > P_MAX) {
    p[p.length - 1] = P_MAX;
    for (let i = p.length - 2; i >= 0; i--) p[i] = Math.min(p[i]!, p[i + 1]! - P_GAP);
  }
  return p.map((v) => Math.max(P_MIN, v));
}

/** Device-clock time with the part of day ('বিকাল ০৩:২০' / '3:20 PM'). */
function deviceClock(ms: number | string): string {
  const d = new Date(ms);
  return formatClockBn(d.getHours(), d.getMinutes());
}

/** Device-clock time only, without the part-of-day word (the node's label already says it). */
function clockOnly(iso: string, lang: 'bn' | 'en'): string {
  const d = new Date(iso);
  const hour = d.getHours();
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return lang === 'en'
    ? `${h12}:${pad2(d.getMinutes())} ${hour < 12 ? 'AM' : 'PM'}`
    : toBn(`${h12}:${pad2(d.getMinutes())}`);
}

function slotState(items: Dose[], now: number, isNext: boolean): SlotState {
  const pending = items.filter((d) => PENDING.has(d.status));
  if (pending.length === 0) {
    return items.some((d) => d.status === 'MISSED') ? 'missed' : 'done';
  }
  const late = pending.some((d) => d.status === 'SCHEDULED' && new Date(d.dueAt).getTime() < now);
  if (late) return 'late';
  if (pending.some((d) => now >= doseOpensAt(d.dueAt))) return 'due';
  return isNext ? 'next' : 'later';
}

interface Slot {
  bucket: Bucket;
  items: Dose[];
  state: SlotState;
  count: number;
  /** Already taken (on time or late): shown in green beside the count still to take. */
  taken: number;
  p: number;
}

function medsLabel(t: ReturnType<typeof useT>, n: number): string {
  return tCount(t, 'home.arcMeds', n);
}

/** Still to answer, and open for an answer now (from 30 minutes before it is due). */
const answerable = (d: Dose, now: number) => PENDING.has(d.status) && now >= doseOpensAt(d.dueAt);

/**
 * Home's header: the day as the sun's path across a live sky. The sky, the sun (or the moon) and the
 * clock chip follow the device's clock; a dotted arc runs from dawn to midnight, and each part of the
 * day that has medicines is a stop on it showing how many are left, ticked when they are all taken.
 * Tapping a stop opens a sheet with its medicines, where each can be marked taken once it is open.
 */
export function DayArc({
  doses,
  now,
  date,
  title,
  subtitle,
  canAct,
  act,
  onOpen,
}: {
  doses: Dose[];
  now: number;
  date: string;
  title: string;
  /** Whose medicines these are, when a family member's profile is open. */
  subtitle?: string | null;
  /** False for a viewer: the sheet lists the medicines without buttons. */
  canAct: boolean;
  act: ReturnType<typeof useDoseAction>;
  /** A medicine tapped in the sheet, for its full card (snooze, skip). */
  onOpen: (dose: Dose) => void;
}) {
  const t = useT();
  const lang = useLang();
  const [cardW, setCardW] = useState(0);
  const width = Math.max(0, cardW - PAD * 2);
  const sky = skyAt(deviceHour(now));
  const dark = sky.darkMid;
  const ink = sky.darkTop ? '#FFFFFF' : colors.onSurface;
  const inkSoft = sky.darkTop ? 'rgba(255,255,255,0.68)' : colors.onSurfaceVariant;

  // The opening sweep: the sun rises along the arc from dawn to where the clock is, drawing its
  // trail, while each part of the day fades up as the light reaches it. Played once, when the panel
  // first appears.
  const reduce = useReducedMotion();
  const sweep = useSharedValue(reduce ? 1 : 0);
  const measured = width > 0;
  useEffect(() => {
    if (!measured) return;
    if (reduce) {
      sweep.value = 1;
      return;
    }
    sweep.value = 0;
    sweep.value = withTiming(1, { duration: 1900, easing: Easing.bezier(0.22, 1, 0.36, 1) });
  }, [measured, reduce, sweep]);

  const slots: Slot[] = useMemo(() => {
    const groups = groupByBucket(doses);
    const firstPending = doses.find((d) => PENDING.has(d.status));
    const ps = spread(groups.map((g) => dayFraction(g.items[0]!.dueAt)));
    return groups.map((g, i) => {
      const pending = g.items.filter((d) => PENDING.has(d.status)).length;
      return {
        bucket: g.bucket,
        items: g.items,
        state: slotState(g.items, now, !!firstPending && g.items.includes(firstPending)),
        count: pending || g.items.length,
        taken: g.items.filter(isTaken).length,
        p: ps[i]!,
      };
    });
  }, [doses, now]);

  // The open sheet follows the live list, so a dose marked taken updates in place.
  const [openBucket, setOpenBucket] = useState<Bucket | null>(null);
  const openSlot = slots.find((s) => s.bucket === openBucket) ?? null;

  const sunP = P_MIN + dayFraction(now) * (P_MAX - P_MIN);
  const xOf = (p: number) => p * width;
  const yOf = (p: number) => Y_END - (Y_END - Y_PEAK) * Math.sin(Math.PI * p);
  const empty = slots.length === 0;
  const totals = useMemo(
    () => ({
      taken: doses.filter(isTaken).length,
      left: doses.filter((d) => PENDING.has(d.status)).length,
      missed: doses.filter((d) => d.status === 'MISSED').length,
    }),
    [doses],
  );
  const arcH = empty ? ARC_H_EMPTY : ARC_H;
  const crowded = slots.some((s) => Math.abs(xOf(s.p) - xOf(sunP)) < NODE_NEXT);
  const path = (from: number, to: number) => {
    const n = 48;
    let d = '';
    for (let i = 0; i <= n; i++) {
      const p = from + ((to - from) * i) / n;
      d += `${i === 0 ? 'M' : 'L'}${xOf(p).toFixed(1)} ${yOf(p).toFixed(1)} `;
    }
    return d;
  };

  const lift = crowded ? SUN_LIFT_CLEAR : SUN_LIFT;
  const sunX = xOf(sunP);
  const sunStyle = useAnimatedStyle(() => {
    const p = P_MIN + (sunP - P_MIN) * sweep.value;
    const y = Y_END - (Y_END - Y_PEAK) * Math.sin(Math.PI * p);
    return {
      opacity: interpolate(sweep.value, [0, 0.12], [0, 1], 'clamp'),
      transform: [{ translateX: p * width }, { translateY: Math.max(16, y - lift) }],
    };
  });
  // The trail is drawn whole and uncovered from the left, in step with the sun.
  const trailStyle = useAnimatedStyle(() => ({
    width: (P_MIN + (sunP - P_MIN) * sweep.value) * width + 4,
  }));

  return (
    <View style={styles.card} onLayout={(e) => setCardW(e.nativeEvent.layout.width)}>
      <SkyBackdrop sky={sky} width={cardW} glowX={cardW ? (PAD + xOf(sunP)) / cardW : 0.5} />

      <View style={styles.topRow}>
        <Text variant="labelSmall" style={{ color: inkSoft, flex: 1 }} numberOfLines={1}>
          {date}
        </Text>
        <View
          style={[
            styles.clock,
            { backgroundColor: sky.darkTop ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.6)' },
          ]}
        >
          <Icon name="clock-outline" size={14} color={ink} />
          <Text variant="labelSmall" style={{ color: ink }}>
            {deviceClock(now)}
          </Text>
        </View>
      </View>
      <Text
        variant="headlineLarge"
        accessibilityRole="header"
        numberOfLines={2}
        style={[{ color: ink, marginTop: 6 }, sky.darkTop && styles.glow]}
      >
        {title}
      </Text>
      {subtitle ? (
        <Text
          variant="labelLarge"
          style={{ color: sky.darkTop ? colors.tintMint : colors.primary }}
        >
          {subtitle}
        </Text>
      ) : null}

      <View style={{ height: arcH }}>
        {width > 0 ? (
          <>
            {/* The whole day: a fine dotted path. */}
            <Svg width={width} height={arcH} style={StyleSheet.absoluteFill}>
              <Path
                d={path(0, 1)}
                stroke={dark ? 'rgba(255,255,255,0.3)' : 'rgba(31,74,61,0.28)'}
                strokeWidth={1.5}
                strokeDasharray="0.5 7"
                strokeLinecap="round"
                fill="none"
              />
            </Svg>

            {/* The part of the day gone by: a trail of light that brightens toward the sun. */}
            <Animated.View pointerEvents="none" style={[styles.trailClip, { height: arcH }, trailStyle]}>
              <Svg width={width} height={arcH}>
                <Defs>
                  <LinearGradient
                    id="trail"
                    gradientUnits="userSpaceOnUse"
                    x1={0}
                    y1={0}
                    x2={Math.max(1, sunX)}
                    y2={0}
                  >
                    <Stop offset="0" stopColor={sky.accent} stopOpacity={0} />
                    <Stop offset="0.55" stopColor={sky.accent} stopOpacity={0.45} />
                    <Stop offset="1" stopColor={sky.accent} stopOpacity={1} />
                  </LinearGradient>
                </Defs>
                <Path
                  d={path(0, sunP)}
                  stroke="url(#trail)"
                  strokeWidth={9}
                  strokeOpacity={dark ? 0.16 : 0.22}
                  strokeLinecap="round"
                  fill="none"
                />
                <Path
                  d={path(0, sunP)}
                  stroke="url(#trail)"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  fill="none"
                />
                <Circle cx={sunX} cy={yOf(sunP)} r={6} fill={sky.accent} opacity={0.25} />
                <Circle cx={sunX} cy={yOf(sunP)} r={3} fill={sky.accent} />
              </Svg>
            </Animated.View>

            <Animated.View pointerEvents="none" style={[styles.sunAnchor, sunStyle]}>
              <SunMoon sky={sky} />
            </Animated.View>

            {/* An empty path says what it is for, instead of being a dotted line to nowhere. */}
            {empty ? (
              <View style={styles.emptyCaptionWrap} pointerEvents="none">
                <View
                  style={[styles.emptyCaption, dark ? styles.glassDark : styles.glassLight]}
                >
                  <Text variant="labelSmall" style={{ color: ink }} numberOfLines={2}>
                    {t('home.emptyArc')}
                  </Text>
                </View>
              </View>
            ) : null}

            {slots.map((s) => (
              <NodeReveal key={s.bucket} sweep={sweep} p={s.p}>
                <ArcStop
                  slot={s}
                  x={xOf(s.p)}
                  y={yOf(s.p)}
                  width={width}
                  dark={dark}
                  time={clockOnly(s.items[0]!.dueAt, lang)}
                  onPress={() => setOpenBucket(s.bucket)}
                />
              </NodeReveal>
            ))}
          </>
        ) : null}
      </View>

      {/* The day so far in words: what is taken stands out in green, before what is left. */}
      {!empty ? (
        <View style={styles.summary} accessibilityRole="summary">
          {totals.taken > 0 ? (
            <View style={[styles.summaryPill, { backgroundColor: colors.taken }]}>
              <Icon name="check-bold" size={14} color={colors.onTaken} />
              <Text variant="labelLarge" style={{ color: colors.onTaken }}>
                {tCount(t, 'home.arcTakenCount', totals.taken)}
              </Text>
            </View>
          ) : null}
          {totals.left > 0 ? (
            <View style={[styles.summaryPill, dark ? styles.summaryPillDark : styles.glassLight]}>
              <Icon name="clock-outline" size={14} color={dark ? '#FFFFFF' : colors.tertiary} />
              <Text variant="labelLarge" style={{ color: dark ? '#FFFFFF' : colors.tertiary }}>
                {tCount(t, 'home.arcLeftCount', totals.left)}
              </Text>
            </View>
          ) : null}
          {totals.missed > 0 ? (
            <View style={[styles.summaryPill, dark ? styles.summaryPillDark : styles.glassLight]}>
              <Icon name="alert" size={14} color={colors.emergency} />
              <Text variant="labelLarge" style={{ color: colors.emergency }}>
                {tCount(t, 'home.arcMissedCount', totals.missed)}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      <SlotSheet
        slot={openSlot}
        now={now}
        lang={lang}
        canAct={canAct}
        act={act}
        onClose={() => setOpenBucket(null)}
        onOpen={(d) => {
          setOpenBucket(null);
          onOpen(d);
        }}
      />
    </View>
  );
}

// ---------------------------------------------------------------- stop

/**
 * Colour says where a part of the day stands, green only once it is done: orange when its medicines
 * can be taken now, deep amber when they are late, red when one was missed, blue for later today.
 */
type Look = { bg: string; fg: string; border: string; ink: string };

const NODE_LOOK: Record<SlotState, Look> = {
  done: { bg: colors.taken, fg: colors.onTaken, border: '#FFFFFF', ink: colors.taken },
  due: {
    bg: colors.secondaryContainer,
    fg: colors.onSecondaryContainer,
    border: '#FFFFFF',
    ink: colors.secondary,
  },
  late: { bg: colors.snooze, fg: colors.onSnooze, border: '#FFFFFF', ink: colors.snooze },
  missed: { bg: colors.emergency, fg: '#FFFFFF', border: '#FFFFFF', ink: colors.emergency },
  next: { bg: colors.primary, fg: '#FFFFFF', border: '#FFFFFF', ink: colors.primary },
  later: { bg: '#FFFFFF', fg: colors.primary, border: colors.outlineVariant, ink: colors.onSurfaceVariant },
};

/** On the night sky the quiet states turn to glass; the ones that ask for action keep their colour. */
const NODE_LOOK_DARK: Partial<Record<SlotState, Look>> = {
  done: { bg: colors.taken, fg: colors.onTaken, border: 'rgba(255,255,255,0.7)', ink: '#BFE3CF' },
  next: { bg: '#F3ECDD', fg: colors.primary, border: 'rgba(255,255,255,0.9)', ink: '#F3ECDD' },
  later: {
    bg: 'rgba(255,255,255,0.08)',
    fg: '#FFFFFF',
    border: 'rgba(255,255,255,0.45)',
    ink: 'rgba(255,255,255,0.72)',
  },
};

/** A part of the day fades up and settles as the opening sweep reaches it. */
function NodeReveal({
  sweep,
  p,
  children,
}: {
  sweep: SharedValue<number>;
  p: number;
  children: ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    const at = (p - P_MIN) / (P_MAX - P_MIN);
    const v = interpolate(sweep.value, [at * 0.85 - 0.05, at * 0.85 + 0.12], [0, 1], 'clamp');
    return { opacity: v, transform: [{ translateY: (1 - v) * 8 }, { scale: 0.92 + v * 0.08 }] };
  });
  return (
    <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, style]}>
      {children}
    </Animated.View>
  );
}

/** The states that ask for the user now: drawn larger, with a pulse. */
const CALLING = new Set<SlotState>(['due', 'late']);

/**
 * One stop on the arc, made to look like the button it is: a large round node with the count (or a
 * tick), raised on a shadow, and under it a white pill with the part of day, the time and a chevron.
 * Both open the stop's sheet.
 */
function ArcStop({
  slot,
  x,
  y,
  width,
  dark,
  time,
  onPress,
}: {
  slot: Slot;
  x: number;
  y: number;
  width: number;
  dark: boolean;
  time: string;
  onPress: () => void;
}) {
  const t = useT();
  const look = (dark ? NODE_LOOK_DARK[slot.state] : undefined) ?? NODE_LOOK[slot.state];
  const calling = CALLING.has(slot.state);
  const size = calling || slot.state === 'next' ? NODE_NEXT : NODE;
  const labelLeft = Math.max(0, Math.min(width - LABEL_W, x - LABEL_W / 2));
  return (
    <>
      {calling ? <Pulse x={x} y={y} size={size} color={look.bg} /> : null}
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={[
          bucketWord(slot.bucket),
          time,
          medsLabel(t, slot.items.length),
          slot.taken > 0 && slot.state !== 'done'
            ? tCount(t, 'home.arcTakenCount', slot.taken)
            : null,
          t(`home.arcState.${slot.state}`),
        ]
          .filter(Boolean)
          .join(', ')}
        accessibilityHint={t('home.arcHint')}
        hitSlop={10}
        onPress={onPress}
        style={[
          styles.node,
          {
            left: x - size / 2,
            top: y - size / 2,
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: look.bg,
            borderColor: look.border,
          },
        ]}
      >
        {slot.state === 'done' ? (
          <Icon name="check-bold" size={26} color={look.fg} />
        ) : slot.state === 'missed' ? (
          <Icon name="alert" size={24} color={look.fg} />
        ) : (
          <Text
            variant="headlineMedium"
            style={{
              color: look.fg,
              fontSize: size > NODE ? 26 : 23,
              lineHeight: size > NODE ? 32 : 29,
            }}
          >
            {toBn(slot.count)}
          </Text>
        )}
        {/* Some of this part of the day is already taken: a green tick with how many. */}
        {slot.taken > 0 && slot.state !== 'done' ? (
          <View style={styles.takenBadge} pointerEvents="none">
            <Icon name="check-bold" size={11} color={colors.onTaken} />
            <Text variant="labelSmall" style={{ color: colors.onTaken, lineHeight: 14 }}>
              {toBn(slot.taken)}
            </Text>
          </View>
        ) : null}
        {/* Late and due are both warm and both pulse: a shape, not only a colour, tells them apart. */}
        {slot.state === 'late' ? (
          <View style={styles.lateBadge} pointerEvents="none">
            <Icon name="clock-alert" size={14} color={colors.snooze} />
          </View>
        ) : null}
      </PressableScale>
      {/* The same tap, on the label: hidden from screen readers, the node already speaks for it. */}
      <View
        style={[styles.labelBox, { left: labelLeft, top: y + size / 2 + 5, width: LABEL_W }]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <PressableScale
          onPress={onPress}
          hitSlop={6}
          style={[styles.labelPill, dark ? styles.glassDark : styles.glassLight]}
        >
          <View style={styles.labelTop}>
            <Text
              variant="labelLarge"
              numberOfLines={1}
              style={{ color: dark ? '#FFFFFF' : colors.onSurface }}
            >
              {bucketWord(slot.bucket)}
            </Text>
            <Icon
              name="chevron-right"
              size={16}
              color={dark ? 'rgba(255,255,255,0.7)' : colors.onSurfaceVariant}
            />
          </View>
          <Text variant="labelSmall" numberOfLines={1} style={{ color: look.ink }}>
            {time}
          </Text>
        </PressableScale>
      </View>
    </>
  );
}

/** A soft ring spreading out of the node that needs doing next. */
function Pulse({ x, y, size, color }: { x: number; y: number; size: number; color: string }) {
  const reduce = useReducedMotion();
  const p = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    p.value = withRepeat(withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }), -1);
  }, [reduce, p]);
  const style = useAnimatedStyle(() => ({
    opacity: reduce ? 0 : 0.45 * (1 - p.value),
    transform: [{ scale: 1 + p.value * 0.6 }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.pulse,
        {
          left: x - size / 2,
          top: y - size / 2,
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
        },
        style,
      ]}
    />
  );
}

// ---------------------------------------------------------------- sheet

/**
 * The medicines of one part of the day, in a sheet: what is still to take and what is done. Each
 * open dose has its own "I took it" button, and "Took them all" marks every open one at once.
 * Before a dose opens (30 minutes ahead) it shows when it will; a viewer sees the list only. A row
 * opens the full dose card for snooze and skip.
 */
function SlotSheet({
  slot,
  now,
  lang,
  canAct,
  act,
  onClose,
  onOpen,
}: {
  slot: Slot | null;
  now: number;
  lang: 'bn' | 'en';
  canAct: boolean;
  act: ReturnType<typeof useDoseAction>;
  onClose: () => void;
  onOpen: (dose: Dose) => void;
}) {
  const t = useT();
  const items = slot?.items ?? [];
  const open = canAct ? items.filter((d) => answerable(d, now)) : [];
  const firstWaiting = items.find((d) => PENDING.has(d.status) && !answerable(d, now));
  const left = items.filter((d) => PENDING.has(d.status)).length;

  const take = (list: Dose[]) => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    for (const d of list) act.mutate({ dose: d, body: { action: 'TAKEN' } });
  };

  return (
    <BottomSheet
      visible={!!slot}
      onClose={onClose}
      title={slot ? `${bucketWord(slot.bucket)} · ${clockOnly(slot.items[0]!.dueAt, lang)}` : ''}
      footer={
        <View style={{ gap: 8 }}>
          {open.length > 1 ? (
            <Button
              label={t('home.takeAll')}
              variant="success"
              size="lg"
              icon="check-all"
              onPress={() => take(open)}
            />
          ) : null}
          <Pressable
            accessibilityRole="link"
            onPress={() => {
              onClose();
              router.push('/schedule');
            }}
            hitSlop={8}
            style={styles.more}
          >
            <Text variant="labelLarge" style={{ color: colors.primary }}>
              {t('home.seeSchedule')}
            </Text>
            <Icon name="arrow-right" size={18} color="primary" />
          </Pressable>
        </View>
      }
    >
      {slot ? (
        <View style={{ gap: 12 }}>
          <Text variant="bodyMedium">
            {left === 0
              ? t('home.arcState.done')
              : t('home.arcLeft', { n: toBn(left), total: toBn(items.length) })}
          </Text>

          {canAct && firstWaiting ? (
            <View style={styles.lockNote}>
              <Icon name="lock-clock" size={20} color="onSurfaceVariant" />
              <Text variant="bodyMedium" color="onSurface" style={{ flex: 1 }}>
                {t('home.arcOpensAt', { time: deviceClock(doseOpensAt(firstWaiting.dueAt)) })}
              </Text>
            </View>
          ) : null}
          {!canAct ? (
            <View style={styles.lockNote}>
              <Icon name="eye-outline" size={20} color="onSurfaceVariant" />
              <Text variant="bodyMedium" color="onSurface" style={{ flex: 1 }}>
                {t('home.viewerNote')}
              </Text>
            </View>
          ) : null}

          {items.map((d) => (
            <SheetRow
              key={d.id}
              dose={d}
              now={now}
              lang={lang}
              canTake={canAct && answerable(d, now)}
              onTake={() => take([d])}
              onPress={() => onOpen(d)}
            />
          ))}
        </View>
      ) : null}
    </BottomSheet>
  );
}

/** One medicine in the sheet: what it is, when, and its button or how it went. */
function SheetRow({
  dose: d,
  now,
  lang,
  canTake,
  onTake,
  onPress,
}: {
  dose: Dose;
  now: number;
  lang: 'bn' | 'en';
  canTake: boolean;
  onTake: () => void;
  onPress: () => void;
}) {
  const t = useT();
  const names = medicineNames(d.medicine, d.medicineBn);
  const taken = isTaken(d);
  const late = d.status === 'SCHEDULED' && new Date(d.dueAt).getTime() < now;
  const badge = formAndStrengthBn(d.form, d.strength ?? '');
  const meal = mealLabel(t, d.mealRelation);
  return (
    <View
      style={[
        styles.row,
        taken && { backgroundColor: colors.takenSoft, borderColor: colors.takenSoft },
        late && { borderColor: colors.snooze },
      ]}
    >
      {/* The medicine itself opens its full card (snooze, skip); the button beside it marks it. */}
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`${clockOnly(d.dueAt, lang)}, ${names.primary}`}
        onPress={onPress}
        style={styles.rowInfo}
      >
        <IconTile
          icon={formIcon(d.form)}
          tint={
            taken
              ? 'mint'
              : late
                ? 'peach'
                : BUCKET_TINT[bucketOfHour(new Date(d.dueAt).getHours())]
          }
          size={44}
        />
        <View style={{ flex: 1, gap: 1 }}>
          <Text
            variant="titleMedium"
            numberOfLines={2}
            style={d.status === 'SKIPPED' ? { textDecorationLine: 'line-through' } : undefined}
          >
            {names.primary}
          </Text>
          <Text variant="caption" numberOfLines={2}>
            {[clockOnly(d.dueAt, lang), badge, meal, d.isCritical ? t('dose.critical') : null]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
      </PressableScale>
      {taken ? (
        <View style={styles.statusCol}>
          <Icon name="check-circle" size={26} color="taken" />
          <Text variant="labelSmall" style={{ color: colors.taken }}>
            {t(d.status === 'TAKEN_LATE' ? 'dose.takenLate' : 'dose.taken')}
          </Text>
        </View>
      ) : d.status === 'SKIPPED' ? (
        <View style={styles.statusCol}>
          <Icon name="minus-circle-outline" size={24} color="outline" />
          <Text variant="labelSmall">{t('dose.skipped')}</Text>
        </View>
      ) : d.status === 'MISSED' ? (
        <View style={styles.statusCol}>
          <Icon name="alert-circle-outline" size={24} color="snooze" />
          <Text variant="labelSmall" style={{ color: colors.snooze }}>
            {t('dose.missed')}
          </Text>
        </View>
      ) : canTake ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={t('home.tapToTake', { name: names.primary })}
          hitSlop={6}
          onPress={onTake}
          style={styles.take}
        >
          <Icon name="check-bold" size={18} color={colors.onPrimary} />
          <Text variant="labelLarge">{t('dose.markTaken')}</Text>
        </PressableScale>
      ) : (
        <Icon name="lock-clock" size={24} color="outline" />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // Edge to edge, under the top bar that wears the same sky: no corners, no frame. The extra room
  // at the bottom is where the sky dissolves into the page.
  card: {
    marginHorizontal: -20,
    marginTop: -16,
    paddingHorizontal: PAD,
    paddingTop: 6,
    paddingBottom: 44,
    gap: 2,
    overflow: 'hidden',
  },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  emptyCaptionWrap: { position: 'absolute', left: 0, right: 0, top: 72, alignItems: 'center' },
  emptyCaption: {
    maxWidth: '78%',
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  /** White text on a dark sky keeps its edge over a passing cloud. */
  glow: {},
  clock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  node: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  lateBadge: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.snooze,
    alignItems: 'center',
    justifyContent: 'center',
  },
  takenBadge: {
    position: 'absolute',
    top: -6,
    left: -8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 1,
    minWidth: 24,
    height: 22,
    paddingHorizontal: 5,
    borderRadius: 11,
    backgroundColor: colors.taken,
    borderWidth: 1,
    borderColor: '#FFFFFF',
  },
  summary: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 2,
    paddingBottom: 8,
  },
  summaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  summaryPillDark: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  glassLight: {
    backgroundColor: 'rgba(255,255,255,0.78)',
    borderWidth: 1,
    borderColor: 'rgba(31,74,61,0.08)',
  },
  glassDark: {
    backgroundColor: 'rgba(255,255,255,0.09)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  trailClip: { position: 'absolute', left: 0, top: 0, overflow: 'hidden' },
  sunAnchor: { position: 'absolute', left: 0, top: 0, width: 0, height: 0 },
  pulse: { position: 'absolute' },
  labelBox: { position: 'absolute', alignItems: 'center' },
  labelPill: {
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.md,
  },
  labelTop: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  lockNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceContainerHigh,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: MIN_TOUCH + 12,
    padding: 10,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceContainerLowest,
  },
  rowInfo: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  statusCol: { alignItems: 'center', gap: 2, minWidth: 56 },
  take: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    backgroundColor: colors.taken,
  },
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
  },
});
