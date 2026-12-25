import * as Haptics from 'expo-haptics';
import { memo } from 'react';
import { Animated, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { NetworkKind } from '../../modules/burn-engine';
import type { Cause, GiveStatus } from '../../modules/burn-engine/give';
import { CAUSE_INFO, type Choices, describeGive, monthUse, networkInUse } from '../domain/causes';
import { type Move, useMoves } from '../hooks/useMoves';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { colors } from '../theme';
import { Button } from './Controls';
import { GiveScene } from './GiveScene';
import { Icon } from './Icon';
import { Mascot } from './Mascot';

type RoomName = Cause | 'burn';

/** `ground` is what an open scene stands on, so it goes on below the card. */
const PAINT: Record<RoomName, { wall: string; floor: string; ground: string }> = {
  relay: { wall: '#DDF1FC', floor: '#A9D3F5', ground: '#5F9BD3' },
  science: { wall: '#DCE8F6', floor: '#B9CBE2', ground: '#C2925A' },
  library: { wall: '#FFDCD5', floor: '#F0B5A9', ground: '#E9A99C' },
  burn: { wall: '#C4F3DC', floor: '#8FE3BD', ground: '#8FE3BD' },
};
const BEAM = '#7A4A3A';

type ClosedProps = {
  name: RoomName;
  title: string;
  about: string;
  expected: string;
  /** Something to know before going in. */
  note?: string;
  /** What a tap does, for screen readers. */
  hint: string;
  network: NetworkKind;
  /** One line, because another room is open. */
  small: boolean;
  /** Loop stands on the right. */
  mirrored?: boolean;
  disabled?: boolean;
  onPress: () => void;
};

/** A room that Loop is not at work in. All of it is one button. */
export function ClosedRoom(props: ClosedProps) {
  const { name, title, about, expected, note, hint, network, small, mirrored = false, disabled = false, onPress } = props;
  const { fontScale } = useWindowDimensions();
  const says = small ? [title, note] : [title, about, expected, note];
  const label = says.flatMap((text) => (text ? [text.replace(/\.$/, '')] : [])).join('. ');
  const loop = (
    // Loop would take the taps that are meant for the room, and screen readers hear about the room instead.
    <View
      style={small ? styles.smallLoop : [styles.loop, name === 'library' && styles.withTail]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Mascot
        mood={small || disabled ? 'resting' : 'hungry'}
        network={network}
        outfit={name === 'burn' ? undefined : name}
        size={small ? 44 : 98}
      />
    </View>
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={disabled ? undefined : hint}
      disabled={disabled}
      onPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        onPress();
      }}
      style={({ pressed }) => [
        styles.room,
        small ? styles.small : styles.closed,
        { backgroundColor: pressed ? PAINT[name].floor : PAINT[name].wall },
      ]}
    >
      {small ? (
        <>
          {loop}
          <View style={styles.smallText}>
            <Text style={styles.smallTitle}>{title}</Text>
            {note && <Text style={styles.smallNote}>{note}</Text>}
          </View>
          {!disabled && <Icon name="next" size={22} />}
        </>
      ) : (
        <>
          {name === 'relay' ? <Water /> : <View style={[styles.floor, { backgroundColor: PAINT[name].floor }]} />}
          <View style={[styles.inside, mirrored && styles.mirrored]}>
            {loop}
            {/* Large text goes below Loop instead of breaking words apart. */}
            <View style={[styles.text, { flexBasis: 130 * fontScale }]}>
              <Text style={styles.title}>{title}</Text>
              <Text style={styles.about}>{about}</Text>
              <Text style={styles.expected}>{expected}</Text>
              {note && <Text style={styles.note}>{note}</Text>}
            </View>
          </View>
        </>
      )}
    </Pressable>
  );
}

/** Two waves, so that it starts over unseen. */
const FLOW: readonly Move[] = [[1, 4000]];
const WAVE = 80;
const WATER_WIDTH = 1200;
const WATER = `M0 12 ${'q20 -8 40 0 t40 0 '.repeat(WATER_WIDTH / WAVE)}V60 H0 Z`;

/** Takes no props, so nothing that happens in the house can disturb the waves. */
const Water = memo(function Water() {
  const still = useReducedMotion();
  const flow = useMoves(still ? null : FLOW, true);
  const translateX = flow.interpolate({ inputRange: [0, 1], outputRange: [0, -WAVE] });
  return (
    <Animated.View style={[styles.water, { transform: [{ translateX }] }]} pointerEvents="none">
      <Svg width={WATER_WIDTH} height="100%" viewBox={`0 0 ${WATER_WIDTH} 40`} preserveAspectRatio="none">
        <Path d={WATER} fill={PAINT.relay.floor} />
      </Svg>
    </Animated.View>
  );
});

type OpenProps = {
  cause: Cause;
  status: GiveStatus;
  choices: Choices;
  busy: boolean;
  onStop: () => void;
  onCarryOn: () => void;
};

/** A stable function, because the scene skips renders that change nothing. */
const poke = () => void Haptics.selectionAsync();

/** The room that Loop is at work in, with what is going on there. */
export function OpenRoom({ cause, status, choices, busy, onStop, onCarryOn }: OpenProps) {
  const network = networkInUse(status);
  const resting = status.phase === 'resting';
  const { title, detail } = describeGive(status, choices);
  const month = monthUse(status, choices);
  const percent = Math.round(month.share * 100);
  return (
    <View style={[styles.room, styles.open, { backgroundColor: PAINT[cause].ground }]}>
      <View style={styles.scene}>
        <View style={styles.stage}>
          <GiveScene cause={cause} phase={status.phase} network={network} onPoke={poke} />
        </View>
      </View>
      <View style={styles.card}>
        <View>
          <Text style={styles.cause} accessibilityRole="header">
            {CAUSE_INFO[cause].title}
          </Text>
          <Text style={styles.doing}>{title}</Text>
          {/* Always mounted: screen readers are more likely to announce what appears inside a live region.
              Not collapsable: Android would otherwise leave out this View, and the live region with it. */}
          <View accessibilityLiveRegion="polite" collapsable={false}>
            {resting && <Text style={styles.detail}>{detail}</Text>}
          </View>
          {!resting && <Text style={styles.detail}>{detail}</Text>}
        </View>
        <View
          style={styles.track}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel="Allowance used this month"
          accessibilityValue={{ min: 0, max: 100, now: percent }}
        >
          <View style={[styles.bar, { width: `${percent}%` }]} />
        </View>
        <Text style={styles.month}>{month.text}</Text>
        {status.reason === 'restarted' && (
          <Button label="Carry on" network={network} onPress={onCarryOn} disabled={busy} />
        )}
        <Button
          label="Stop giving"
          kind={status.reason === 'restarted' ? 'plain' : 'primary'}
          network={network}
          onPress={onStop}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  room: { borderTopWidth: 8, borderTopColor: BEAM },
  closed: { flexGrow: 1, minHeight: 152, overflow: 'hidden' },
  inside: {
    flexGrow: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    alignContent: 'center',
    columnGap: 8,
    // With the box around Loop, this leaves 164 for the text on the smallest phones: one line for the data a day.
    paddingHorizontal: 14,
    paddingTop: 10,
    // Keeps the text off the floor.
    paddingBottom: 28,
  },
  mirrored: { flexDirection: 'row-reverse' },
  // Wider than Loop, because outfits stick out.
  loop: { width: 120, alignItems: 'center' },
  // The bookworm's tail needs all the space on the right.
  withTail: { alignItems: 'flex-start' },
  text: { flexGrow: 1, flexShrink: 1, gap: 4 },
  title: { fontSize: 21, fontWeight: '800', color: colors.ink },
  about: { fontSize: 16, lineHeight: 21, color: colors.ink },
  expected: { fontSize: 16, fontWeight: '700', color: colors.ink },
  note: { fontSize: 15, fontWeight: '600', color: '#8C1D18' },
  floor: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 24 },
  water: { position: 'absolute', left: 0, bottom: 0, width: WATER_WIDTH, height: 32 },
  small: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 6 },
  smallLoop: { width: 58, alignItems: 'center' },
  smallText: { flex: 1 },
  smallTitle: { fontSize: 18, fontWeight: '700', color: colors.ink },
  smallNote: { fontSize: 14, fontWeight: '600', color: '#8C1D18' },
  open: { flexGrow: 1, overflow: 'hidden' },
  // Takes what the card leaves, so on a small screen Loop shrinks before Stop giving is pushed out of sight.
  scene: { flexGrow: 1, minHeight: 64 },
  // Scenes keep everything that matters in their upper two thirds. The rest goes on behind the card.
  stage: { position: 'absolute', top: 0, left: 0, right: 0, height: '150%' },
  card: {
    marginHorizontal: 14,
    marginBottom: 14,
    paddingHorizontal: 18,
    paddingVertical: 16,
    gap: 10,
    borderRadius: 24,
    backgroundColor: colors.cream,
  },
  cause: { fontSize: 15, fontWeight: '700', color: colors.muted },
  doing: { fontSize: 21, fontWeight: '800', color: colors.ink },
  detail: { fontSize: 16, lineHeight: 22, color: colors.muted },
  track: { height: 14, borderRadius: 7, overflow: 'hidden', backgroundColor: colors.track },
  bar: { height: 14, borderRadius: 7, backgroundColor: colors.coral },
  month: { fontSize: 16, fontWeight: '700', color: colors.ink },
});
