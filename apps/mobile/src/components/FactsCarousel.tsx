import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  FlatList,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { TIPS } from '../data/tips';
import { useLang, useT } from '../i18n';
import { colors } from '../theme/colors';
import { radius } from '../theme/spacing';
import { toBn } from '../utils/bangla';
import { Icon } from './Icon';
import { Text } from './Text';

const INTERVAL_MS = 6000;

/**
 * Health Advice Carousel (redesign home: স্বাস্থ্য টিপস): a tint-sun card, auto-swipes every 6s. It never moves against
 * the user's will: it pauses while touched, stops entirely when Android's "remove animations" is on,
 * and always has manual swipe plus position dots.
 */
export function FactsCarousel() {
  const t = useT();
  const lang = useLang();
  const listRef = useRef<FlatList>(null);
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const [touching, setTouching] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => alive && setReduceMotion(v));
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  const goTo = useCallback(
    (i: number) => {
      listRef.current?.scrollToOffset({ offset: i * width, animated: !reduceMotion });
      setIndex(i);
    },
    [width, reduceMotion],
  );

  useEffect(() => {
    if (reduceMotion || touching || width === 0) return;
    const timer = setInterval(() => goTo((index + 1) % TIPS.length), INTERVAL_MS);
    return () => clearInterval(timer);
  }, [reduceMotion, touching, width, index, goTo]);

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  return (
    <View
      style={styles.card}
      onLayout={onLayout}
      onTouchStart={() => setTouching(true)}
      onTouchEnd={() => setTouching(false)}
      onTouchCancel={() => setTouching(false)}
      accessibilityLabel={t('tips.title')}
    >
      <View style={styles.header}>
        <View style={styles.tile}>
          <Icon name="lightbulb-on-outline" size={24} color="onTintSun" />
        </View>
        <Text variant="titleMedium" style={{ flex: 1, color: colors.onTintSun }}>
          {t('tips.title')}
        </Text>
        <Text variant="labelSmall" style={{ color: colors.onTintSun }}>
          {t('tips.position', { n: toBn(index + 1), total: toBn(TIPS.length) })}
        </Text>
      </View>
      {width > 0 ? (
        <FlatList
          ref={listRef}
          data={TIPS}
          extraData={lang}
          keyExtractor={(i) => i.id}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
          onScrollBeginDrag={() => setTouching(true)}
          onScrollEndDrag={() => setTouching(false)}
          renderItem={({ item }) => (
            <View style={{ width: width - 0, paddingHorizontal: 16, paddingBottom: 6 }}>
              <Text variant="bodyLarge" color="onSurface" style={{ minHeight: 72 }}>
                {lang === 'en' ? item.textEn : item.text}
              </Text>
            </View>
          )}
        />
      ) : null}
      <View style={styles.dots}>
        {TIPS.map((tip, i) => (
          <View key={tip.id} style={[styles.dot, i === index && styles.dotOn]} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.tintSun,
    borderRadius: radius.xl,
    paddingVertical: 16,
    borderWidth: 1,
    borderColor: 'rgba(189,201,196,0.7)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  tile: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceContainerLowest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, paddingTop: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(124,74,0,0.25)' },
  dotOn: { width: 20, backgroundColor: colors.onTintSun },
});
