import type { ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NetworkKind } from '../../modules/burn-engine';
import { useScreenChange } from '../hooks/useScreenChange';
import { colors } from '../theme';
import { Button } from './Controls';

type Props = {
  title: string;
  lines?: readonly string[];
  /** The label of the main button, if there is one. */
  confirm?: string;
  onConfirm?: () => void;
  onClose: () => void;
  network?: NetworkKind;
  children?: ReactNode;
};

/** A question at the bottom of the screen. Matches ConfirmSheet, which asks before a Burn run. */
export function Sheet({ title, lines = [], confirm, onConfirm, onClose, network, children }: Props) {
  useScreenChange();
  return (
    <Modal transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <ScrollView style={styles.sheet} contentContainerStyle={styles.content}>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          {lines.map((line) => (
            <Text key={line} style={styles.text}>
              {line}
            </Text>
          ))}
          {children}
          {confirm && onConfirm && <Button label={confirm} network={network} onPress={onConfirm} />}
          <Button label="Not now" kind="plain" onPress={onClose} />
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
