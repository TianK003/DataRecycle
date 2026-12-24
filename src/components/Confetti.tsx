import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { colors } from '../theme';

const PALETTE = [colors.sun, colors.coral, colors.mintDark, '#7CC7FF', '#B79CFF', '#FF9ECF'];
const FLIGHT_SECONDS = 3.2;
const STEPS = 14;
/** How strongly the air slows the paper down. */
const DRAG = 1.5;
const VOLLEYS = [
  { perCannon: 24, delay: 0 },
  { perCannon: 14, delay: 650 },
];
const TIMES = Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS);

type Shape = 'paper' | 'dot' | 'streamer';
export type Flight = { x: number[]; y: number[]; flip: number[]; turn: number; color: string; shape: Shape };

/** Works out the flight of one cannon shot. `side` is 0 for the left bottom corner and 1 for the right one. */
export function makeVolley(count: number, side: 0 | 1, width: number, height: number, random = Math.random): Flight[] {
  const between = (from: number, to: number) => from + random() * (to - from);
  return Array.from({ length: count }, (_, i) => {
    const angle = (between(44, 82) * Math.PI) / 180;
    const speed = height * between(1.05, 2.1);
    const gravity = height * 0.75;
    const inwards = side === 0 ? 1 : -1;
    const sway = between(8, 26);
    const phase = between(0, 6);
    const at = TIMES.map((time) => {
      const t = time * FLIGHT_SECONDS;
      const slowed = (1 - Math.exp(-DRAG * t)) / DRAG;
      return {
        x: side * width + inwards * Math.cos(angle) * speed * slowed + Math.sin(t * 5 + phase) * sway * Math.min(1, t),
        y: height - Math.sin(angle) * speed * slowed + (gravity * (t - slowed)) / DRAG,
        flip: Math.cos(t * 7 + phase),
      };
    });
    return {
      x: at.map((point) => point.x),
      y: at.map((point) => point.y),
      flip: at.map((point) => point.flip),
      turn: between(-900, 900),
      color: PALETTE[i % PALETTE.length],
      shape: i % 6 === 0 ? 'streamer' : i % 4 === 1 ? 'dot' : 'paper',
    };
  });
}

function Piece({ flight, progress }: { flight: Flight; progress: Animated.Value }) {
  const follow = (outputRange: number[]) => progress.interpolate({ inputRange: TIMES, outputRange });
  const { color, shape, turn } = flight;
  const style = {
    opacity: progress.interpolate({ inputRange: [0, 0.01, 0.85, 1], outputRange: [0, 1, 1, 0] }),
    transform: [
      { translateX: follow(flight.x) },
      { translateY: follow(flight.y) },
      { rotate: progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${turn}deg`] }) },
      { scaleX: shape === 'streamer' ? 1 : follow(flight.flip) },
    ],
  };
  return (
    <Animated.View style={[styles.piece, style]}>
      {shape === 'streamer' ? (
        <Svg width={16} height={46}>
          <Path d="M8 3 q10 7 0 13 q-10 7 0 13 q10 7 0 13" stroke={color} strokeWidth={5} strokeLinecap="round" fill="none" />
        </Svg>
      ) : (
        <View style={[shape === 'dot' ? styles.dot : styles.paper, { backgroundColor: color }]} />
      )}
    </Animated.View>
  );
}

function Volley({ perCannon, delay }: { perCannon: number; delay: number }) {
  const { width, height } = useWindowDimensions();
  // One value moves the whole volley, which is far cheaper than one for each piece.
  const [progress] = useState(() => new Animated.Value(0));
  const [flights] = useState(() => [
    ...makeVolley(perCannon, 0, width, height),
    ...makeVolley(perCannon, 1, width, height),
  ]);

  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: FLIGHT_SECONDS * 1000,
      delay,
      easing: Easing.linear,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [delay, progress]);

  return flights.map((flight, i) => <Piece key={i} flight={flight} progress={progress} />);
}

/** Decoration only: two cannons in the bottom corners of the screen. Give it a new key to fire again. */
export function Confetti() {
  const reducedMotion = useReducedMotion();
  if (reducedMotion) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" testID="confetti">
      {VOLLEYS.map((volley) => (
        <Volley key={volley.delay} {...volley} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  piece: { position: 'absolute', left: 0, top: 0 },
  paper: { width: 11, height: 16, borderRadius: 3 },
  dot: { width: 12, height: 12, borderRadius: 6 },
});
