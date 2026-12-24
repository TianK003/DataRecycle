import { memo, useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { colors } from '../theme';

const PALETTE = [colors.sun, colors.coral, colors.ink, colors.mintDark];
/** Distance from the top of the ring to Loop's mouth. */
const MOUTH = 170;
/** Three bites. The same for every shower, so the pace never changes. */
const FALL_MS = 1080;
export const SHOWER_MS = 5000;
const FADE_IN_MS = 200;
/** How long the last shower lasts into the next one. */
const OVERLAP_MS = 800;

type Shower = {
  count: number;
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
  { count: 6, sizes: [12, 12], spread: 180, top: 0 }, // Drizzle
  { count: 12, sizes: [7, 12], spread: 230, top: -10 }, // Downpour
  { count: 3, sizes: [26, 32], spread: 70, top: -20 }, // Big chunks
  { count: 6, sizes: [9, 15], spread: 360, gap: 230, top: 60 }, // From the sides
];

type Piece = { x: number; delay: number; size: number; round: boolean; color: string; turn: number };

/** Places a piece from -0.5 (far left) to 0.5 (far right), outside the gap. */
const leaveGap = (place: number, spread: number, gap: number) =>
  place * (spread - gap) + (Math.sign(place) * gap) / 2;

export const makePieces = ({ count, sizes, spread, gap = 0 }: Shower): Piece[] =>
  Array.from({ length: count }, (_, i) => ({
    // Spreads pieces evenly but out of order, so they do not fall as a neat row. 7 and 11 share no factor with the
    // counts used here, so no two pieces get the same place or the same moment.
    x: leaveGap(((i * 11) % count) / (count - 1) - 0.5, spread, gap),
    delay: ((i * 7) % count) * (FALL_MS / count),
    size: sizes[0] + ((i * 3) % 4) * ((sizes[1] - sizes[0]) / 3),
    round: i % 3 === 2,
    color: PALETTE[i % PALETTE.length],
    turn: i % 2 === 0 ? 360 : -360,
  }));

function Drop({ piece, top }: { piece: Piece; top: number }) {
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const fall = Animated.timing(progress, {
      toValue: 1,
      duration: FALL_MS,
      // A gentle start would make every piece hang in the air first.
      easing: Easing.linear,
      useNativeDriver: true,
    });
    const animation = Animated.sequence([Animated.delay(piece.delay), Animated.loop(fall)]);
    animation.start();
    return () => animation.stop();
  }, [piece.delay, progress]);

  const inputRange = [0, 1];
  const { size, color, round } = piece;
  const style = {
    width: size,
    height: size,
    borderRadius: round ? size / 2 : size / 4,
    backgroundColor: color,
    opacity: progress.interpolate({ inputRange: [0, 0.12, 0.95, 1], outputRange: [0, 1, 1, 0] }),
    transform: [
      { translateX: progress.interpolate({ inputRange, outputRange: [piece.x, 0] }) },
      { translateY: progress.interpolate({ inputRange, outputRange: [top, MOUTH] }) },
      { rotate: progress.interpolate({ inputRange, outputRange: ['0deg', `${piece.turn}deg`] }) },
      { scale: progress.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0.5] }) },
    ],
  };
  return <Animated.View style={[styles.piece, style]} />;
}

/** Made once. New pieces on every render would start falling all over again. */
const PIECES = SHOWERS.map(makePieces);

/** One shower, which fades in, and fades out while the next one starts. */
function ShowerLayer({ index, leaving }: { index: number; leaving: boolean }) {
  const [fade] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const animation = Animated.timing(fade, {
      toValue: leaving ? 0 : 1,
      duration: leaving ? OVERLAP_MS : FADE_IN_MS,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [leaving, fade]);

  return (
    <Animated.View style={[styles.layer, { opacity: fade }]}>
      {PIECES[index].map((piece, i) => (
        <Drop key={i} piece={piece} top={SHOWERS[index].top} />
      ))}
    </Animated.View>
  );
}

/** Decoration only: bits of data raining into Loop's mouth, in showers that differ. It never stops raining. */
export const DataRain = memo(function DataRain() {
  const reducedMotion = useReducedMotion();
  /** The number of the current shower, after that of the one that is leaving, if any. */
  const [turns, setTurns] = useState([0]);

  useEffect(() => {
    if (reducedMotion) return;
    const last = turns[turns.length - 1];
    const settled = turns.length === 1;
    const timer = setTimeout(() => setTurns(settled ? [last, last + 1] : [last]), settled ? SHOWER_MS : OVERLAP_MS);
    return () => clearTimeout(timer);
  }, [turns, reducedMotion]);

  if (reducedMotion) return null;
  return (
    <View style={styles.layer} pointerEvents="none" testID="rain">
      {turns.map((turn, i) => (
        <ShowerLayer key={turn} index={turn % SHOWERS.length} leaving={i < turns.length - 1} />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  layer: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' },
  piece: { position: 'absolute' },
});
