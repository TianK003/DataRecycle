import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NetworkKind } from '../../modules/burn-engine';
import { NETWORK_NAMES } from '../domain/messages';
import { formatBytes } from '../domain/units';
import { useScreenChange } from '../hooks/useScreenChange';
import { colors } from '../theme';
import { Button } from './Controls';

type Props = {
  network: NetworkKind;
  bytes: number;
  /** One more thing to know before agreeing. */
  note: string | null;
  onConfirm: () => void;
  onCancel: () => void;
};

const WARNINGS: Record<NetworkKind, string> = {
  mobile: "It comes off your mobile plan and you can't get it back. Going over your plan may cost money.",
  wifi: 'Make sure this is not a phone hotspot, and that your internet plan has no limit.',
};

/** Asked before every new run, so that nobody uses up their data by accident. */
export function ConfirmSheet({ network, bytes, note, onConfirm, onCancel }: Props) {
  useScreenChange();
  const amount = formatBytes(bytes);
  return (
    <Modal transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <ScrollView style={styles.sheet} contentContainerStyle={styles.content}>
          <Text style={styles.title} accessibilityRole="header">
            Really use {amount} of {NETWORK_NAMES[network]}?
          </Text>
          <Text style={styles.text}>
            Loop downloads {amount} and throws it all away. {WARNINGS[network]}
          </Text>
          {note && <Text style={styles.text}>{note}</Text>}
          <Button label={`Yes, use ${amount}`} network={network} onPress={onConfirm} />
          <Button label="Not now" kind="plain" onPress={onCancel} />
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#1F2A4499' },
  sheet: { flexGrow: 0, borderTopLeftRadius: 32, borderTopRightRadius: 32, backgroundColor: colors.cream },
  content: { padding: 28, paddingBottom: 48, gap: 16 },
  title: { fontSize: 26, fontWeight: '800', color: colors.ink, textAlign: 'center' },
  text: { fontSize: 16, lineHeight: 23, color: colors.muted, textAlign: 'center' },
});
