import type { ReactNode } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import type { NetworkKind } from '../../modules/burn-engine';
import { useMoves, type Move } from '../hooks/useMoves';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { colors } from '../theme';
import { Mascot } from './Mascot';

const ROAD: readonly Move[] = [[1, 260]];
const WIND: readonly Move[] = [[1, 700]];
const GATE: readonly Move[] = [[1, 1700]];
const WHEEL: readonly Move[] = [[1, 320]];
const FLAME: readonly Move[] = [[1, 90], [0, 90]];
const BUMP: readonly Move[] = [[1, 110], [0, 110]];

/** The road and the wind repeat after this many points, so jumping back is invisible. */
const REPEAT = 120;
const COPIES = Array.from({ length: 9 }, (_, i) => i * REPEAT);
/** Starts and ends well outside even a wide screen. */
const GATE_TRAVEL = 700;
const STREAKS = [
  { y: 26, x: 10, length: 60 },
  { y: 62, x: 70, length: 38 },
  { y: 104, x: 30, length: 74 },
  { y: 150, x: 90, length: 46 },
  { y: 186, x: 0, length: 30 },
];

/** Shown while the speed is measured: Loop races a go-kart. The same height as the ring that it replaces. */
export function KartRace({ network, onPoke }: { network: NetworkKind; onPoke?: () => void }) {
  const still = useReducedMotion();
  const road = useMoves(still ? null : ROAD, Easing.linear);
  const wind = useMoves(still ? null : WIND, Easing.linear);
  const gate = useMoves(still ? null : GATE, Easing.linear);
  const wheel = useMoves(still ? null : WHEEL, Easing.linear);
  const flame = useMoves(still ? null : FLAME);
  const bump = useMoves(still ? null : BUMP);

  const range = (value: Animated.Value, from: number, to: number) =>
    value.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  const spin = wheel.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  return (
    <View style={styles.scene} testID="race">
      {!still && (
        <Strip offset={range(wind, 0, -REPEAT)}>
          {COPIES.map((copy) =>
            STREAKS.map(({ y, x, length }) => (
              <View key={`${copy}-${y}`} style={[styles.streak, { left: copy + x, top: y, width: length }]} />
            )),
          )}
        </Strip>
      )}
      <View style={styles.road} />
      <Strip offset={range(road, 0, -REPEAT)}>
        {COPIES.map((copy) => (
          <View key={copy} style={[styles.dash, { left: copy }]} />
        ))}
      </Strip>
      {!still && (
        <Animated.View style={[styles.gate, { transform: [{ translateX: range(gate, GATE_TRAVEL, -GATE_TRAVEL / 4) }] }]}>
          <Svg width={34} height={204}>
            <Rect width={34} height={204} fill="#FFFFFF" />
            {Array.from({ length: 12 }, (_, i) => (
              <Rect key={i} x={i % 2 === 0 ? 0 : 17} y={i * 17} width={17} height={17} fill={colors.ink} />
            ))}
          </Svg>
        </Animated.View>
      )}

      <Animated.View style={[styles.kart, { transform: [{ translateY: range(bump, 0, -3) }] }]}>
        <View style={styles.driver}>
          <Mascot mood="racing" network={network} size={130} onPoke={onPoke} />
        </View>
        <Animated.View style={[styles.flame, { transform: [{ scaleX: range(flame, 0.6, 1.2) }] }]} pointerEvents="none">
          <Svg width={60} height={40}>
            <Path d="M60 2 Q0 20 60 38 Z" fill={colors.sun} />
            <Path d="M60 10 Q26 20 60 30 Z" fill={colors.coral} />
          </Svg>
        </Animated.View>
        <View style={styles.chassis} pointerEvents="none">
          <Svg width={230} height={90}>
            <Path
              d="M22 34 H60 Q72 62 110 62 H150 Q172 40 196 46 Q222 54 224 86 H22 Z"
              fill={network === 'wifi' ? colors.sun : colors.coral}
            />
            <Path d="M40 74 H205" stroke="#FFFFFF" strokeWidth={7} strokeLinecap="round" />
          </Svg>
        </View>
        {[31, 157].map((left) => (
          <Animated.View key={left} style={[styles.wheel, { left, transform: [{ rotate: spin }] }]} pointerEvents="none">
            <Svg width={50} height={50}>
              <Circle cx={25} cy={25} r={25} fill={colors.ink} />
              <Path d="M25 5 V45 M5 25 H45" stroke="#FFFFFF" strokeWidth={4} />
              <Circle cx={25} cy={25} r={9} fill={colors.sun} />
            </Svg>
          </Animated.View>
        ))}
      </Animated.View>
    </View>
  );
}

function Strip({ offset, children }: { offset: Animated.AnimatedInterpolation<number>; children: ReactNode }) {
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: offset }] }]} pointerEvents="none">
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scene: { alignSelf: 'stretch', height: 280, borderRadius: 24, overflow: 'hidden', alignItems: 'center' },
  streak: { position: 'absolute', height: 5, borderRadius: 3, backgroundColor: colors.ink, opacity: 0.18 },
  road: { position: 'absolute', left: 0, right: 0, top: 204, bottom: 0, backgroundColor: '#4A5575' },
  dash: { position: 'absolute', top: 250, width: 56, height: 8, borderRadius: 2, backgroundColor: colors.cream },
  gate: { position: 'absolute', left: 0, top: 0 },
  kart: { position: 'absolute', top: 44, width: 230, height: 190 },
  driver: { position: 'absolute', left: 55, top: 0 },
  chassis: { position: 'absolute', left: 0, top: 70 },
  flame: { position: 'absolute', left: -34, top: 112, transformOrigin: ['100%', '50%', 0] },
  wheel: { position: 'absolute', top: 137, width: 50, height: 50 },
});
