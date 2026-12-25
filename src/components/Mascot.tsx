import { memo, useState, type ReactNode } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect, SvgXml } from 'react-native-svg';
import type { NetworkKind } from '../../modules/burn-engine';
import type { Cause } from '../../modules/burn-engine/give';
import { useMoves, type Motion, type Move } from '../hooks/useMoves';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { accents, colors } from '../theme';
import { OUTFIT_BOX, OUTFITS } from './outfits/shapes';

export type Mood = 'hungry' | 'eating' | 'resting' | 'full' | 'sad' | 'racing' | 'helping';

const LABELS: Record<Mood, string> = {
  hungry: 'Loop looks hungry',
  eating: 'Loop is munching data',
  resting: 'Loop is resting',
  full: 'Loop is full and happy',
  sad: 'Loop feels unwell',
  racing: 'Loop is racing',
  helping: 'Loop is helping',
};

/** Names the outfit. Loop is only dressed for a cause, and then waits for someone to help, not for food. */
function describe(mood: Mood, outfit?: Cause): string {
  if (!outfit) return LABELS[mood];
  return (mood === 'hungry' ? 'Loop is ready to help' : LABELS[mood]).replace('Loop', `Loop ${OUTFITS[outfit].name}`);
}

/** Wi-Fi Loop matches wifiLoop in scripts/render-assets.mjs. */
const LOOKS = {
  mobile: { body: accents.mobile.main, feet: accents.mobile.dark, shine: '#B9F6DA', cheeks: colors.sun },
  wifi: { body: accents.wifi.main, feet: accents.wifi.dark, shine: '#E8F5FF', cheeks: '#FFB3C1' },
};

const BODY = 'M100 36 C152 36 178 72 178 114 C178 158 148 184 100 184 C52 184 22 158 22 114 C22 72 48 36 100 36 Z';
const LINE = { stroke: colors.ink, strokeWidth: 6, strokeLinecap: 'round' as const, fill: 'none' };

export const BODY_MOVES: Record<Mood, readonly Move[]> = {
  hungry: [[1, 1400], [0, 1400]],
  // The same rhythm as CHEW.
  eating: [[1, 180], [0, 180]],
  resting: [[1, 2200], [0, 2200]],
  full: [[1, 260], [0, 260], [-1, 260], [0, 260]],
  sad: [[1, 2600], [0, 2600]],
  racing: [[1, 80], [0, 80]],
  helping: [[1, 720], [0, 720]],
};
const BLINK: readonly Move[] = [[0, 2700], [1, 90], [0, 120], [0, 900], [1, 90], [0, 120]];
const GLANCE: readonly Move[] = [[0, 900], [-1, 250], [-1, 800], [1, 350], [1, 800], [0, 250]];
// Everything that moves while Loop eats keeps one steady rhythm. Any hold or change of pace looks like the app is stuck.
/** 0 is an open mouth, 1 a closed one. */
export const CHEW: readonly Move[] = [[1, 180], [0, 180]];
export const FOLLOW_FOOD: readonly Move[] = [[1, 1080], [-1, 2160], [0, 1080]];
export const SIGNAL: readonly Move[] = [[1, 360], [0, 360]];
const DRIFT: readonly Move[] = [[1, 3200]];

const between = (value: Motion | Animated.Value, from: number, to: number) =>
  (value as Motion).interpolate({ inputRange: [0, 1], outputRange: [from, to] });

type Props = {
  mood: Mood;
  onPoke?: () => void;
  size?: number;
  /** How much of the meal is eaten, from 0 to 1. Loop gets rounder. */
  fullness?: number;
  /** Sets Loop's colour and what grows out of the head. */
  network?: NetworkKind;
  /** What Loop wears while giving. */
  outfit?: Cause;
};

/**
 * Loop, the data-eating mascot. Artwork matches assets/source/loop.svg. Skips renders that change nothing, because progress
 * comes in twice a second.
 */
export const Mascot = memo(function Mascot({ mood, onPoke, size = 200, fullness = 0, network = 'mobile', outfit }: Props) {
  const still = useReducedMotion();
  const eating = mood === 'eating' && !still;
  const awake = mood !== 'resting' && mood !== 'full' && !still;
  const look = LOOKS[network];
  const wears = outfit && OUTFITS[outfit];

  const body = useMoves(still ? null : BODY_MOVES[mood]);
  const blink = useMoves(awake ? BLINK : null);
  const glance = useMoves(still ? null : mood === 'hungry' ? GLANCE : eating ? FOLLOW_FOOD : null);
  const chew = useMoves(eating ? CHEW : null);
  const signal = useMoves(eating || ((mood === 'racing' || mood === 'helping') && !still) ? SIGNAL : null);
  // Loop helps for hours, so the signal jumps less, and the outer wave stays clear of the inner one.
  const [outer, inner] = mood === 'helping' ? [0.75, 0.85] : [0.5, 1.15];
  const [poke] = useState(() => new Animated.Value(0));

  function handlePress() {
    onPoke?.();
    if (still) return;
    poke.setValue(0);
    Animated.sequence([
      Animated.timing(poke, { toValue: 1, duration: 90, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.spring(poke, { toValue: 0, friction: 3, tension: 140, useNativeDriver: true }),
    ]).start();
  }

  const belly = 1 + 0.1 * Math.min(1, Math.max(0, fullness));
  const pose =
    mood === 'full'
      ? [
          {
            translateY: body.interpolate({
              inputRange: [-1, 0, 1],
              outputRange: [-size * 0.07, 0, -size * 0.07],
            }),
          },
          { rotate: body.interpolate({ inputRange: [-1, 1], outputRange: ['-7deg', '7deg'] }) },
        ]
      : [{ scaleX: between(body, 1, 1.04) }, { scaleY: between(body, 1, mood === 'resting' ? 0.97 : 0.95) }];

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={describe(mood, outfit)}
      accessibilityHint="Pokes Loop"
      style={{ width: size, height: size }}
    >
      <Layer origin="92%" transform={[{ scaleX: belly }]}>
        <Layer origin="92%" transform={[{ scaleX: between(poke, 1, 1.14) }, { scaleY: between(poke, 1, 0.82) }]}>
          <Layer origin="92%" transform={pose}>
            {wears?.behind && <Clothes shapes={wears.behind(look.body, look.feet)} />}
            {/* Signal bars, or Wi-Fi waves, jump like a strong connection while Loop eats. */}
            <Layer origin="23%" transform={[{ scaleY: between(signal, 1, outer) }]}>
              <Art>
                {network === 'wifi' ? (
                  <Path d="M75 11 Q100 -5 125 11" {...LINE} />
                ) : (
                  <>
                    <Rect x="80" y="26" width="10" height="20" rx="5" fill={colors.ink} />
                    <Rect x="110" y="6" width="10" height="40" rx="5" fill={colors.ink} />
                  </>
                )}
              </Art>
              {network === 'mobile' && wears?.outerBars && <Clothes shapes={wears.outerBars} />}
            </Layer>
            <Layer origin="23%" transform={[{ scaleY: between(signal, eating ? 0.6 : 1, inner) }]}>
              <Art>
                {network === 'wifi' ? (
                  <>
                    <Circle cx="100" cy="32" r="6" fill={colors.ink} />
                    <Path d="M86 22 Q100 11 114 22" {...LINE} />
                  </>
                ) : (
                  <Rect x="95" y="16" width="10" height="30" rx="5" fill={colors.ink} />
                )}
              </Art>
              {network === 'mobile' && wears?.middleBar && <Clothes shapes={wears.middleBar} />}
            </Layer>
            <Layer>
              <Art>
                <G fill={look.feet}>
                  <Ellipse cx="75" cy="184" rx="18" ry="9" />
                  <Ellipse cx="125" cy="184" rx="18" ry="9" />
                </G>
                <Path d={BODY} fill={look.body} />
                <Path d="M48 78 C56 60 72 51 88 49" stroke={look.shine} strokeWidth="8" strokeLinecap="round" fill="none" />
                <Circle cx="50" cy="118" r="8" fill={look.cheeks} opacity="0.8" />
                <Circle cx="150" cy="118" r="8" fill={look.cheeks} opacity="0.8" />
              </Art>
            </Layer>
            {wears && <Clothes shapes={wears.body} />}
            <Layer origin="47%" transform={[{ scaleY: between(blink, 1, 0.08) }]}>
              <Eyes mood={mood} glance={glance} size={size} />
            </Layer>
            {wears?.face && <Clothes shapes={wears.face} />}
            {mood === 'racing' && (
              <Layer>
                <Art>
                  <Goggles />
                </Art>
              </Layer>
            )}
            <Layer origin="61%" transform={[{ scaleY: between(chew, 1, 0.25) }]}>
              <Art>
                <Mouth mood={mood} />
              </Art>
            </Layer>
            {wears?.head && <Clothes shapes={wears.head} />}
          </Layer>
        </Layer>
      </Layer>
      {mood === 'resting' && !still && <Snores size={size} />}
      {mood === 'sad' && !still && <Tear size={size} />}
    </Pressable>
  );
});

/** One moving part of Loop. Parts are stacked and transformed around a height on Loop's centre line. */
function Layer({
  origin = '50%',
  transform = [],
  children,
}: {
  origin?: string;
  transform?: object[];
  children: ReactNode;
}) {
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: ['50%', origin, 0], transform: transform as never }]}>
      {children}
    </Animated.View>
  );
}

const Art = ({ children }: { children: ReactNode }) => (
  <Svg width="100%" height="100%" viewBox="0 0 200 200">
    {children}
  </Svg>
);

const OUTFIT_VIEW = `${OUTFIT_BOX.x} ${OUTFIT_BOX.y} ${OUTFIT_BOX.width} ${OUTFIT_BOX.height}`;

/** One layer of an outfit. Lies over Loop's grid, but is larger, because outfits stick out. */
const Clothes = memo(function Clothes({ shapes }: { shapes: string }) {
  return (
    <View style={styles.clothes} pointerEvents="none">
      <SvgXml
        width="100%"
        height="100%"
        xml={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${OUTFIT_VIEW}">${shapes}</svg>`}
      />
    </View>
  );
});

function Eyes({ mood, glance, size }: { mood: Mood; glance: Motion; size: number }) {
  if (mood === 'full' || mood === 'resting') {
    const y = mood === 'full' ? [98, 80] : [94, 106];
    return (
      <Art>
        <Path d={`M58 ${y[0]} Q72 ${y[1]} 86 ${y[0]}`} {...LINE} />
        <Path d={`M114 ${y[0]} Q128 ${y[1]} 142 ${y[0]}`} {...LINE} />
      </Art>
    );
  }
  // Loop looks up at falling food, around for some when hungry, and at the road when racing.
  const step = size * 0.025;
  const look = [{ translateX: mood === 'racing' ? step : between(glance, 0, step) }, { translateY: mood === 'eating' ? -step : 0 }];
  return (
    <>
      <Layer>
        <Art>
          <Circle cx="72" cy="94" r="17" fill="#FFFFFF" />
          <Circle cx="128" cy="94" r="17" fill="#FFFFFF" />
        </Art>
      </Layer>
      <Layer transform={look}>
        <Art>
          <Circle cx="75" cy="96" r="9" fill={colors.ink} />
          <Circle cx="125" cy="96" r="9" fill={colors.ink} />
          <Circle cx="78" cy="92" r="3" fill="#FFFFFF" />
          <Circle cx="128" cy="92" r="3" fill="#FFFFFF" />
        </Art>
      </Layer>
    </>
  );
}

const Goggles = () => (
  <G>
    <Path d="M24 92 H48 M96 94 H104 M152 92 H176" stroke={colors.ink} strokeWidth="9" />
    <Circle cx="72" cy="94" r="24" fill="#CDEBFF" fillOpacity="0.35" stroke={colors.coral} strokeWidth="7" />
    <Circle cx="128" cy="94" r="24" fill="#CDEBFF" fillOpacity="0.35" stroke={colors.coral} strokeWidth="7" />
  </G>
);

function Mouth({ mood }: { mood: Mood }) {
  if (mood === 'hungry') return <Path d="M84 132 Q100 144 116 132" {...LINE} />;
  if (mood === 'resting') return <Circle cx="100" cy="136" r="7" fill={colors.ink} />;
  if (mood === 'sad') return <Path d="M82 144 Q100 126 118 144" {...LINE} />;
  return (
    <G>
      <Path d="M76 120 Q100 128 124 120 Q122 156 100 156 Q78 156 76 120 Z" fill={colors.ink} />
      <Path d="M85 145 Q100 134 115 145 Q110 156 100 156 Q90 156 85 145 Z" fill={colors.coral} />
    </G>
  );
}

/** Three Zs that float up one after another. */
function Snores({ size }: { size: number }) {
  const drift = useMoves(DRIFT);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" testID="snores">
      {[0, 1, 2].map((i) => {
        const start = i * 0.22;
        const inputRange = [start, start + 0.12, start + 0.4, start + 0.55];
        const opacity = drift.interpolate({ inputRange, outputRange: [0, 1, 1, 0], extrapolate: 'clamp' });
        const rise = drift.interpolate({
          inputRange: [start, start + 0.55],
          outputRange: [0, -size * 0.22],
          extrapolate: 'clamp',
        });
        return (
          <Animated.View key={i} style={[StyleSheet.absoluteFill, { opacity, transform: [{ translateY: rise }] }]}>
            <Art>
              <Path
                d={`M${144 + i * 16} ${50 + i * 2} h${12 + i * 3} l${-12 - i * 3} ${12 + i * 3} h${12 + i * 3}`}
                {...LINE}
                strokeWidth={5}
                strokeLinejoin="round"
              />
            </Art>
          </Animated.View>
        );
      })}
    </View>
  );
}

function Tear({ size }: { size: number }) {
  const drop = useMoves(DRIFT);
  const opacity = drop.interpolate({ inputRange: [0, 0.15, 0.6, 0.75, 1], outputRange: [0, 1, 1, 0, 0] });
  const translateY = drop.interpolate({ inputRange: [0, 0.75, 1], outputRange: [0, size * 0.22, size * 0.22] });
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { opacity, transform: [{ translateY }] }]}
      pointerEvents="none"
      testID="tear"
    >
      <Art>
        <Path d="M58 112 Q48 126 58 130 Q68 126 58 112 Z" fill="#7CC7FF" />
      </Art>
    </Animated.View>
  );
}

/** Loop's grid is 200 wide and high, so half of a length on it is the percentage. */
const styles = StyleSheet.create({
  clothes: {
    position: 'absolute',
    left: `${OUTFIT_BOX.x / 2}%`,
    top: `${OUTFIT_BOX.y / 2}%`,
    width: `${OUTFIT_BOX.width / 2}%`,
    height: `${OUTFIT_BOX.height / 2}%`,
  },
});
