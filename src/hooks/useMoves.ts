import { useEffect, useMemo, useState } from 'react';
import { Animated, Easing } from 'react-native';

/** A target value and the milliseconds taken to get there. Moving to the same value is a pause. */
export type Move = readonly [value: number, ms: number];

/** An animated number that can be interpolated further. */
export type Motion = Animated.AnimatedInterpolation<number>;

/** Points on a sine curve, as [time, distance], so that swinging back and forth has no corners. */
const GENTLE = Array.from({ length: 12 }, (_, i) => [(i + 1) / 12, (1 - Math.cos((Math.PI * (i + 1)) / 12)) / 2]);
const STEADY = [[1, 1]];
const REST = { ms: 0, inputRange: [0, 1], outputRange: [0, 0] };

/** React Native loses a frame or two whenever a loop starts over, so that should be rare. */
const LOOP_MS = 30_000;

/** Turns moves that start from 0 into one curve, repeated until it lasts at least `atLeastMs`. */
export function makeCurve(moves: readonly Move[], steady: boolean, atLeastMs = 0) {
  const roundMs = moves.reduce((sum, [, duration]) => sum + duration, 0);
  const rounds = Math.max(1, Math.ceil(atLeastMs / roundMs));
  const ms = roundMs * rounds;
  const inputRange = [0];
  const outputRange = [0];
  let start = 0;
  let from = 0;
  for (let round = 0; round < rounds; round++) {
    if (from !== 0) {
      inputRange.push(start / ms);
      outputRange.push(0);
      from = 0;
    }
    for (const [to, duration] of moves) {
      for (const [time, distance] of steady ? STEADY : GENTLE) {
        inputRange.push((start + duration * time) / ms);
        outputRange.push(from + (to - from) * distance);
      }
      start += duration;
      from = to;
    }
  }
  return { ms, inputRange, outputRange };
}

/**
 * A number that repeats `moves`, or rests at 0 when there are none. Pass constants, not new arrays. The whole loop is one
 * native animation: a sequence would go through JavaScript on every round, which stutters and lets loops drift apart.
 */
export function useMoves(moves: readonly Move[] | null, steady = false): Motion {
  const [time] = useState(() => new Animated.Value(0));
  const curve = useMemo(() => (moves ? makeCurve(moves, steady, LOOP_MS) : REST), [moves, steady]);

  useEffect(() => {
    time.setValue(0);
    if (curve.ms === 0) return;
    const loop = Animated.loop(
      Animated.timing(time, { toValue: 1, duration: curve.ms, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [curve, time]);

  return useMemo(() => {
    const { inputRange, outputRange } = curve;
    return time.interpolate({ inputRange, outputRange });
  }, [curve, time]);
}
