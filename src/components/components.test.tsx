import { fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Animated } from 'react-native';
import { Button, ChoiceRow } from './Controls';
import { Mascot, type Mood } from './Mascot';
import { makePieces, Particles } from './Particles';
import { Ring } from './Ring';

afterEach(() => jest.restoreAllMocks());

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
  await render(<Particles kind="confetti" />);
  expect(screen.queryByTestId('confetti')).toBeNull();
});

it.each([8, 28])('spreads %i particles over as many places', (count) => {
  expect(new Set(makePieces(count, 340).map((piece) => piece.x)).size).toBe(count);
});

const MOODS: Mood[] = ['hungry', 'eating', 'resting', 'full', 'sad'];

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
