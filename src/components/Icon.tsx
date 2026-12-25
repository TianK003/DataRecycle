import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors } from '../theme';

const PATHS = {
  back: 'M15 5 L8 12 L15 19',
  next: 'M9 5 L16 12 L9 19',
  stats: 'M5 20 V13 M12 20 V5 M19 20 V10',
  settings:
    'M4 7 H11 M17 7 H20 M4 17 H7 M13 17 H20 M14 4.5 a2.5 2.5 0 1 0 .01 5 a2.5 2.5 0 1 0 -.01 -5 ' +
    'M10 14.5 a2.5 2.5 0 1 0 .01 5 a2.5 2.5 0 1 0 -.01 -5',
};

type IconName = keyof typeof PATHS;

/** Decoration only. What it stands for must be said next to it or in a label. */
export const Icon = ({ name, size = 24 }: { name: IconName; size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path
      d={PATHS[name]}
      stroke={colors.ink}
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  </Svg>
);

export const RoundButton = ({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    onPress={() => {
      void Haptics.selectionAsync();
      onPress();
    }}
    style={({ pressed }) => [styles.round, pressed && styles.pressed]}
  >
    <Icon name={icon} />
  </Pressable>
);

const styles = StyleSheet.create({
  round: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
  },
  pressed: { transform: [{ scale: 0.94 }] },
});
