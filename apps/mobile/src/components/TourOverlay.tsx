import * as Haptics from 'expo-haptics';
import { useSegments } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { BackHandler, Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { isMainGuide, stepsOf, type GuideStep } from '../data/guides';
import { openFirstTab } from '../hooks/useGuide';
import { useT } from '../i18n';
import { useTour, WELCOME, type ActiveGuide } from '../store/tour';
import { colors } from '../theme/colors';
import { ABS, elevation, radius } from '../theme/spacing';
import { cardTop, litArea, revealOffset, sameBox, type Box } from '../utils/tourPlacement';
import { Button } from './Button';
import { Icon } from './Icon';
import { Halo } from './Misc';
import { Text } from './Text';
import { findTarget, measure } from './TourTarget';

/** How long to look for a button before passing its step: longer when a screen has yet to open. */
const WAIT_OPENING = 2500;
const WAIT = 250;
/** Stop waiting for a button to hold still (something on it is animated) and light it as it is. */
const SETTLE_MAX = 1500;
const DIM = 'rgba(8,20,16,0.74)';

/** The routes a main guide walks through. Anywhere else (an alarm, a notification's screen) ends it. */
const MAIN_ROUTES = new Set(['(tabs)', '(pharmacy)']);

const tap = () => void Haptics.selectionAsync().catch(() => undefined);

/**
 * The button guide on top of the app (src/data/guides.ts): the screen dims, one real button stays
 * lit with a pulsing ring, and a card beside it says what the button is for. Tapping the lit button is
 * how the guide goes on. Only the tabs and the menu really open; any other tap just moves on, so
 * nothing is saved, sent or charged by following it.
 *
 * Mounted twice: over the whole app, and (`inMenu`) inside the ☰ panel, which is a window of its own
 * that nothing outside can be drawn over.
 */
export function TourOverlay({ inMenu = false }: { inMenu?: boolean }) {
  const active = useTour((s) => s.active);
  const route = (useSegments() as string[])[0];
  const away = !!active && isMainGuide(active.guide) && !MAIN_ROUTES.has(route ?? '');

  useEffect(() => {
    if (away && !inMenu) useTour.getState().interrupt();
  }, [away, inMenu]);

  if (!active || away) return null;
  const step = stepsOf(active.guide)[active.index];
  if (!!step?.inMenu !== inMenu) {
    return inMenu || !step ? null : <MenuWatch key={step.at} at={step.at} />;
  }
  return step ? <StepStage active={active} step={step} /> : <EdgeStage active={active} />;
}

/** The app under the guide: screen readers stay on the guide's card while one is showing. */
export function TourStage({ children }: { children: ReactNode }) {
  const covered = useTour((s) => !!s.active?.shown);
  return (
    <View
      style={{ flex: 1 }}
      importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
      accessibilityElementsHidden={covered}
    >
      {children}
    </View>
  );
}

/** A step belongs to the ☰ panel, which draws it. If the panel never opened, the guide ends. */
function MenuWatch({ at }: { at: string }) {
  useEffect(() => {
    const id = setTimeout(() => {
      if (!findTarget(at)) useTour.getState().finish();
    }, WAIT_OPENING + 500);
    return () => clearTimeout(id);
  }, [at]);
  return null;
}

/** Android's Back button moves the guide, not the screen under it. */
function useBackButton(onBack: () => void, enabled: boolean) {
  const latest = useRef(onBack);
  useEffect(() => {
    latest.current = onBack;
  });
  useEffect(() => {
    if (!enabled || Platform.OS === 'web') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      latest.current();
      return true;
    });
    return () => sub.remove();
  }, [enabled]);
}

// ---------------------------------------------------------------- one step

function StepStage({ active, step }: { active: ActiveGuide; step: GuideStep }) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const root = useRef<ComponentRef<typeof View>>(null);
  const [screen, setScreen] = useState({ width: 0, height: 0 });
  const [lit, setLit] = useState<Box | null>(null);
  const [cardHeight, setCardHeight] = useState(0);
  const { next, back, finish, markShown } = useTour.getState();

  const steps = stepsOf(active.guide);
  const before = steps[active.index - 1];
  // A step that opened a tab or the menu cannot be undone by going one card back.
  const canGoBack = !!before && !before.press;
  const last = active.index === steps.length - 1 && !isMainGuide(active.guide);
  const opening = !!before?.press;

  // Find the button, scroll it into view, wait until it holds still, then keep following it: a page
  // that finishes loading, or a turned phone, moves it.
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    let seenAt = Date.now();
    const began = Date.now();
    let previous: Box | null = null;
    let revealed = false;
    let placed = false;
    setLit(null);
    Keyboard.dismiss();

    const again = (ms: number) => {
      timer = setTimeout(() => void look(), ms);
    };
    const look = async () => {
      const target = findTarget(step.at);
      const [box, view, page] = await Promise.all([
        measure(target?.node()),
        measure(root.current),
        measure(target?.page?.node()),
      ]);
      if (!alive) return;
      const missing = () => {
        if (Date.now() - seenAt <= (opening ? WAIT_OPENING : WAIT)) return again(60);
        // Not on this screen (nothing to add, no Premium row, ...): on to the next one.
        if (!active.forward && active.index > 0) back();
        else next();
      };
      if (!target || !box || !view) return missing();

      if (target.page && page && !revealed) {
        revealed = true;
        const to = revealOffset(box, page, target.page.offset());
        if (to !== null) {
          target.page.scrollTo(to, !reduce);
          previous = null;
          seenAt = Date.now();
          return again(120);
        }
      }
      const still = !!previous && sameBox(previous, box);
      previous = box;
      if (!still && placed) revealed = false;
      if (still || (!placed && Date.now() - began > SETTLE_MAX)) {
        const area = litArea(box, view, page);
        if (area.width < 8 || area.height < 8) return missing();
        const here = { ...area, x: area.x - view.x, y: area.y - view.y };
        setLit((old) => (old && sameBox(old, here) ? old : here));
        if (!placed) markShown();
        placed = true;
      }
      seenAt = Date.now();
      again(still && placed ? 400 : 80);
    };
    void look();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
    // One search per step; the rest only changes together with it.
  }, [active.guide, active.index, step.at]);

  const leave = () => (canGoBack ? back() : finish());
  // Inside the menu its own window gets the Back button (AccountMenu).
  useBackButton(leave, active.shown && !step.inMenu);

  const go = () => {
    tap();
    if (step.press) findTarget(step.at)?.press();
    next();
  };

  const bump = useSharedValue(0);
  const nudge = () => {
    tap();
    if (reduce) return;
    bump.value = withSequence(
      withTiming(1, { duration: 120 }),
      withTiming(0, { duration: 220, easing: Easing.out(Easing.quad) }),
    );
  };

  const title = t(step.title).replace(/^\+\s*/, '');
  const body = t(step.body);
  const hint = t(step.press ? 'guide.tapOpen' : last ? 'guide.tapLast' : 'guide.tapNext');
  const corner = lit ? Math.min(lit.height / 2, radius.xl) : 0;

  return (
    <View
      ref={root}
      collapsable={false}
      style={ABS}
      pointerEvents={active.shown ? 'auto' : 'none'}
      accessibilityViewIsModal={active.shown}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setScreen((s) => (s.width === width && s.height === height ? s : { width, height }));
      }}
    >
      {active.shown ? (
        <>
          <Svg
            width={screen.width}
            height={screen.height}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          >
            <Path d={dimPath(screen, lit, corner)} fill={DIM} fillRule="evenodd" />
          </Svg>
          {/* A tap beside the button points back at it. */}
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={nudge}
            accessible={false}
            importantForAccessibility="no"
          />
        </>
      ) : null}

      {lit && active.shown ? (
        <>
          <Ring box={lit} corner={corner} bump={bump} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={title}
            accessibilityHint={hint}
            onPress={go}
            style={[styles.lit, { left: lit.x, top: lit.y, width: lit.width, height: lit.height }]}
          />
          <View
            style={[
              styles.card,
              {
                top: cardTop(
                  lit,
                  cardHeight,
                  insets.top + 8,
                  screen.height - Math.max(insets.bottom, 8) - 8,
                ),
                // Measured first, so it never jumps into place.
                opacity: cardHeight ? 1 : 0,
              },
            ]}
            onLayout={(e) => setCardHeight(e.nativeEvent.layout.height)}
          >
            <View
              style={styles.track}
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: steps.length, now: active.index + 1 }}
            >
              <View
                style={[
                  styles.progress,
                  { width: `${((active.index + 1) / steps.length) * 100}%` },
                ]}
              />
            </View>
            <View style={{ gap: 4 }} accessible accessibilityLiveRegion="polite">
              <Text variant="headlineSmall">{title}</Text>
              <Text variant="bodyLarge">{body}</Text>
            </View>
            <View style={styles.hint}>
              <Icon name="gesture-tap" size={22} color="primary" />
              <Text variant="labelLarge" style={{ color: colors.primary, flex: 1 }}>
                {hint}
              </Text>
            </View>
            <View style={styles.buttons}>
              {canGoBack ? (
                <Button
                  label={t('common.back')}
                  icon="arrow-left"
                  variant="ghost"
                  fullWidth={false}
                  onPress={back}
                />
              ) : null}
              <View style={{ flex: 1 }} />
              <Button label={t('guide.skip')} variant="ghost" fullWidth={false} onPress={finish} />
            </View>
          </View>
        </>
      ) : null}
    </View>
  );
}

/** The whole screen, less a rounded window over the lit button. */
function dimPath(screen: { width: number; height: number }, lit: Box | null, r: number): string {
  const all = `M0 0H${screen.width}V${screen.height}H0Z`;
  if (!lit) return all;
  const { x, y, width: w, height: h } = lit;
  const c = Math.min(r, w / 2, h / 2);
  return (
    `${all}M${x + c} ${y}H${x + w - c}A${c} ${c} 0 0 1 ${x + w} ${y + c}` +
    `V${y + h - c}A${c} ${c} 0 0 1 ${x + w - c} ${y + h}` +
    `H${x + c}A${c} ${c} 0 0 1 ${x} ${y + h - c}V${y + c}A${c} ${c} 0 0 1 ${x + c} ${y}Z`
  );
}

/** A steady edge around the lit button and, unless motion is reduced, a second one spreading out. */
function Ring({ box, corner, bump }: { box: Box; corner: number; bump: { value: number } }) {
  const reduce = useReducedMotion();
  const p = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    p.value = withRepeat(
      withTiming(1, { duration: 1400, easing: Easing.out(Easing.quad) }),
      -1,
      false,
    );
  }, [reduce, p]);
  const spread = useAnimatedStyle(() => {
    const grow = reduce ? 0 : p.value * 10;
    return {
      opacity: reduce ? 0 : 0.8 * (1 - p.value),
      margin: -grow,
      borderRadius: corner + grow,
    };
  });
  const edge = useAnimatedStyle(() => ({ borderWidth: 3 + bump.value * 4 }));
  const at = { left: box.x, top: box.y, width: box.width, height: box.height };
  return (
    <View pointerEvents="none" style={[styles.lit, at]}>
      <Animated.View style={[ABS, styles.ring, spread]} />
      <Animated.View style={[ABS, styles.ring, { borderRadius: corner }, edge]} />
    </View>
  );
}

// ---------------------------------------------------------------- welcome and closing cards

function EdgeStage({ active }: { active: ActiveGuide }) {
  const t = useT();
  const { next, finish, markShown } = useTour.getState();
  const welcome = active.index === WELCOME;

  useEffect(() => {
    markShown();
  }, [markShown]);
  // The welcome card has one way on: Back does not pass it by.
  useBackButton(() => (welcome ? undefined : finish()), true);

  const close = () => {
    finish();
    openFirstTab();
  };

  return (
    <View style={[ABS, styles.edge]} accessibilityViewIsModal>
      <View style={styles.edgeCard}>
        <View style={{ alignItems: 'center', gap: 12 }} accessibilityLiveRegion="polite">
          <Halo icon={welcome ? 'gesture-tap-button' : 'check'} tint="mint" size={88} />
          <Text variant="headlineMedium" style={styles.center} accessibilityRole="header">
            {t(welcome ? 'guide.welcomeTitle' : 'guide.doneTitle')}
          </Text>
          <Text variant="bodyLarge" style={styles.center}>
            {t(
              welcome
                ? 'guide.welcomeBody'
                : active.guide === 'pharmacy'
                  ? 'guide.doneBodyPharmacy'
                  : 'guide.doneBody',
            )}
          </Text>
        </View>
        {welcome ? (
          <Button label={t('guide.start')} size="lg" icon="play" onPress={next} />
        ) : (
          <Button label={t('common.ok')} size="lg" onPress={close} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  lit: { position: 'absolute' },
  ring: { borderWidth: 3, borderColor: colors.secondaryContainer },
  card: {
    position: 'absolute',
    left: 16,
    right: 16,
    maxWidth: 480,
    alignSelf: 'center',
    gap: 10,
    paddingTop: 16,
    paddingHorizontal: 18,
    paddingBottom: 4,
    borderRadius: radius.xl,
    backgroundColor: colors.surfaceContainerLowest,
    ...elevation.bar,
  },
  track: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.surfaceContainer,
    overflow: 'hidden',
  },
  progress: { height: 4, borderRadius: 2, backgroundColor: colors.primary },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  // The ghost buttons carry their own side padding: pulled out so their words line up with the text.
  buttons: { flexDirection: 'row', alignItems: 'center', marginHorizontal: -10 },
  edge: { backgroundColor: DIM, alignItems: 'center', justifyContent: 'center', padding: 20 },
  edgeCard: {
    width: '100%',
    maxWidth: 440,
    gap: 20,
    padding: 22,
    paddingTop: 28,
    borderRadius: radius.xl,
    backgroundColor: colors.surfaceContainerLowest,
    ...elevation.bar,
  },
  center: { textAlign: 'center' },
});
