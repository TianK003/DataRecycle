import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { colors } from '../theme';

const SIZE = 280;
const STROKE = 16;
const RADIUS = (SIZE - STROKE) / 2;
const LENGTH = 2 * Math.PI * RADIUS;

/** Progress ring around the mascot. `progress` runs from 0 to 1. */
export function Ring({ progress, children }: { progress: number; children: ReactNode }) {
  const done = Math.min(1, Math.max(0, progress));
  return (
    <View style={styles.ring}>
      <View
        style={StyleSheet.absoluteFill}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel="Progress"
        accessibilityValue={{ min: 0, max: 100, now: Math.round(done * 100) }}
      >
        <Svg width={SIZE} height={SIZE}>
          <Circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} stroke={colors.track} strokeWidth={STROKE} fill="none" />
          {done > 0 && (
            <Circle
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={RADIUS}
              stroke={colors.coral}
              strokeWidth={STROKE}
              strokeLinecap="round"
              strokeDasharray={LENGTH}
              strokeDashoffset={LENGTH * (1 - done)}
              transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
              fill="none"
            />
          )}
        </Svg>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
});
