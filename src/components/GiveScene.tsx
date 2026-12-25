import { memo, useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import type { NetworkKind } from '../../modules/burn-engine';
import type { Cause, GivePhase } from '../../modules/burn-engine/give';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { BookwormScene } from './outfits/BookwormScene';
import { LifeguardScene } from './outfits/LifeguardScene';
import { ProfessorScene } from './outfits/ProfessorScene';
import { fitStage } from './outfits/scenery';

const SCENES = {
  relay: { Scene: LifeguardScene, backdrop: '#D6EEFB' },
  science: { Scene: ProfessorScene, backdrop: '#F3DDB9' },
  library: { Scene: BookwormScene, backdrop: '#FFD8D0' },
};

type Props = { cause: Cause; phase: GivePhase; network: NetworkKind; onPoke?: () => void };

/**
 * Loop at work for a cause. Fills its parent, with everything that matters in the upper two thirds. Skips renders that
 * change nothing, because the status comes in twice a second.
 */
export const GiveScene = memo(function GiveScene({ cause, phase, network, onPoke }: Props) {
  const still = useReducedMotion();
  // The usual size of a room, until the real one is known.
  const [room, setRoom] = useState({ width: 390, height: 400 });
  const frame = useMemo(() => fitStage(room.width, room.height), [room]);
  const { Scene, backdrop } = SCENES[cause];

  function measure({ nativeEvent: { layout } }: LayoutChangeEvent) {
    if (layout.width === 0 || layout.height === 0) return;
    setRoom((last) =>
      last.width === layout.width && last.height === layout.height ? last : { width: layout.width, height: layout.height },
    );
  }

  return (
    <View style={[styles.room, { backgroundColor: backdrop }]} onLayout={measure} testID={`scene-${cause}`}>
      <Scene
        frame={frame}
        phase={phase}
        network={network}
        onPoke={onPoke}
        busy={phase === 'giving' && !still}
        calm={phase !== 'resting' && !still}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  room: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
});
