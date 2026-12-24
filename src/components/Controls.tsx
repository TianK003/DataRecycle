import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { NetworkKind } from '../../modules/burn-engine';
import { accents, colors } from '../theme';

type ButtonProps = {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'plain';
  disabled?: boolean;
  /** Sets the colour of a primary button. */
  network?: NetworkKind;
};

export function Button({ label, onPress, kind = 'primary', disabled = false, network = 'mobile' }: ButtonProps) {
  const primary = kind === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        primary && { backgroundColor: accents[network].main, borderBottomWidth: 4, borderBottomColor: accents[network].dark },
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

type ChoiceProps<T> = {
  title: string;
  hint?: string;
  choices: readonly T[];
  value: T;
  format: (choice: T) => string;
  onChange: (choice: T) => void;
};

/** A row of chips where exactly one is selected. */
export function ChoiceRow<T extends number | null>({ title, hint, choices, value, format, onChange }: ChoiceProps<T>) {
  return (
    <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel={title}>
      <Text style={styles.title}>{title}</Text>
      {hint && <Text style={styles.hint}>{hint}</Text>}
      <View style={styles.chips}>
        {choices.map((choice) => {
          const selected = choice === value;
          return (
            <Pressable
              key={String(choice)}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => {
                void Haptics.selectionAsync();
                onChange(choice);
              }}
              style={[styles.chip, selected && styles.chipSelected]}
            >
              <Text style={styles.chipText}>{format(choice)}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 56, borderRadius: 28, paddingHorizontal: 28, alignItems: 'center', justifyContent: 'center' },
  pressed: { transform: [{ scale: 0.97 }] },
  disabled: { opacity: 0.5 },
  buttonText: { fontSize: 18, fontWeight: '700', color: colors.ink },
  group: { gap: 8 },
  title: { fontSize: 17, fontWeight: '700', color: colors.ink },
  hint: { fontSize: 14, color: colors.muted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 48,
    minWidth: 64,
    paddingHorizontal: 16,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: colors.track,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipSelected: { borderColor: colors.mintDark, backgroundColor: colors.mint },
  chipText: { fontSize: 16, fontWeight: '600', color: colors.ink },
});
