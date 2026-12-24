import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import type { NetworkKind } from '../../modules/burn-engine';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { accents, colors } from '../theme';

const CHOICES: { network: NetworkKind; label: string }[] = [
  { network: 'mobile', label: 'Mobile data' },
  { network: 'wifi', label: 'Wi-Fi' },
];
const GAP = 5;

type Props = { value: NetworkKind; onChange: (network: NetworkKind) => void; disabled?: boolean };

/** The big switch at the top of the home screen. */
export function NetworkSwitch({ value, onChange, disabled = false }: Props) {
  const reducedMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const [slide] = useState(() => new Animated.Value(value === 'wifi' ? 1 : 0));
  const half = Math.max(0, width / 2 - GAP);

  useEffect(() => {
    const animation = Animated.timing(slide, {
      toValue: value === 'wifi' ? 1 : 0,
      duration: reducedMotion ? 0 : 280,
      easing: Easing.out(Easing.back(1.4)),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [value, reducedMotion, slide]);

  return (
    <View
      style={[styles.track, disabled && styles.disabled]}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      accessibilityRole="radiogroup"
      accessibilityLabel="What to use"
    >
      <Animated.View
        style={[
          styles.thumb,
          {
            width: half,
            backgroundColor: accents[value].main,
            transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [0, half] }) }],
          },
        ]}
      />
      {CHOICES.map(({ network, label }) => (
        <Pressable
          key={network}
          accessibilityRole="radio"
          accessibilityState={{ checked: network === value, disabled }}
          disabled={disabled}
          onPress={() => {
            if (network === value) return;
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            onChange(network);
          }}
          style={styles.choice}
        >
          <Text style={styles.label}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { alignSelf: 'stretch', flexDirection: 'row', padding: GAP, borderRadius: 34, backgroundColor: colors.track },
  disabled: { opacity: 0.6 },
  thumb: { position: 'absolute', left: GAP, top: GAP, bottom: GAP, borderRadius: 29 },
  choice: { flex: 1, minHeight: 58, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 19, fontWeight: '800', color: colors.ink },
});
