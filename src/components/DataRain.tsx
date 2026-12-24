import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { colors } from '../theme';

const PALETTE = [colors.sun, colors.coral, colors.ink, colors.mintDark];
/** Distance from the top of the ring to Loop's mouth. */
const MOUTH = 170;
const SHOWER_MS = 5000;
const FADE_MS = 250;

type Shower = {
  count: number;
  fallMs: number;
  /** Smallest and largest piece. */
  sizes: readonly [number, number];
  /** Width of the area the pieces come from. */
  spread: number;
  /** Width in the middle of that area where none start. */
  gap?: number;
  /** Height they start at. */
  top: number;
};

/** Loop gets these in turn. Counts must not be a multiple of 7 or 11, see makePieces. */
export const SHOWERS: readonly Shower[] = [
  { count: 8, fallMs: 900, sizes: [12, 12], spread: 180, top: 0 }, // Drizzle
  { count: 16, fallMs: 620, sizes: [7, 12], spread: 230, top: -10 }, // Downpour
  { count: 3, fallMs: 1300, sizes: [26, 32], spread: 70, top: -20 }, // Big chunks
  { count: 10, fallMs: 1000, sizes: [9, 15], spread: 360, gap: 230, top: 60 }, // From the sides
];

type Piece = { x: number; delay: number; size: number; round: boolean; color: string; turn: number };

/** Places a piece from -0.5 (far left) to 0.5 (far right), outside the gap. */
const leaveGap = (place: number, spread: number, gap: number) =>
  place * (spread - gap) + (Math.sign(place) * gap) / 2;

export const makePieces = ({ count, fallMs, sizes, spread, gap = 0 }: Shower): Piece[] =>
  Array.from({ length: count }, (_, i) => ({
    // Spreads pieces evenly but out of order, so they do not fall as a neat row. 7 and 11 share no factor with the
    // counts used here, so no two pieces get the same place or the same moment.
    x: leaveGap(((i * 11) % count) / (count - 1) - 0.5, spread, gap),
    delay: ((i * 7) % count) * (fallMs / count),
    size: sizes[0] + ((i * 3) % 4) * ((sizes[1] - sizes[0]) / 3),
    round: i % 3 === 2,
    color: PALETTE[i % PALETTE.length],
    turn: i % 2 === 0 ? 360 : -360,
  }));

function Drop({ piece, shower }: { piece: Piece; shower: Shower }) {
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const fall = Animated.timing(progress, {
      toValue: 1,
      duration: shower.fallMs,
      easing: Easing.in(Easing.quad),
      useNativeDriver: true,
    });
    const animation = Animated.sequence([Animated.delay(piece.delay), Animated.loop(fall)]);
    animation.start();
    return () => animation.stop();
  }, [piece, shower, progress]);

  const inputRange = [0, 1];
  const { size, color, round } = piece;
  const style = {
    width: size,
    height: size,
    borderRadius: round ? size / 2 : size / 4,
    backgroundColor: color,
    opacity: progress.interpolate({ inputRange: [0, 0.01, 0.95, 1], outputRange: [0, 1, 1, 0] }),
    transform: [
      { translateX: progress.interpolate({ inputRange, outputRange: [piece.x, 0] }) },
      { translateY: progress.interpolate({ inputRange, outputRange: [shower.top, MOUTH] }) },
      { rotate: progress.interpolate({ inputRange, outputRange: ['0deg', `${piece.turn}deg`] }) },
      { scale: progress.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0.5] }) },
    ],
  };
  return <Animated.View style={[styles.piece, style]} />;
}

/** Decoration only: bits of data raining into Loop's mouth, in showers that differ. */
export function DataRain() {
  const reducedMotion = useReducedMotion();
  const [turn, setTurn] = useState(0);
  const [fade] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reducedMotion) return;
    const to = (toValue: number) => Animated.timing(fade, { toValue, duration: FADE_MS, useNativeDriver: true });
    const animation = Animated.sequence([to(1), Animated.delay(SHOWER_MS), to(0)]);
    animation.start(({ finished }) => {
      if (finished) setTurn(turn + 1);
    });
    return () => animation.stop();
  }, [turn, fade, reducedMotion]);

  if (reducedMotion) return null;
  const shower = SHOWERS[turn % SHOWERS.length];
  return (
    <Animated.View style={[styles.layer, { opacity: fade }]} pointerEvents="none" testID="rain">
      <View key={turn} style={styles.layer}>
        {makePieces(shower).map((piece, i) => (
          <Drop key={i} piece={piece} shower={shower} />
        ))}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' },
  piece: { position: 'absolute' },
});
