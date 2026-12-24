import { useEffect, useState } from 'react';
import { Animated, Easing, type EasingFunction } from 'react-native';

/** A target value and the milliseconds taken to get there. Moving to the same value is a pause. */
export type Move = readonly [value: number, ms: number];

const SMOOTH = Easing.inOut(Easing.quad);

/** An animated value that repeats `moves`, or rests at 0 when there are none. Pass constants, not new arrays. */
export function useMoves(moves: readonly Move[] | null, easing: EasingFunction = SMOOTH) {
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    value.setValue(0);
    if (!moves) return;
    const steps = moves.map(([toValue, duration]) =>
      Animated.timing(value, { toValue, duration, easing, useNativeDriver: true }),
    );
    const loop = Animated.loop(Animated.sequence(steps));
    loop.start();
    return () => loop.stop();
  }, [moves, easing, value]);
  return value;
}
