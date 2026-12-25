import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Animated } from 'react-native';
import { Confetti, makeVolley } from './Confetti';
import { Button, ChoiceRow } from './Controls';
import { DataRain, makePieces, SHOWER_MS, SHOWERS } from './DataRain';
import { KartRace } from './KartRace';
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

it('names the outfit in every mood, and only then', async () => {
  await render(<Mascot mood="sad" outfit="library" />);
  expect(screen.getByRole('button', { name: 'Loop the bookworm feels unwell' })).toBeTruthy();
  await render(<Mascot mood="helping" />);
  expect(screen.getByRole('button', { name: 'Loop is helping' })).toBeTruthy();
});
