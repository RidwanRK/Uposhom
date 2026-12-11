import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { colors } from '../theme/colors';

/**
 * The light behind Home's day panel, drawn from the device's own clock in the app's own palette.
 *
 * - Day: a pale sage-to-ivory wash that dissolves into the page, a gold sun with a soft bloom and a
 *   few slow, out-of-focus light motes.
 * - Dawn and dusk: champagne, apricot and dusty-rose tones, passing through to the night.
 * - Night: deep evergreen with a faint moonlit mist on the horizon, fine twinkling stars and, now
 *   and then, a single thin shooting star.
 *
 * Decoration only: hidden from screen readers and still when reduced motion is on.
 */

// ---------------------------------------------------------------- the light through the day

interface SkyKey {
  h: number;
  top: string;
  mid: string;
  bottom: string;
  /** The sun (or moon) and its trail. */
  accent: string;
  /** How much of the starfield shows, 0..1. */
  night: number;
}

const NIGHT: Omit<SkyKey, 'h'> = {
  top: '#0E231D',
  mid: '#16342B',
  bottom: '#21443A',
  accent: '#E9DCC4',
  night: 1,
};

const KEYS: SkyKey[] = [
  { h: 0, ...NIGHT },
  { h: 4.6, ...NIGHT, top: '#10271F', mid: '#1B3A30', bottom: '#2C4B40', night: 0.9 },
  { h: 5.5, top: '#2A3A35', mid: '#5E625B', bottom: '#B49C86', accent: '#F0C79C', night: 0.35 },
  { h: 6.1, top: '#E4D3C0', mid: '#EEE0CF', bottom: '#F6F0E7', accent: '#E0A465', night: 0 },
  { h: 6.8, top: '#E7DACA', mid: '#F0E5D7', bottom: '#F7F5F0', accent: '#E0A465', night: 0 },
  { h: 8.5, top: '#E2EAE3', mid: '#ECF1EB', bottom: '#F7F5F0', accent: '#D6AC5E', night: 0 },
  { h: 12.5, top: '#DFE9E3', mid: '#EBF1EC', bottom: '#F7F5F0', accent: '#D8B163', night: 0 },
  { h: 15.5, top: '#EAE3D3', mid: '#F1ECE1', bottom: '#F7F5F0', accent: '#D6A05A', night: 0 },
  { h: 17.3, top: '#E0C6B1', mid: '#ECD9C9', bottom: '#F4ECE3', accent: '#D28A57', night: 0 },
  { h: 18.0, top: '#D4B5A0', mid: '#E2CBBA', bottom: '#EFE3D7', accent: '#D28A57', night: 0 },
  { h: 18.5, top: '#2E3B37', mid: '#5A5A54', bottom: '#9E8C7B', accent: '#E3B88E', night: 0.4 },
  { h: 19.3, ...NIGHT, top: '#12291F', mid: '#1A3A30', bottom: '#26493D', night: 0.85 },
  { h: 24, ...NIGHT },
];

export type Sky = Omit<SkyKey, 'h'> & {
  /** Dark enough for white text on the upper (header) and middle (arc labels) parts. */
  darkTop: boolean;
  darkMid: boolean;
  /** The sun is up (else the moon shows). */
  sunUp: boolean;
};

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const toHex = (rgb: number[]) =>
  `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
export const mix = (a: string, b: string, t: number) => {
  const x = hex(a);
  const y = hex(b);
  return toHex(x.map((v, i) => v + (y[i]! - v) * t));
};
/** Relative luminance (WCAG), 0 black to 1 white. */
function luminance(c: string): number {
  const [r, g, b] = hex(c).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** Hours since local midnight on the device's clock, e.g. 15.5 at 3:30 PM. */
export function deviceHour(now: number): number {
  const d = new Date(now);
  return d.getHours() + d.getMinutes() / 60;
}

/** The sky at an hour of the day (0..24): the two nearest keyframes, blended. */
export function skyAt(hour: number): Sky {
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1]!.h <= hour) i++;
  const a = KEYS[i]!;
  const b = KEYS[i + 1]!;
  const t = Math.max(0, Math.min(1, (hour - a.h) / (b.h - a.h)));
  const top = mix(a.top, b.top, t);
  const mid = mix(a.mid, b.mid, t);
  return {
    top,
    mid,
    bottom: mix(a.bottom, b.bottom, t),
    accent: mix(a.accent, b.accent, t),
    night: a.night + (b.night - a.night) * t,
    // White or ink, whichever has more contrast: they tie at a luminance of about 0.2.
    darkTop: luminance(top) < 0.2,
    darkMid: luminance(mid) < 0.2,
    sunUp: hour >= 5.8 && hour < 18.4,
  };
}

// ---------------------------------------------------------------- backdrop

/** A loop from 0 to 1 and back over `ms` (frozen at `rest` with reduced motion). */
function useBreath(ms: number, delay = 0, rest = 0.5) {
  const reduce = useReducedMotion();
  const v = useSharedValue(reduce ? rest : 0);
  useEffect(() => {
    if (reduce) return;
    v.value = withDelay(
      delay,
      withRepeat(withTiming(1, { duration: ms, easing: Easing.inOut(Easing.sin) }), -1, true),
    );
  }, [reduce, ms, delay, v]);
  return v;
}

/**
 * Fills its parent (absolute). `width` is the parent's width; `glowX` where on it (0..1) the sun
 * is, for its bloom. `height` is the panel's height.
 */
export function SkyBackdrop({
  sky,
  width,
  glowX,
}: {
  sky: Sky;
  width: number;
  glowX: number;
}) {
  const dark = sky.darkMid;
  // The fade takes the last part of the panel: longer after dark, when there is more to blend.
  const fadeFrom = dark ? 0.58 : 0.7;
  const fadeAt = (f: number) => fadeFrom + (1 - fadeFrom) * f;
  // (the stops before the fade are implied: a gradient holds its first stop's value up to it)
  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="skyFill" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={sky.top} />
            <Stop offset="0.55" stopColor={sky.mid} />
            <Stop offset="1" stopColor={sky.bottom} />
          </LinearGradient>
          {/* The sun's (or the moon's) light over the whole panel. */}
          <RadialGradient id="bloom" cx={glowX} cy="0.36" rx="0.7" ry="0.6" fx={glowX} fy="0.36">
            <Stop offset="0" stopColor={sky.accent} stopOpacity={dark ? 0.16 : 0.24} />
            <Stop offset="1" stopColor={sky.accent} stopOpacity={0} />
          </RadialGradient>
          {/* Night only: a moonlit mist low on the horizon. */}
          <RadialGradient id="mist" cx="0.5" cy="0.62" rx="0.9" ry="0.3">
            <Stop offset="0" stopColor={sky.accent} stopOpacity={0.1} />
            <Stop offset="1" stopColor={sky.accent} stopOpacity={0} />
          </RadialGradient>
          {/* The lower part dissolves into the page on an eased curve, so there is no edge. */}
          <LinearGradient id="toPage" x1="0" y1="0" x2="0" y2="1">
            {[[0, 0] as [number, number], ...FADE, [1, 1] as [number, number]].map(([f, o]) => (
              <Stop key={f} offset={fadeAt(f)} stopColor={colors.background} stopOpacity={o} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#skyFill)" />
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#bloom)" />
        {sky.night > 0.05 ? (
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#mist)" opacity={sky.night} />
        ) : null}
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#toPage)" />
      </Svg>

      {width > 0 && sky.night > 0.05 ? (
        <View style={[StyleSheet.absoluteFill, { opacity: sky.night }]}>
          {STARS.map(([x, y, r, ms, delay], i) => (
            <Star key={i} x={(x / 100) * width} y={y} r={r} ms={ms} delay={delay} />
          ))}
          <ShootingStar width={width} />
        </View>
      ) : null}

      {width > 0 && sky.night < 0.5 ? (
        <View style={[StyleSheet.absoluteFill, { opacity: 1 - sky.night * 2 }]}>
          {MOTES.map((m, i) => (
            <Mote key={i} width={width} color={sky.accent} {...m} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** The fade into the page as [share of the fade, opacity]: an ease-in-out, so neither end shows. */
const FADE: [number, number][] = [
  [0.15, 0.04],
  [0.3, 0.12],
  [0.45, 0.26],
  [0.6, 0.45],
  [0.75, 0.68],
  [0.88, 0.87],
  [0.95, 0.96],
];

// ---------------------------------------------------------------- night: stars

/** [x %, y px, radius, twinkle period ms, delay ms]: kept to the upper sky, above the arc. */
const STARS: [number, number, number, number, number][] = [
  [5, 18, 0.8, 3400, 0],
  [12, 64, 0.6, 4200, 900],
  [19, 30, 1.1, 3800, 300],
  [27, 88, 0.6, 5000, 1700],
  [33, 12, 0.7, 3600, 1200],
  [41, 52, 0.9, 4600, 400],
  [48, 24, 0.6, 3900, 2100],
  [56, 72, 0.7, 4400, 700],
  [62, 16, 1.0, 3300, 1500],
  [69, 46, 0.6, 5200, 200],
  [74, 98, 0.8, 4100, 1900],
  [81, 26, 0.7, 3700, 1000],
  [88, 60, 1.1, 4800, 600],
  [94, 14, 0.6, 3500, 2400],
  [97, 82, 0.7, 4300, 1300],
];

function Star({ x, y, r, ms, delay }: { x: number; y: number; r: number; ms: number; delay: number }) {
  const v = useBreath(ms, delay, 0.6);
  const style = useAnimatedStyle(() => ({
    opacity: 0.25 + v.value * 0.6,
    transform: [{ scale: 0.8 + v.value * 0.35 }],
  }));
  const size = r * 2;
  return (
    <Animated.View
      style={[
        styles.star,
        { left: x - r, top: y - r, width: size, height: size, borderRadius: r },
        style,
      ]}
    />
  );
}

/** Once every 11 seconds or so, a fine streak of light falls across the upper sky. */
function ShootingStar({ width }: { width: number }) {
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    t.value = withRepeat(
      withSequence(
        withDelay(9500, withTiming(1, { duration: 1100, easing: Easing.out(Easing.quad) })),
        withTiming(0, { duration: 0 }),
      ),
      -1,
    );
  }, [reduce, t]);
  const LEN = 70;
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(t.value, [0, 0.12, 0.7, 1], [0, 0.9, 0.5, 0]),
    transform: [
      { translateX: interpolate(t.value, [0, 1], [width * 0.18, width * 0.62]) },
      { translateY: interpolate(t.value, [0, 1], [8, 58]) },
      { rotate: '24deg' },
    ],
  }));
  if (reduce) return null;
  return (
    <Animated.View style={[styles.shooting, { width: LEN }, style]}>
      <Svg width={LEN} height={2}>
        <Defs>
          <LinearGradient id="streak" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0} />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0.95} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={LEN} height={1.4} rx={0.7} fill="url(#streak)" />
      </Svg>
    </Animated.View>
  );
}

// ---------------------------------------------------------------- day: light motes

/** Out-of-focus light (bokeh) drifting very slowly: x %, y px, size, drift period. */
const MOTES = [
  { x: 14, y: 34, size: 120, ms: 11000, delay: 0 },
  { x: 72, y: 12, size: 90, ms: 13000, delay: 1800 },
  { x: 88, y: 118, size: 140, ms: 15000, delay: 900 },
];

function Mote({
  width,
  color,
  x,
  y,
  size,
  ms,
  delay,
}: {
  width: number;
  color: string;
  x: number;
  y: number;
  size: number;
  ms: number;
  delay: number;
}) {
  const v = useBreath(ms, delay);
  const style = useAnimatedStyle(() => ({
    opacity: 0.5 + v.value * 0.5,
    transform: [{ translateX: -10 + v.value * 20 }, { translateY: -4 + v.value * 8 }],
  }));
  const id = `mote${x}`;
  return (
    <Animated.View
      style={[
        { position: 'absolute', left: (x / 100) * width - size / 2, top: y - size / 2 },
        style,
      ]}
    >
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id={id} cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor={color} stopOpacity={0.16} />
            <Stop offset="0.6" stopColor={color} stopOpacity={0.06} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}

// ---------------------------------------------------------------- the sun and the moon

/**
 * Where the clock is now, centred on (0, 0) of its parent: by day a gold disc lit from within with a
 * soft breathing bloom; after dark a fine crescent with a pale, cool glow.
 */
export function SunMoon({ sky }: { sky: Sky }) {
  const v = useBreath(3600);
  const bloom = useAnimatedStyle(() => ({
    opacity: 0.75 + v.value * 0.25,
    transform: [{ scale: 0.92 + v.value * 0.16 }],
  }));
  const BOX = 96;
  const glow = sky.sunUp ? sky.accent : '#F3ECDD';
  const id = sky.sunUp ? 'sunBloom' : 'moonBloom';
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.body, { left: -BOX / 2, top: -BOX / 2, width: BOX, height: BOX }]}
    >
      {/* A soft bloom of light that breathes, never a hard ring. */}
      <Animated.View style={[StyleSheet.absoluteFill, bloom]}>
        <Svg width={BOX} height={BOX}>
          <Defs>
            <RadialGradient id={id} cx="0.5" cy="0.5" r="0.5">
              <Stop offset="0" stopColor={glow} stopOpacity={sky.sunUp ? 0.55 : 0.32} />
              <Stop offset="0.35" stopColor={glow} stopOpacity={sky.sunUp ? 0.2 : 0.12} />
              <Stop offset="1" stopColor={glow} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={BOX / 2} cy={BOX / 2} r={BOX / 2} fill={`url(#${id})`} />
        </Svg>
      </Animated.View>
      {sky.sunUp ? (
        <Svg width={24} height={24} viewBox="-12 -12 24 24">
          <Defs>
            <RadialGradient id="sunCore" cx="0.42" cy="0.4" r="0.62">
              <Stop offset="0" stopColor="#FFFCF4" />
              <Stop offset="0.5" stopColor={mix(sky.accent, '#FFF1D2', 0.55)} />
              <Stop offset="1" stopColor={sky.accent} />
            </RadialGradient>
          </Defs>
          <Circle r={11} fill="url(#sunCore)" />
        </Svg>
      ) : (
        <Svg width={26} height={26} viewBox="-13 -13 26 26">
          <Path
            d="M0 -11 A11 11 0 0 0 0 11 A6 11 0 0 1 0 -11 Z"
            fill="#F3ECDD"
            transform="translate(3 0)"
          />
        </Svg>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  star: { position: 'absolute', backgroundColor: colors.surfaceBright },
  shooting: { position: 'absolute', left: 0, top: 0, height: 2 },
});
