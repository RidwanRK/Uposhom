import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Platform,
  StyleSheet,
  View,
  type AccessibilityActionEvent,
} from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { TIPS } from '../data/tips';
import { useLang, useT } from '../i18n';
import { colors } from '../theme/colors';
import { radius } from '../theme/spacing';
import { toBn } from '../utils/bangla';
import { dhakaParts } from '../utils/dates';
import { Icon } from './Icon';
import { Text } from './Text';

/** How long a tip stays before the next slides in on its own. */
const AUTO_MS = 7000;
/** A swipe past this share of the card's width, or this fast, moves to the next tip. */
const SWIPE_SHARE = 0.25;
const SWIPE_VELOCITY = 600;

/**
 * The screen reader's state, live: an auto-moving card would pull the focus away from the user.
 * A browser cannot tell (react-native-web always answers true), so on web it counts as off.
 */
function useScreenReader(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    void AccessibilityInfo.isScreenReaderEnabled().then(setOn);
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setOn);
    return () => sub.remove();
  }, []);
  return on;
}

/**
 * The tip of the day as a small carousel: it starts on the day's tip, moves to the next on its own
 * every few seconds, and can be swiped either way. Holding a finger on it stops the clock until
 * the finger lifts. With Reduce motion or a screen reader on it never moves by itself (WCAG 2.2.2),
 * and a screen reader steps through the tips with the adjustable swipe up / down.
 */
export function TipCard({ now }: { now: number }) {
  const t = useT();
  const lang = useLang();
  const reduceMotion = useReducedMotion();
  const screenReader = useScreenReader();
  const p = dhakaParts(now);
  // The same tip to start with all day, a new one tomorrow.
  const daily = Math.floor(Date.UTC(p.year, p.month - 1, p.day) / 86_400_000) % TIPS.length;
  const [offset, setOffset] = useState(0);
  const index = (((daily + offset) % TIPS.length) + TIPS.length) % TIPS.length;
  const tip = TIPS[index]!;

  const width = useSharedValue(0);
  const tx = useSharedValue(0);
  // The side the next tip comes in from, set when one leaves; read once it has rendered.
  const incoming = useRef(0);

  // Home must be on screen, and nothing asks for stillness, for the card to move by itself.
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const [held, setHeld] = useState(false);
  // Bumped on every change, so a manual swipe restarts the clock instead of a tip leaving early.
  const [turn, setTurn] = useState(0);
  const auto = focused && !held && !reduceMotion && !screenReader;

  /** The tip `step` away is now on screen: slide it in from the side it was pulled from. */
  const commit = useCallback(
    (step: number) => {
      incoming.current = step;
      setOffset((o) => o + step);
      setTurn((n) => n + 1);
    },
    [setOffset],
  );

  useEffect(() => {
    const step = incoming.current;
    if (!step) return;
    incoming.current = 0;
    if (reduceMotion) {
      tx.value = 0;
      return;
    }
    tx.value = step * width.value;
    tx.value = withTiming(0, { duration: 240 });
  }, [index, reduceMotion, tx, width]);

  /** Move by `step` tips (1 next, -1 back): the current one slides out the way it is going. */
  const go = useCallback(
    (step: number) => {
      if (reduceMotion || width.value === 0) {
        commit(step);
        return;
      }
      tx.value = withTiming(-step * width.value, { duration: 180 }, (finished) => {
        if (finished) scheduleOnRN(commit, step);
      });
    },
    [commit, reduceMotion, tx, width],
  );

  useEffect(() => {
    if (!auto) return;
    const timer = setTimeout(() => go(1), AUTO_MS);
    return () => clearTimeout(timer);
  }, [auto, go, turn]);

  const pan = usePanGesture({
    // Horizontal only: a vertical drag still scrolls Home.
    activeOffsetX: [-14, 14],
    failOffsetY: [-14, 14],
    onBegin: () => {
      'worklet';
      scheduleOnRN(setHeld, true);
    },
    onUpdate: (e) => {
      'worklet';
      tx.value = e.translationX;
    },
    onDeactivate: (e) => {
      'worklet';
      const far = Math.abs(tx.value) > width.value * SWIPE_SHARE;
      const fast = Math.abs(e.velocityX) > SWIPE_VELOCITY;
      if (far || fast) {
        // Swiped left: the next tip; swiped right: the one before.
        const step = (fast ? e.velocityX : tx.value) < 0 ? 1 : -1;
        tx.value = withTiming(-step * width.value, { duration: 160 }, (finished) => {
          if (finished) scheduleOnRN(commit, step);
        });
      } else {
        tx.value = withSpring(0, { damping: 16, stiffness: 180 });
      }
    },
    onFinalize: () => {
      'worklet';
      scheduleOnRN(setHeld, false);
    },
  });

  const slide = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }],
    opacity: interpolate(
      Math.abs(tx.value),
      [0, Math.max(1, width.value) * 0.6],
      [1, 0],
      Extrapolation.CLAMP,
    ),
  }));

  // The text area keeps the height of the longest tip, so the card never jumps as tips change.
  const [textH, setTextH] = useState(0);
  const heights = useRef<number[]>([]);
  const measure = (i: number, h: number) => {
    heights.current[i] = h;
    const tallest = Math.max(...heights.current.filter(Boolean));
    if (tallest !== textH) setTextH(tallest);
  };

  const position = t('tips.position', { n: toBn(index + 1), total: toBn(TIPS.length) });
  const onAction = (e: AccessibilityActionEvent) => {
    if (e.nativeEvent.actionName === 'increment') go(1);
    if (e.nativeEvent.actionName === 'decrement') go(-1);
  };

  return (
    <GestureDetector gesture={pan}>
      <View
        style={styles.tip}
        onLayout={(e) => (width.value = e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={`${t('tips.today')}. ${
          lang === 'en' ? `${tip.titleEn}. ${tip.textEn}` : `${tip.title}। ${tip.text}`
        }`}
        accessibilityValue={{ text: position }}
        accessibilityHint={t('tips.swipeHint')}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={onAction}
      >
        <View style={styles.tipHead}>
          <View style={styles.tipIcon}>
            <Icon name="lightbulb-on-outline" size={22} color="onTintSun" />
          </View>
          <Text variant="titleMedium" style={{ flex: 1, color: colors.onSurfaceVariant }}>
            {t('tips.today')}
          </Text>
        </View>

        <View style={textH ? { height: textH } : null}>
          <Animated.View style={[styles.body, slide]}>
            <Text variant="bodyLarge" style={styles.tipTitle}>
              {lang === 'en' ? tip.titleEn : tip.title}
            </Text>
            <Text variant="bodyLarge" style={{ color: colors.onSurfaceVariant }}>
              {lang === 'en' ? tip.textEn : tip.text}
            </Text>
          </Animated.View>
          {/* Every tip laid out unseen at the card's width, to find the tallest. */}
          <View style={styles.measure} pointerEvents="none" aria-hidden>
            {TIPS.map((x, i) => (
              <View
                key={x.id}
                onLayout={(e) => measure(i, e.nativeEvent.layout.height)}
                style={[styles.body, styles.measureText]}
              >
                <Text variant="bodyLarge" style={styles.tipTitle}>
                  {lang === 'en' ? x.titleEn : x.title}
                </Text>
                <Text variant="bodyLarge">{lang === 'en' ? x.textEn : x.text}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.dots}>
          {TIPS.map((x, i) => (
            <View key={x.id} style={[styles.dot, i === index && styles.dotOn]} />
          ))}
        </View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  tip: {
    backgroundColor: colors.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radius.xl,
    padding: 18,
    gap: 10,
    overflow: 'hidden',
  },
  tipHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tipIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.tintSun,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { gap: 4 },
  tipTitle: { color: colors.onSurface, fontWeight: '600' },
  measure: { position: 'absolute', left: 0, right: 0, top: 0, opacity: 0 },
  measureText: { position: 'absolute', left: 0, right: 0, top: 0 },
  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.surfaceContainerHighest },
  dotOn: { width: 16, backgroundColor: colors.primary },
});
