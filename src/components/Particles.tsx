import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { colors } from '../theme';

const PALETTE = [colors.sun, colors.coral, colors.ink, colors.mintDark];

type Piece = { x: number; delay: number; color: string; turn: number };

export const makePieces = (count: number, spread: number): Piece[] =>
  Array.from({ length: count }, (_, i) => ({
    // Spreads pieces evenly but out of order, so they do not fall as a neat row. 11 shares no factor with the counts
    // used here, so no two pieces get the same place.
    x: (((i * 11) % count) / (count - 1) - 0.5) * spread,
    delay: ((i * 5) % count) * (900 / count),
    color: PALETTE[i % PALETTE.length],
    turn: i % 2 === 0 ? 360 : -360,
  }));

function Particle({ piece, distance, loop, narrow }: { piece: Piece; distance: number; loop: boolean; narrow: boolean }) {
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const fall = Animated.timing(progress, {
      toValue: 1,
      duration: loop ? 900 : 1800,
      easing: Easing.in(Easing.quad),
      useNativeDriver: true,
    });
    const animation = Animated.sequence([Animated.delay(piece.delay), loop ? Animated.loop(fall) : fall]);
    animation.start();
    return () => animation.stop();
  }, [loop, piece.delay, progress]);

  const inputRange = [0, 1];
  const style = {
    opacity: progress.interpolate({ inputRange: [0, 0.01, 0.95, 1], outputRange: [0, 1, 1, 0] }),
    transform: [
      { translateX: progress.interpolate({ inputRange, outputRange: [piece.x, narrow ? 0 : piece.x] }) },
      { translateY: progress.interpolate({ inputRange, outputRange: [0, distance] }) },
      { rotate: progress.interpolate({ inputRange, outputRange: ['0deg', `${piece.turn}deg`] }) },
    ],
  };

  return <Animated.View style={[styles.piece, { backgroundColor: piece.color }, style]} />;
}

/** Decoration only: bits of data dropping into Loop's mouth, or confetti when a run is done. */
export function Particles({ kind }: { kind: 'crumbs' | 'confetti' }) {
  const reducedMotion = useReducedMotion();
  if (reducedMotion) return null;
  const crumbs = kind === 'crumbs';
  const pieces = crumbs ? makePieces(8, 180) : makePieces(28, 340);
  return (
    <View style={styles.layer} pointerEvents="none" testID={kind}>
      {pieces.map((piece, i) => (
        <Particle key={i} piece={piece} distance={crumbs ? 170 : 460} loop={crumbs} narrow={crumbs} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' },
  piece: { position: 'absolute', width: 12, height: 12, borderRadius: 3 },
});
