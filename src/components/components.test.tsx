import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Animated, StyleSheet } from 'react-native';
import type { NetworkKind } from '../../modules/burn-engine';
import type { Cause, GivePhase } from '../../modules/burn-engine/give';
import { Confetti, makeVolley } from './Confetti';
import { Button, ChoiceRow } from './Controls';
import { DataRain, makePieces, SHOWER_MS, SHOWERS } from './DataRain';
import { GiveScene } from './GiveScene';
import { KartRace } from './KartRace';
import { fitStage, shiftStops } from './outfits/scenery';
import { BODY_MOVES, CHEW, FOLLOW_FOOD, Mascot, SIGNAL, type Mood } from './Mascot';
import { makeCurve } from '../hooks/useMoves';
import { Ring } from './Ring';

afterEach(() => jest.restoreAllMocks());

// React Native's own mock is not restored above, so one test would leave animations off for the next.
beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
});

it('presses buttons, but not disabled ones', async () => {
  const onPress = jest.fn();
  await render(<Button label="Go" onPress={onPress} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Go' }));
  expect(onPress).toHaveBeenCalledTimes(1);

  await render(<Button label="Go" onPress={onPress} disabled />);
  await fireEvent.press(screen.getByRole('button', { name: 'Go' }));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it('marks the current choice and reports a new one, including null', async () => {
  const onChange = jest.fn();
  await render(
    <ChoiceRow title="Speed" choices={[null, 5]} value={5} format={(v) => (v === null ? 'No limit' : `${v}`)} onChange={onChange} />,
  );
  expect(screen.getByRole('radio', { name: '5' })).toBeChecked();
  await fireEvent.press(screen.getByRole('radio', { name: 'No limit' }));
  expect(onChange).toHaveBeenCalledWith(null);
});

it('describes the mood for screen readers and can be poked', async () => {
  const onPoke = jest.fn();
  await render(<Mascot mood="full" onPoke={onPoke} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Loop is full and happy' }));
  expect(onPoke).toHaveBeenCalled();
});

it('keeps progress between 0 and 100', async () => {
  await render(<Ring progress={1.4}>{null}</Ring>);
  expect(screen.getByRole('progressbar').props.accessibilityValue.now).toBe(100);
});

it('hides decoration when animations are turned off', async () => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  await render(
    <>
      <Confetti />
      <DataRain />
    </>,
  );
  expect(screen.queryByTestId('confetti')).toBeNull();
  // The rain fades in, and testing-library skips what cannot be seen yet.
  expect(screen.queryByTestId('rain', { includeHiddenElements: true })).toBeNull();
});

it.each(SHOWERS)('spreads a shower of $count over as many places and moments', (shower) => {
  const pieces = makePieces(shower);
  expect(new Set(pieces.map((piece) => piece.x)).size).toBe(shower.count);
  expect(new Set(pieces.map((piece) => piece.delay)).size).toBe(shower.count);
  for (const { x } of pieces) {
    expect(Math.abs(x)).toBeLessThanOrEqual(shower.spread / 2);
    expect(Math.abs(x)).toBeGreaterThanOrEqual((shower.gap ?? 0) / 2);
  }
});

it('keeps one steady rhythm while eating, without holding still', () => {
  for (const moves of [CHEW, BODY_MOVES.eating, SIGNAL, FOLLOW_FOOD]) {
    // Going from a value to the same value is a pause. The last move leads back to the first.
    moves.forEach(([value], i) => expect(value).not.toBe(moves[(i + moves.length - 1) % moves.length][0]));
    const speeds = moves.map(([value, ms], i) => Math.abs(value - (i === 0 ? 0 : moves[i - 1][0])) / ms);
    expect(new Set(speeds).size).toBe(1);
  }
  expect(BODY_MOVES.eating).toEqual(CHEW);
});

it('changes the data rain after a while', async () => {
  jest.useFakeTimers();
  await render(<DataRain />);
  const rain = () => screen.getByTestId('rain', { includeHiddenElements: true });
  const showers = () => rain().children.map((shower) => (shower as ReturnType<typeof rain>).children.length);
  const [first, second] = SHOWERS;
  expect(showers()).toEqual([first.count]);
  // The next shower starts before the last one is gone, so that it never stops raining.
  await act(() => jest.advanceTimersByTime(SHOWER_MS));
  expect(showers()).toEqual([first.count, second.count]);
  await act(() => jest.advanceTimersByTime(SHOWER_MS - 100));
  expect(showers()).toEqual([second.count]);
  jest.useRealTimers();
});

it.each([
  [0, 0],
  [1, 400],
] as const)('fires cannon %i from its corner, up and across the screen', (side, corner) => {
  for (const { x, y } of makeVolley(40, side, 400, 800)) {
    expect([x[0], y[0]]).toEqual([corner, 800]);
    const top = Math.min(...y);
    expect(top).toBeGreaterThan(0);
    expect(top).toBeLessThan(700);
    expect(Math.abs(x[x.length - 1] - corner)).toBeGreaterThan(20);
  }
});

it('joins moves into one curve that ends where the last move does', () => {
  expect(makeCurve([[1, 100], [0, 300]], true)).toEqual({ ms: 400, inputRange: [0, 0.25, 1], outputRange: [0, 1, 0] });
  const { inputRange, outputRange } = makeCurve([[1, 100], [1, 50], [-1, 100]], false);
  expect(inputRange).toEqual([...inputRange].sort((a, b) => a - b));
  expect([inputRange[inputRange.length - 1], outputRange[outputRange.length - 1]]).toEqual([1, -1]);
});

it('repeats short moves within one long loop, because every restart costs a frame', () => {
  const swing = makeCurve([[1, 100], [0, 100]], true, 600);
  expect(swing.ms).toBe(600);
  expect(swing.outputRange).toEqual([0, 1, 0, 1, 0, 1, 0]);
  // Moves that end elsewhere jump back to 0 for the next round, but not after the last one.
  const wheel = makeCurve([[1, 100]], true, 200);
  expect(wheel).toEqual({ ms: 200, inputRange: [0, 0.5, 0.5, 1], outputRange: [0, 1, 0, 1] });
});

it('keeps the kart still when animations are turned off', async () => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  const start = jest.fn();
  const stop = jest.fn();
  jest.spyOn(Animated, 'loop').mockReturnValue({ start, stop, reset: jest.fn() } as never);
  await render(<KartRace network="wifi" />);
  expect(screen.getByRole('button', { name: 'Loop is racing' })).toBeTruthy();
  expect(stop).toHaveBeenCalledTimes(start.mock.calls.length);
});

const MOODS: Mood[] = ['hungry', 'eating', 'resting', 'full', 'sad', 'racing', 'helping'];

it.each(MOODS)('moves while %s', async (mood) => {
  const loop = jest.spyOn(Animated, 'loop');
  await render(<Mascot mood={mood} />);
  expect(loop).toHaveBeenCalled();
});

it.each(MOODS)('keeps still while %s when animations are turned off', async (mood) => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  const start = jest.fn();
  const stop = jest.fn();
  jest.spyOn(Animated, 'loop').mockReturnValue({ start, stop, reset: jest.fn() } as never);
  await render(<Mascot mood={mood} />);
  // Loops may begin before the phone answers, but none may be left running.
  expect(stop).toHaveBeenCalledTimes(start.mock.calls.length);
  expect(screen.queryByTestId('snores')).toBeNull();
  expect(screen.queryByTestId('tear')).toBeNull();
});

const NAMES: Record<Cause, string> = {
  relay: 'Loop the lifeguard',
  science: 'Loop the professor',
  library: 'Loop the bookworm',
};
const DOING: Record<GivePhase, string> = {
  off: 'is ready to help',
  ready: 'is ready to help',
  giving: 'is helping',
  resting: 'is resting',
};
const CAUSES = Object.keys(NAMES) as Cause[];
const PHASES = Object.keys(DOING) as GivePhase[];
const NETWORKS: NetworkKind[] = ['mobile', 'wifi'];
const SCENES = CAUSES.flatMap((cause) =>
  PHASES.flatMap((phase) => NETWORKS.map((network) => [cause, phase, network] as const)),
);

const layOut = (cause: Cause, width: number, height: number) =>
  fireEvent(screen.getByTestId(`scene-${cause}`), 'layout', { nativeEvent: { layout: { width, height } } });

/** Renders a scene and gives it a size, as the phone would. */
async function showScene(cause: Cause, phase: GivePhase, network: NetworkKind = 'mobile', onPoke?: () => void) {
  const view = await render(<GiveScene cause={cause} phase={phase} network={network} onPoke={onPoke} />);
  await layOut(cause, 390, 400);
  return view;
}

/** Loops that were started and not stopped again. */
function countRunning() {
  const start = jest.fn();
  const stop = jest.fn();
  jest.spyOn(Animated, 'loop').mockImplementation(() => ({ start, stop, reset: jest.fn() }) as never);
  return () => start.mock.calls.length - stop.mock.calls.length;
}

it.each(SCENES)('shows the %s scene while %s on %s, and Loop can be poked', async (cause, phase, network) => {
  const onPoke = jest.fn();
  await showScene(cause, phase, network, onPoke);
  await fireEvent.press(screen.getByRole('button', { name: `${NAMES[cause]} ${DOING[phase]}` }));
  expect(onPoke).toHaveBeenCalledTimes(1);
});

it('names the outfit in every mood, and only then', async () => {
  await render(<Mascot mood="sad" outfit="library" />);
  expect(screen.getByRole('button', { name: 'Loop the bookworm feels unwell' })).toBeTruthy();
  await render(<Mascot mood="helping" />);
  expect(screen.getByRole('button', { name: 'Loop is helping' })).toBeTruthy();
});

it.each(SCENES)('keeps the %s scene still while %s on %s when animations are turned off', async (cause, phase, network) => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  const running = countRunning();
  await showScene(cause, phase, network);
  expect(running()).toBe(0);
  expect(screen.queryByTestId('snores')).toBeNull();
});

it.each(CAUSES)('moves most while giving in the %s scene, and only Loop breathes while it rests', async (cause) => {
  const running = countRunning();
  await render(<Mascot mood="resting" outfit={cause} />);
  const sleeping = running();
  const count = async (phase: GivePhase) => {
    const before = running();
    await showScene(cause, phase);
    return running() - before;
  };
  expect(await count('resting')).toBe(sleeping);
  expect(await count('giving')).toBeGreaterThan(await count('ready'));
});

it.each(CAUSES)('does not restart the %s scene when nothing new or a new size comes in', async (cause) => {
  const onPoke = jest.fn();
  const loop = jest.spyOn(Animated, 'loop');
  const { rerender } = await showScene(cause, 'giving', 'mobile', onPoke);
  const started = loop.mock.calls.length;
  await rerender(<GiveScene cause={cause} phase="giving" network="mobile" onPoke={onPoke} />);
  await layOut(cause, 320, 330);
  expect(started).toBeGreaterThan(0);
  expect(loop).toHaveBeenCalledTimes(started);
});

it('draws a scene only once it knows its size', async () => {
  await render(<GiveScene cause="relay" phase="ready" network="mobile" />);
  expect(screen.queryByRole('button')).toBeNull();
  await layOut('relay', 390, 400);
  expect(screen.getByRole('button')).toBeTruthy();
});

it('puts fresh books on the shelf when nobody asks for them any more', async () => {
  // Android keeps the last animated place and opacity of a view, even when the view is no longer animated.
  const books = () => screen.getAllByTestId('book', { includeHiddenElements: true });
  const { rerender } = await showScene('library', 'giving');
  const flying = books();
  await rerender(<GiveScene cause="library" phase="ready" network="mobile" />);
  const lying = books();
  expect(lying).toHaveLength(flying.length);
  for (const book of lying) {
    expect(flying.includes(book)).toBe(false);
    expect(StyleSheet.flatten(book.props.style)).not.toHaveProperty('transform');
    expect(StyleSheet.flatten(book.props.style)).not.toHaveProperty('opacity');
  }
});

it.each([
  [390, 330],
  [390, 480],
  [320, 400],
  [820, 480],
  [820, 1100],
])('fits the stage into the upper two thirds of a room of %i by %i', (width, height) => {
  const { unit, left, right, top, bottom } = fitStage(width, height);
  expect((right - left) * unit).toBeCloseTo(width);
  expect((bottom - top) * unit).toBeCloseTo(height);
  // The stage goes from 0 to 390 and from 0 to 260.
  for (const edge of [left, top]) expect(edge).toBeLessThanOrEqual(1e-9);
  expect(right).toBeGreaterThanOrEqual(390 - 1e-9);
  expect((260 - top) * unit).toBeLessThanOrEqual((height * 2) / 3 + 1e-9);
});

it('lets several things share one motion, each a part of the round ahead', () => {
  expect(shiftStops([[0, 0], [1, 80]], 0)).toEqual({ inputRange: [0, 1], outputRange: [0, 80] });
  expect(shiftStops([[0, 0], [1, 80]], 0.25)).toEqual({ inputRange: [0, 0.75, 0.75, 1], outputRange: [20, 80, 0, 20] });
  // A stop at the very place where the round is cut stays.
  expect(shiftStops([[0, 0], [0.5, 1], [1, 0]], 0.5)).toEqual({ inputRange: [0, 0.5, 0.5, 1], outputRange: [1, 0, 0, 1] });
});
