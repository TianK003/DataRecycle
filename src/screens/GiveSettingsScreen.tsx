import { useEffect, useState } from 'react';
import { AppState, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Allowances, ShelfSize } from '../components/Allowances';
import { Button, ChoiceRow } from '../components/Controls';
import { Sheet } from '../components/Sheet';
import { networkInUse } from '../domain/causes';
import { formatBytes } from '../domain/units';
import { useBackButton } from '../hooks/useBackButton';
import type { Give } from '../hooks/useGive';
import { colors } from '../theme';

type Props = { give: Give; onClose: () => void };

export function GiveSettingsScreen({ give, onClose }: Props) {
  const [choices, setChoices] = useState(give.choices);
  const network = networkInUse(give.status);

  // Saved all at once, so that trying out some choices does not stop and start the running cause each time.
  function done() {
    give.changeChoices(choices);
    onClose();
  }
  useBackButton(done);

  // Android may end the app once it is in the background, so that is the last moment to save.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') give.changeChoices(choices);
    });
    return () => subscription.remove();
  }, [give, choices]);

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text style={styles.headline} accessibilityRole="header">
        Settings for giving
      </Text>
      <Allowances value={choices} onChange={setChoices} />
      <ChoiceRow
        title="When to give"
        choices={[0, 1]}
        value={choices.onlyCharging ? 1 : 0}
        format={(onlyCharging) => (onlyCharging ? 'While charging' : 'Any time')}
        onChange={(onlyCharging) => setChoices({ ...choices, onlyCharging: onlyCharging === 1 })}
      />
      <ShelfSize value={choices} onChange={setChoices} />
      <LibraryFiles give={give} />
      <Text style={styles.hint}>
        Loop gives over the network that your phone is using. It rests while you are roaming or use a VPN, on Wi-Fi that
        Android knows to be metered, and when your phone is hot or its battery is below 30%. After a phone restart it asks
        first.
      </Text>
      <Button label="Done" network={network} onPress={done} />
    </ScrollView>
  );
}

function LibraryFiles({ give }: { give: Give }) {
  // Measured once, and not on every report from the engine, because it looks at every file.
  const [bytes, setBytes] = useState(give.libraryBytes);
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);

  async function remove() {
    setAsking(false);
    setFailed(false);
    setDeleting(true);
    try {
      await give.deleteLibrary();
    } catch {
      setFailed(true);
    } finally {
      setBytes(give.libraryBytes());
      setDeleting(false);
    }
  }

  return (
    <View style={styles.group}>
      <View accessibilityLiveRegion="polite" collapsable={false}>
        <Text style={styles.text}>
          {bytes > 0
            ? `Library files use ${formatBytes(bytes)} of your storage.`
            : 'There are no library files on your phone.'}
        </Text>
        {failed && <Text style={styles.warning}>Could not delete the files. Try again.</Text>}
      </View>
      {bytes > 0 && (
        <Button
          label={deleting ? 'Deleting...' : 'Delete library files'}
          kind="plain"
          onPress={() => setAsking(true)}
          disabled={deleting}
        />
      )}
      {asking && (
        <Sheet
          title="Delete the library files?"
          lines={[
            `This frees ${formatBytes(bytes)}. If the library is on, Loop downloads files again over Wi-Fi, which counts ` +
              'towards your allowance.',
          ]}
          confirm="Yes, delete them"
          network={networkInUse(give.status)}
          onConfirm={() => void remove()}
          onClose={() => setAsking(false)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { gap: 28, padding: 24 },
  headline: { fontSize: 30, fontWeight: '800', color: colors.ink },
  group: { gap: 8 },
  text: { fontSize: 16, color: colors.ink },
  hint: { fontSize: 14, color: colors.muted },
  warning: { marginTop: 8, fontSize: 16, fontWeight: '600', color: '#B3261E' },
});
