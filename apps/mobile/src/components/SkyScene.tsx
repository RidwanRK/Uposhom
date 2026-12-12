import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

/**
 * The scenery behind Home's day arc, drawn from the device's own clock: a sky that blends through
 * night, dawn, day, sunset and dusk, drifting clouds, a few birds by day, twinkling stars by night,
 * a warm glow on the horizon at sunrise and sunset, and green hills with trees along the bottom.
 * Decoration only: hidden from screen readers and still when reduced motion is on.
 */

// ---------------------------------------------------------------- the sky through the day

interface SkyKey {
  h: number;
  top: string;
  mid: string;
  bottom: string;
  cloud: string;
  cloudAlpha: number;
  hillBack: string;
  hillFront: string;
  /** Sunrise / sunset glow on the horizon, 0..1. */
  glow: number;
}

const NIGHT: Omit<SkyKey, 'h'> = {
  top: '#0A1230',
  mid: '#152150',
  bottom: '#26336A',
  cloud: '#8F9BC8',
  cloudAlpha: 0.16,
  hillBack: '#1B2D4A',
  hillFront: '#12233B',
  glow: 0,
};

const KEYS: SkyKey[] = [
  { h: 0, ...NIGHT },
  { h: 4.5, ...NIGHT, top: '#111A40', mid: '#232C62', bottom: '#3E3C78', cloudAlpha: 0.2 },
  {
    h: 5.6,
    top: '#34478A',
    mid: '#9C77A8',
    bottom: '#FFB08A',
    cloud: '#F6C7C0',
    cloudAlpha: 0.6,
    hillBack: '#3D6A66',
    hillFront: '#2C5450',
    glow: 0.75,
  },
  {
    h: 6.6,
    top: '#79B4EC',
    mid: '#F4CDBE',
    bottom: '#FFE3B5',
    cloud: '#FFF1EA',
    cloudAlpha: 0.85,
    hillBack: '#7DBF9C',
    hillFront: '#4F9F7C',
    glow: 0.5,
  },
  {
    h: 8.5,
    top: '#86C6F4',
    mid: '#CBE7FA',
    bottom: '#FFF4DB',
    cloud: '#FFFFFF',
    cloudAlpha: 0.92,
    hillBack: '#9BD3B0',
    hillFront: '#62B38C',
    glow: 0,
  },
  {
    h: 12.5,
    top: '#4FA9EC',
    mid: '#A3D7FA',
    bottom: '#E9F7FF',
    cloud: '#FFFFFF',
    cloudAlpha: 0.95,
    hillBack: '#93CFA9',
    hillFront: '#58AC83',
    glow: 0,
  },
  {
    h: 15.5,
    top: '#6BB3E8',
    mid: '#BCDFF5',
    bottom: '#FFEFD2',
    cloud: '#FFFFFF',
    cloudAlpha: 0.9,
    hillBack: '#94CCA4',
    hillFront: '#5AA67D',
    glow: 0.1,
  },
  {
    h: 17.2,
    top: '#6A86D0',
    mid: '#F0A79A',
    bottom: '#FFC47F',
    cloud: '#FFD9C7',
    cloudAlpha: 0.8,
    hillBack: '#7E9F7E',
    hillFront: '#56785E',
    glow: 0.85,
  },
  {
    h: 18.2,
    top: '#383C82',
    mid: '#A1609A',
    bottom: '#F0896A',
    cloud: '#D89AB0',
    cloudAlpha: 0.55,
    hillBack: '#3F4F66',
    hillFront: '#2D3B52',
    glow: 0.6,
  },
  {
    h: 19.3,
    ...NIGHT,
    top: '#161E4C',
    mid: '#2B2D66',
    bottom: '#463C78',
    cloudAlpha: 0.22,
    glow: 0.05,
  },
  { h: 24, ...NIGHT },
];

export type Sky = Omit<SkyKey, 'h'> & {
  /** Dark enough for white text on the upper (header) and middle (arc labels) parts. */
  darkTop: boolean;
  darkMid: boolean;
  /** 0 by day to 1 in the dead of night: how bright the stars are. */
  night: number;
  /** The sun is up (else the moon shows). */
  sunUp: boolean;
  /** Birds are about. */
  birds: boolean;
  /** 0 at midday to 1 on the horizon: how warm the sun looks. */
  low: number;
};

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const toHex = (rgb: number[]) =>
  `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const mix = (a: string, b: string, t: number) => {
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
  const sunUp = hour >= 5.8 && hour < 18.4;
  return {
    top,
    mid,
    bottom: mix(a.bottom, b.bottom, t),
    cloud: mix(a.cloud, b.cloud, t),
    cloudAlpha: a.cloudAlpha + (b.cloudAlpha - a.cloudAlpha) * t,
    hillBack: mix(a.hillBack, b.hillBack, t),
    hillFront: mix(a.hillFront, b.hillFront, t),
    glow: a.glow + (b.glow - a.glow) * t,
    darkTop: luminance(top) < 0.3,
    darkMid: luminance(mid) < 0.3,
    night: Math.max(0, Math.min(1, (0.12 - luminance(top)) / 0.1)),
    sunUp,
    birds: hour >= 6.3 && hour < 18,
    low: sunUp ? Math.max(0, 1 - Math.min(hour - 5.8, 18.4 - hour) / 2.2) : 0,
  };
}

// ---------------------------------------------------------------- backdrop

const HILLS_H = 50;

/** A loop from 0 to 1 over `ms`, forever (frozen at `rest` with reduced motion). */
function useLoop(ms: number, rest = 0.35): SharedValue<number> {
  const reduce = useReducedMotion();
  const v = useSharedValue(reduce ? rest : 0);
  useEffect(() => {
    if (reduce) return;
    v.value = withRepeat(withTiming(1, { duration: ms, easing: Easing.linear }), -1, false);
  }, [reduce, ms, v]);
  return v;
}

/**
 * Fills its parent (absolute): gradient, glow, stars, clouds, birds and hills. `width` and `height`
 * are the parent's measured size; `glowX` where across it (0..1) the sun is, for the horizon glow.
 *
 * The sky is drawn at that size in dp, never "100%": on Android react-native-svg keeps a percentage
 * shape at the size it was first drawn, so when the box grew (the doses loaded) the sky stopped short.
 */
export function SkyBackdrop({
  sky,
  width,
  height,
  glowX,
}: {
  sky: Sky;
  width: number;
  height: number;
  glowX: number;
}) {
  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={width} height={height} style={styles.sky}>
        <Defs>
          <LinearGradient id="skyFill" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={sky.top} />
            <Stop offset="0.55" stopColor={sky.mid} />
            <Stop offset="1" stopColor={sky.bottom} />
          </LinearGradient>
          <RadialGradient
            id="horizonGlow"
            cx={glowX}
            cy="0.62"
            rx="0.55"
            ry="0.4"
            fx={glowX}
            fy="0.62"
          >
            <Stop offset="0" stopColor="#FFB36B" stopOpacity={0.75} />
            <Stop offset="1" stopColor="#FFB36B" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={width} height={height} fill="url(#skyFill)" />
        {sky.glow > 0.02 ? (
          <Rect
            x={0}
            y={0}
            width={width}
            height={height}
            fill="url(#horizonGlow)"
            opacity={sky.glow}
          />
        ) : null}
      </Svg>

      {width > 0 && sky.night > 0.05 ? (
        <View style={[StyleSheet.absoluteFill, { opacity: sky.night }]}>
          {STARS.map(([x, y, r, delay], i) => (
            <Star key={i} x={(x / 100) * width} y={y} r={r} delay={delay} />
          ))}
        </View>
      ) : null}

      {width > 0
        ? CLOUDS.map((c, i) => (
            <Cloud
              key={i}
              width={width}
              top={c.top}
              scale={c.scale}
              ms={c.ms}
              offset={c.offset}
              color={sky.cloud}
              alpha={sky.cloudAlpha * c.alpha}
            />
          ))
        : null}

      {width > 0 && sky.birds ? <Flock width={width} dusk={sky.low > 0.5} /> : null}

      {width > 0 ? <Hills width={width} back={sky.hillBack} front={sky.hillFront} /> : null}
    </View>
  );
}

/** [x %, y px, radius, twinkle delay ms] */
const STARS: [number, number, number, number][] = [
  [6, 20, 1.3, 0],
  [15, 58, 1, 900],
  [27, 14, 1.6, 400],
  [35, 92, 1, 1500],
  [46, 34, 1.2, 700],
  [57, 12, 1, 1200],
  [64, 70, 1.4, 300],
  [73, 26, 1.1, 1700],
  [82, 48, 1.6, 600],
  [91, 18, 1, 1100],
  [96, 76, 1.2, 200],
  [21, 120, 0.9, 1300],
];

function Star({ x, y, r, delay }: { x: number; y: number; r: number; delay: number }) {
  const reduce = useReducedMotion();
  const o = useSharedValue(0.8);
  useEffect(() => {
    if (reduce) return;
    o.value = withDelay(
      delay,
      withRepeat(
        withSequence(withTiming(0.25, { duration: 1400 }), withTiming(0.95, { duration: 1400 })),
        -1,
      ),
    );
  }, [reduce, delay, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  const s = r * 2;
  return (
    <Animated.View
      style={[
        { position: 'absolute', left: x - r, top: y - r, width: s, height: s, borderRadius: r },
        { backgroundColor: '#FFFFFF' },
        style,
      ]}
    />
  );
}

const CLOUD_W = 96;
const CLOUD_H = 44;
const CLOUDS = [
  // A faint one up by the greeting; the full clouds drift below it, clear of the text.
  { top: 0, scale: 0.75, ms: 110_000, offset: 0.7, alpha: 0.45 },
  { top: 74, scale: 0.9, ms: 90_000, offset: 0.15, alpha: 0.9 },
  { top: 118, scale: 0.7, ms: 70_000, offset: 0.55, alpha: 0.75 },
];

/** A soft cloud drifting left to right across the card, then round again. */
function Cloud({
  width,
  top,
  scale,
  ms,
  offset,
  color,
  alpha,
}: {
  width: number;
  top: number;
  scale: number;
  ms: number;
  offset: number;
  color: string;
  alpha: number;
}) {
  const p = useLoop(ms, offset);
  const w = CLOUD_W * scale;
  const style = useAnimatedStyle(() => {
    const f = (p.value + offset) % 1;
    return { transform: [{ translateX: f * (width + w) - w }] };
  });
  return (
    <Animated.View style={[{ position: 'absolute', top, left: 0, opacity: alpha }, style]}>
      <Svg width={w} height={CLOUD_H * scale} viewBox={`0 0 ${CLOUD_W} ${CLOUD_H}`}>
        <G fill={color}>
          <Circle cx={26} cy={28} r={14} />
          <Circle cx={46} cy={20} r={19} />
          <Circle cx={67} cy={26} r={15} />
          <Circle cx={82} cy={32} r={10} />
          <Rect x={14} y={28} width={74} height={14} rx={7} />
        </G>
      </Svg>
    </Animated.View>
  );
}

/** Three birds crossing the sky now and then, wings flapping. */
function Flock({ width, dusk }: { width: number; dusk: boolean }) {
  const p = useLoop(26_000, 0.45);
  const travel = width + 360; // a long way past the edge, so there is a pause between passes
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: p.value * travel - 80 },
      { translateY: Math.sin(p.value * Math.PI * 6) * 5 },
    ],
  }));
  const color = dusk ? '#2A2238' : '#2E3A46';
  return (
    <Animated.View style={[{ position: 'absolute', top: 70, left: 0 }, style]}>
      <Bird x={0} y={12} size={18} color={color} delay={0} />
      <Bird x={24} y={0} size={14} color={color} delay={180} />
      <Bird x={40} y={18} size={11} color={color} delay={90} />
    </Animated.View>
  );
}

function Bird({
  x,
  y,
  size,
  color,
  delay,
}: {
  x: number;
  y: number;
  size: number;
  color: string;
  delay: number;
}) {
  const reduce = useReducedMotion();
  const flap = useSharedValue(1);
  useEffect(() => {
    if (reduce) return;
    flap.value = withDelay(
      delay,
      withRepeat(
        withSequence(
          withTiming(-0.5, { duration: 220, easing: Easing.inOut(Easing.quad) }),
          withTiming(1, { duration: 260, easing: Easing.inOut(Easing.quad) }),
        ),
        -1,
      ),
    );
  }, [reduce, delay, flap]);
  const style = useAnimatedStyle(() => ({ transform: [{ scaleY: flap.value }] }));
  const h = size * 0.45;
  return (
    <Animated.View style={[{ position: 'absolute', left: x, top: y, opacity: 0.7 }, style]}>
      <Svg width={size} height={h} viewBox="0 0 20 9">
        <Path
          d="M1 7 Q5.5 0.5 10 6 Q14.5 0.5 19 7"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </Svg>
    </Animated.View>
  );
}

/** Two rolling hills along the bottom, with a few round trees on the near one. */
function Hills({ width: w, back, front }: { width: number; back: string; front: string }) {
  const h = HILLS_H;
  const tree = (x: number, base: number, s: number) => (
    <G key={x}>
      <Rect x={x - 1.5 * s} y={base - 10 * s} width={3 * s} height={10 * s} rx={1} fill={front} />
      <Circle cx={x} cy={base - 14 * s} r={8 * s} fill={front} />
      <Circle cx={x - 5 * s} cy={base - 10 * s} r={5.5 * s} fill={front} />
      <Circle cx={x + 5 * s} cy={base - 10 * s} r={5.5 * s} fill={front} />
    </G>
  );
  return (
    <Svg width={w} height={h} style={{ position: 'absolute', left: 0, bottom: 0 }}>
      <Path
        d={`M0 ${h * 0.5} C ${w * 0.18} ${h * 0.18}, ${w * 0.38} ${h * 0.3}, ${w * 0.55} ${h * 0.46} S ${w * 0.86} ${h * 0.2}, ${w} ${h * 0.38} L ${w} ${h} L 0 ${h} Z`}
        fill={back}
        opacity={0.85}
      />
      <Path
        d={`M0 ${h * 0.72} C ${w * 0.22} ${h * 0.46}, ${w * 0.44} ${h * 0.78}, ${w * 0.68} ${h * 0.62} S ${w * 0.9} ${h * 0.5}, ${w} ${h * 0.6} L ${w} ${h} L 0 ${h} Z`}
        fill={front}
      />
      {[
        tree(w * 0.07, h * 0.66, 0.6),
        tree(w * 0.12, h * 0.64, 0.45),
        tree(w * 0.9, h * 0.6, 0.55),
      ]}
    </Svg>
  );
}

// ---------------------------------------------------------------- sun and moon

/**
 * The sun where the clock is now: a warm disc (deeper orange low on the horizon) with slowly turning
 * rays and a breathing glow. After dark, a crescent moon with a pale glow.
 */
export function SunMoon({ x, y, sky }: { x: number; y: number; sky: Sky }) {
  const reduce = useReducedMotion();
  const breathe = useSharedValue(0);
  const spin = useLoop(40_000, 0);
  useEffect(() => {
    if (reduce) return;
    breathe.value = withRepeat(
      withTiming(1, { duration: 2600, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
  }, [reduce, breathe]);
  const halo = useAnimatedStyle(() => ({
    opacity: 0.3 + breathe.value * 0.25,
    transform: [{ scale: 1 + breathe.value * 0.15 }],
  }));
  const rays = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value * 360}deg` }] }));

  const BOX = 76;
  const core = mix('#FFC94A', '#FF7A3D', sky.low);
  const edge = mix('#FF9F2E', '#F2552C', sky.low);
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.body, { left: x - BOX / 2, top: y - BOX / 2, width: BOX, height: BOX }]}
    >
      <Animated.View
        style={[
          styles.halo,
          { backgroundColor: sky.sunUp ? mix(core, '#FFFFFF', 0.35) : '#FFF6D8' },
          halo,
        ]}
      />
      {sky.sunUp ? (
        <>
          <Animated.View style={[StyleSheet.absoluteFill, rays]}>
            <Svg width={BOX} height={BOX} viewBox="-38 -38 76 76">
              {Array.from({ length: 12 }, (_, i) => (
                <Rect
                  key={i}
                  x={-1.6}
                  y={-30}
                  width={3.2}
                  height={i % 2 ? 6 : 9}
                  rx={1.6}
                  fill={core}
                  opacity={0.8}
                  transform={`rotate(${i * 30})`}
                />
              ))}
            </Svg>
          </Animated.View>
          <Svg width={36} height={36} viewBox="-18 -18 36 36">
            <Defs>
              <RadialGradient id="sunCore" cx="0.4" cy="0.38" r="0.6">
                <Stop offset="0" stopColor="#FFF3C4" />
                <Stop offset="0.45" stopColor={core} />
                <Stop offset="1" stopColor={edge} />
              </RadialGradient>
            </Defs>
            <Circle r={17} fill="url(#sunCore)" />
          </Svg>
        </>
      ) : (
        <Svg width={34} height={34} viewBox="-17 -17 34 34">
          {/* The lit crescent: the left half disc minus a half ellipse. */}
          <Path
            d="M0 -15 A15 15 0 0 0 0 15 A8 15 0 0 1 0 -15 Z"
            fill="#FFF3D1"
            transform="translate(3 0)"
          />
          <Circle cx={-6} cy={-3} r={1.6} fill="#E9D9A6" opacity={0.8} />
          <Circle cx={-4} cy={6} r={1.1} fill="#E9D9A6" opacity={0.7} />
        </Svg>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sky: { position: 'absolute', left: 0, top: 0 },
  body: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', width: 54, height: 54, borderRadius: 27 },
});
