import type { ReactNode } from 'react';
import { Animated } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import type { NetworkKind } from '../../../modules/burn-engine';
import type { Cause, GivePhase } from '../../../modules/burn-engine/give';
import type { Motion } from '../../hooks/useMoves';
import { colors } from '../../theme';
import { Mascot, type Mood } from '../Mascot';

/** Every scene plays on a stage of 390 by 260. A card may cover what lies below it. */
const STAGE_WIDTH = 390;
const STAGE_HEIGHT = 260;

/** Where the stage lies in the room. The edges of the room are in stage units, for what has to reach them. */
export type Frame = { unit: number; left: number; right: number; top: number; bottom: number };

/** Makes the stage as large as fits into the upper two thirds of the room, and centres it there. */
export function fitStage(width: number, height: number): Frame {
  const unit = Math.min(width, height * ((STAGE_WIDTH * 2) / (STAGE_HEIGHT * 3))) / STAGE_WIDTH;
  const beside = (width / unit - STAGE_WIDTH) / 2;
  const above = ((height / unit) * (2 / 3) - STAGE_HEIGHT) / 2;
  return { unit, left: -beside, right: STAGE_WIDTH + beside, top: -above, bottom: height / unit - above };
}

/** What every scene gets. */
export type SceneProps = {
  frame: Frame;
  phase: GivePhase;
  network: NetworkKind;
  onPoke?: () => void;
  /** Data is moving, so everything does. */
  busy: boolean;
  /** Loop is awake: calm movement only. */
  calm: boolean;
};

const MOODS: Record<GivePhase, Mood> = { off: 'hungry', giving: 'helping', ready: 'hungry', resting: 'resting' };

type Box = { frame: Frame; x: number; y: number; width: number; height: number };

const place = ({ frame, x, y, width, height }: Box) => ({
  position: 'absolute' as const,
  left: (x - frame.left) * frame.unit,
  top: (y - frame.top) * frame.unit,
  width: width * frame.unit,
  height: height * frame.unit,
});

type Moving = { transform?: object[]; opacity?: Motion; transformOrigin?: (string | number)[] };

/** A flat shape. Cheaper than a drawing, so large areas should be made of these. */
export function Block({ color, round = 0, moving, ...box }: Box & { color: string; round?: number; moving?: Moving }) {
  const style = { ...place(box), backgroundColor: color, borderRadius: round * box.frame.unit };
  return <Animated.View style={[style, moving as object]} pointerEvents="none" />;
}

/** A drawing on its own small canvas, whose top left corner is at 0, 0. */
export function Drawing({ moving, testID, children, ...box }: Box & { moving?: Moving; testID?: string; children: ReactNode }) {
  return (
    <Animated.View style={[place(box), moving as object]} pointerEvents="none" testID={testID}>
      {/* The phone rounds the box to whole pixels. Fitted into that, waves would no longer be as long as they move. */}
      <Svg width="100%" height="100%" viewBox={`0 0 ${box.width} ${box.height}`} preserveAspectRatio="none">
        {children}
      </Svg>
    </Animated.View>
  );
}

type LoopProps = SceneProps & { cause: Cause; x: number; y: number; size: number; moving?: Moving };

/** Loop at work, on its place in the scene. */
export function LoopAtWork({ cause, frame, phase, network, onPoke, x, y, size, moving }: LoopProps) {
  return (
    <Animated.View style={[place({ frame, x, y, width: size, height: size }), moving as object]}>
      <Mascot mood={MOODS[phase]} network={network} outfit={cause} size={size * frame.unit} onPoke={onPoke} />
    </Animated.View>
  );
}

export const range = (motion: Motion, from: number, to: number): Motion =>
  motion.interpolate({ inputRange: [0, 1], outputRange: [from, to] });

/** Points on a line, as [time, value], with times from 0 to 1. */
export type Stops = readonly (readonly [time: number, value: number])[];

/** The same line for something that is `ahead` by a part of the round, from 0 to 1. */
export function shiftStops(stops: Stops, ahead: number) {
  if (ahead === 0) return { inputRange: stops.map(([time]) => time), outputRange: stops.map(([, value]) => value) };
  const next = stops.findIndex(([time]) => time >= ahead);
  const [fromTime, fromValue] = stops[next - 1];
  const [toTime, toValue] = stops[next];
  const seam = fromValue + ((toValue - fromValue) * (ahead - fromTime)) / (toTime - fromTime);
  const points = [
    [0, seam],
    ...stops.filter(([time]) => time > ahead).map(([time, value]) => [time - ahead, value]),
    ...stops.filter(([time]) => time < ahead).map(([time, value]) => [time + 1 - ahead, value]),
    [1, seam],
  ];
  return { inputRange: points.map(([time]) => time), outputRange: points.map(([, value]) => value) };
}

/** Several things can share one motion, each a part of the round ahead of the last. */
export const follow = (motion: Motion, stops: Stops, ahead: number): Motion => motion.interpolate(shiftStops(stops, ahead));

/** A book lying on its back cover, 44 by 30. */
export const Book = ({ color }: { color: string }) => (
  <>
    <Path d="M2 2 H38 Q42 2 42 6 V28 H2 Z" fill={color} />
    <Path d="M2 22 H42 V29 H5 Q2 29 2 26 Z" fill="#FFFFFF" />
    <Rect x="1" y="2" width="5" height="26" fill={colors.ink} opacity={0.25} />
    <Path d="M14 11 H31" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" />
  </>
);
