import { useEffect } from 'react';
import { BackHandler, KeyboardAvoidingView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, ChoiceRow } from '../components/Controls';
import {
  DEADLINE_CHOICES,
  isValidSourceUrl,
  MAX_MBPS_CHOICES,
  type Settings,
  SHARE_CHOICES,
  TARGET_CHOICES,
} from '../domain/settings';
import { colors } from '../theme';

type Props = { settings: Settings; onChange: (settings: Settings) => void; onClose: () => void };

export function SettingsScreen({ settings, onChange, onClose }: Props) {
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [onClose]);

  const set = (change: Partial<Settings>) => onChange({ ...settings, ...change });
  const badLink = settings.sourceUrl !== '' && !isValidSourceUrl(settings.sourceUrl);

  return (
    // Android 15+ draws edge to edge, so the window no longer shrinks to make room for the keyboard.
    <KeyboardAvoidingView behavior="padding" style={styles.avoider}>
      <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
        <Text style={styles.headline} accessibilityRole="header">
          Settings
        </Text>

        <View style={styles.group}>
          <Text style={styles.title}>Source link</Text>
          <Text style={styles.hint}>Paste the link you were given. Keep it private.</Text>
          <TextInput
            accessibilityLabel="Source link"
            value={settings.sourceUrl}
            onChangeText={(text) => set({ sourceUrl: text.trim() })}
            placeholder="https://"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            style={styles.input}
          />
          {badLink && <Text style={styles.warning}>The link must start with https://</Text>}
        </View>

        <ChoiceRow
          title="How much to use"
          choices={TARGET_CHOICES}
          value={settings.targetGb}
          format={(gb) => `${gb} GB`}
          onChange={(targetGb) => set({ targetGb })}
        />
        <ChoiceRow
          title="Top speed"
          choices={MAX_MBPS_CHOICES}
          value={settings.maxMbps}
          format={(mbps) => (mbps === null ? 'No limit' : `${mbps} Mbps`)}
          onChange={(maxMbps) => set({ maxMbps })}
        />
        <ChoiceRow
          title="Share of your connection"
          hint="Leaves the rest for your other apps."
          choices={SHARE_CHOICES}
          value={settings.sharePercent}
          format={(share) => `${share}%`}
          onChange={(sharePercent) => set({ sharePercent })}
        />
        <ChoiceRow
          title="Finish within"
          hint="Warns you if the target will take longer."
          choices={DEADLINE_CHOICES}
          value={settings.deadlineHours}
          format={(hours) => (hours === null ? 'Any time' : `${hours} h`)}
          onChange={(deadlineHours) => set({ deadlineHours })}
        />

        <Text style={styles.hint}>
          DataRecycle only uses mobile data, never roaming. It pauses if your phone gets hot and stops when the battery
          drops below 15%.
        </Text>
        <Button label="Done" onPress={onClose} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  avoider: { flex: 1 },
  screen: { gap: 28, padding: 24 },
  headline: { fontSize: 30, fontWeight: '800', color: colors.ink },
  group: { gap: 8 },
  title: { fontSize: 17, fontWeight: '700', color: colors.ink },
  hint: { fontSize: 14, color: colors.muted },
  warning: { fontSize: 14, fontWeight: '600', color: '#B3261E' },
  input: {
    minHeight: 52,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.track,
    backgroundColor: colors.card,
    paddingHorizontal: 16,
    fontSize: 16,
    color: colors.ink,
  },
});
