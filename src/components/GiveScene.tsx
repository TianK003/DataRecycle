import { StyleSheet, View } from 'react-native';
import type { NetworkKind } from '../../modules/burn-engine';
import type { Cause, GivePhase } from '../../modules/burn-engine/give';
import { Mascot, type Mood } from './Mascot';

const MOODS: Record<GivePhase, Mood> = { off: 'hungry', giving: 'full', ready: 'hungry', resting: 'resting' };

type Props = { cause: Cause; phase: GivePhase; network: NetworkKind; onPoke?: () => void };

/** Loop at work for a cause. Fills its parent. */
export function GiveScene({ cause, phase, network, onPoke }: Props) {
  return (
    <View style={styles.scene} testID={`scene-${cause}`}>
      <Mascot mood={MOODS[phase]} network={network} outfit={cause} onPoke={onPoke} />
    </View>
  );
}

const styles = StyleSheet.create({
  scene: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
});
