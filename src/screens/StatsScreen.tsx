import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NetworkKind, Stats } from '../../modules/burn-engine';
import { Button } from '../components/Controls';
import { Mascot } from '../components/Mascot';
import { funFact } from '../domain/messages';
import { formatBytes, formatDuration } from '../domain/units';
import { useBackButton } from '../hooks/useBackButton';
import { colors } from '../theme';

type Props = { stats: Stats; network: NetworkKind; onClose: () => void };

export function StatsScreen({ stats, network, onClose }: Props) {
  useBackButton(onClose);
  const total = stats.mobileBytes + stats.wifiBytes;
  const fact = funFact(total);
  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text style={styles.headline} accessibilityRole="header">
        {"Loop's record"}
      </Text>
      <Mascot mood={total > 0 ? 'full' : 'hungry'} network={network} size={150} />
      <View style={styles.tiles}>
        <Tile value={formatBytes(total)} label="eaten in total" />
        <Tile value={String(stats.runs)} label={stats.runs === 1 ? 'run' : 'runs'} />
        <Tile value={stats.activeSeconds > 0 ? formatDuration(stats.activeSeconds) : '0 min'} label="gloriously wasted" />
        <Tile value={formatBytes(stats.biggestRunBytes)} label="biggest meal" />
      </View>
      <View style={styles.card}>
        <Text style={styles.detail}>Mobile data: {formatBytes(stats.mobileBytes)}</Text>
        <Text style={styles.detail}>Wi-Fi: {formatBytes(stats.wifiBytes)}</Text>
        {fact && <Text style={styles.detail}>{fact}</Text>}
      </View>
      <View style={styles.actions}>
        <Button label="Back" network={network} onPress={onClose} />
      </View>
    </ScrollView>
  );
}

const Tile = ({ value, label }: { value: string; label: string }) => (
  <View style={styles.tile} accessible>
    <Text style={styles.value}>{value}</Text>
    <Text style={styles.detail}>{label}</Text>
  </View>
);

const styles = StyleSheet.create({
  screen: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 20, padding: 24 },
  headline: { fontSize: 30, fontWeight: '800', color: colors.ink },
  tiles: { alignSelf: 'stretch', flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: {
    flexGrow: 1,
    flexBasis: '40%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    padding: 18,
    borderRadius: 24,
    backgroundColor: colors.card,
  },
  value: { fontSize: 24, fontWeight: '800', color: colors.ink, textAlign: 'center' },
  card: { alignSelf: 'stretch', backgroundColor: colors.card, borderRadius: 24, padding: 20, gap: 6 },
  detail: { fontSize: 16, color: colors.muted, textAlign: 'center' },
  actions: { alignSelf: 'stretch' },
});
