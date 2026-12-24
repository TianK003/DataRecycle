import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Animated, KeyboardAvoidingView, PermissionsAndroid, Platform } from 'react-native';
import App from './App';
import BurnEngine, { type BurnStatus } from './modules/burn-engine';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);

jest.mock('./modules/burn-engine', () => ({
  __esModule: true,
  default: {
    addListener: jest.fn(),
    getStatus: jest.fn(),
    start: jest.fn(),
    resume: jest.fn(),
    stop: jest.fn(),
    discard: jest.fn(),
    measureSpeed: jest.fn(),
    getStats: jest.fn(),
    loadSettings: jest.fn(),
    saveSettings: jest.fn(),
  },
}));

const engine = jest.mocked(BurnEngine);
const IDLE: BurnStatus = {
  phase: 'idle', usedBytes: 0, targetBytes: 0, bytesPerSecond: 0, reason: null, network: 'mobile',
};
const LINK = 'https://source.example/?key=abc';
let emit: (status: BurnStatus) => void;

beforeEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  jest.clearAllMocks();
  // Clearing does not undo what a test made this do.
  engine.start.mockReset();
  engine.getStatus.mockReturnValue(IDLE);
  engine.addListener.mockImplementation((_event, listener) => {
    emit = listener as typeof emit;
    return { remove: jest.fn() };
  });
  engine.loadSettings.mockReturnValue(JSON.stringify({ sourceUrl: LINK, targetGb: 50, sharePercent: 50, deadlineHours: 1 }));
  engine.measureSpeed.mockResolvedValue({ bytesPerSecond: 12_500_000, usedBytes: 100_000_000 });
  engine.getStats.mockReturnValue({ mobileBytes: 0, wifiBytes: 0, runs: 0, activeSeconds: 0, biggestRunBytes: 0 });
});

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const pick = (name: string) => fireEvent.press(screen.getByRole('radio', { name }));

/** Presses the start button and answers the question that follows. */
async function confirm(amount: string) {
  await press(`Use ${amount}`);
  await press(`Yes, use ${amount}`);
}

it('asks for a source before anything else', async () => {
  engine.loadSettings.mockReturnValue(null);
  await render(<App />);
  await press('Add a source');
  await fireEvent.changeText(screen.getByLabelText('Source link'), ` ${LINK} `);
  expect(JSON.parse(engine.saveSettings.mock.lastCall![0]).sourceUrl).toBe(LINK);
});

it('measures, shows the estimate and starts with the planned limit', async () => {
  await render(<App />);
  await press('Check speed');
  expect(engine.measureSpeed).toHaveBeenCalledWith(LINK, 50_000_000_000, 'mobile');
  // 49.9 GB at half of 100 Mbps.
  expect(await screen.findByText('2 h 13 min')).toBeTruthy();
  expect(screen.getByText('That is longer than your 1 h deadline.')).toBeTruthy();

  await confirm('50.0 GB');
  expect(engine.start).toHaveBeenCalledWith({
    sourceUrl: LINK,
    targetBytes: 50_000_000_000,
    maxBytesPerSecond: 6_250_000,
    connections: 4,
    initialBytes: 100_000_000,
    network: 'mobile',
  });
});

it('keeps the speed test while settings are open', async () => {
  await render(<App />);
  await press('Check speed');
  expect(await screen.findByText('2 h 13 min')).toBeTruthy();

  await press('Settings');
  await fireEvent.press(screen.getByRole('radio', { name: '100%' }));
  await press('Done');
  // 49.9 GB at the full 100 Mbps.
  expect(screen.getByText('1 h 7 min')).toBeTruthy();
  expect(engine.measureSpeed).toHaveBeenCalledTimes(1);
});

it('explains a failed speed test', async () => {
  engine.measureSpeed.mockRejectedValue({ code: 'source_rejected' });
  await render(<App />);
  await press('Check speed');
  expect(await screen.findByText(/refused the link/)).toBeTruthy();
});

it('follows a run from progress to done', async () => {
  await render(<App />);
  await act(() =>
    emit({ phase: 'running', usedBytes: 25e9, targetBytes: 50e9, bytesPerSecond: 12_500_000, reason: null, network: 'mobile' }),
  );
  expect(screen.getByText('25.0 GB of 50.0 GB')).toBeTruthy();
  expect(screen.getByText('100 Mbps, about 33 min left')).toBeTruthy();
  await press('Stop');
  expect(engine.stop).toHaveBeenCalled();

  await act(() => emit({ ...RUNNING, phase: 'done', usedBytes: 50e9, bytesPerSecond: 0 }));
  expect(screen.getByText('Completely stuffed!')).toBeTruthy();
  await press('Feed Loop again');
  expect(engine.discard).toHaveBeenCalled();
});

it('does not start any animation again when progress comes in', async () => {
  await render(<App />);
  await act(() => emit(RUNNING));
  const begin = [jest.spyOn(Animated, 'timing'), jest.spyOn(Animated, 'loop'), jest.spyOn(Animated, 'sequence')];
  await act(() => emit({ ...RUNNING, usedBytes: 25.01e9 }));
  await act(() => emit({ ...RUNNING, usedBytes: 31e9, bytesPerSecond: 5_000_000 }));
  expect(screen.getByText('31.0 GB of 50.0 GB')).toBeTruthy();
  for (const spy of begin) expect(spy).not.toHaveBeenCalled();
});

it('says that a run paused by Android carries on by itself', async () => {
  engine.getStatus.mockReturnValue({ ...RUNNING, phase: 'waiting', bytesPerSecond: 0, reason: 'stopped_by_system' });
  await render(<App />);
  expect(screen.getByText('Android paused the run. It carries on by itself.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Carry on' })).toBeNull();
});

it('offers to continue an interrupted run', async () => {
  engine.getStatus.mockReturnValue({
    phase: 'stopped', usedBytes: 5e9, targetBytes: 50e9, bytesPerSecond: 0, reason: 'stopped_by_system', network: 'mobile',
  });
  await render(<App />);
  expect(screen.getByText('Android paused the run. You can carry on from here.')).toBeTruthy();
  await press('Carry on');
  expect(engine.resume).toHaveBeenCalledWith(LINK);
});

const FAILED: BurnStatus = {
  phase: 'failed', usedBytes: 40e9, targetBytes: 50e9, bytesPerSecond: 0, reason: 'source_rejected', network: 'mobile',
};

it.each(['stopped', 'failed'] as const)('carries on a %s run with a link fixed in settings', async (phase) => {
  engine.getStatus.mockReturnValue({ ...FAILED, phase });
  await render(<App />);
  await press('Settings');
  await fireEvent.changeText(screen.getByLabelText('Source link'), 'https://source.example/?key=new');
  await press('Done');
  await press('Carry on');
  expect(engine.resume).toHaveBeenCalledWith('https://source.example/?key=new');
  expect(engine.discard).not.toHaveBeenCalled();
});

it('asks for a source instead of carrying on without a valid link', async () => {
  engine.loadSettings.mockReturnValue(null);
  engine.getStatus.mockReturnValue(FAILED);
  await render(<App />);
  expect(screen.queryByRole('button', { name: 'Carry on' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Start over' })).toBeTruthy();
  await press('Add a source');
  expect(screen.getByLabelText('Source link')).toBeTruthy();
});

const RUNNING: BurnStatus = {
  phase: 'running', usedBytes: 25e9, targetBytes: 50e9, bytesPerSecond: 12_500_000, reason: null, network: 'mobile',
};
const OTHER_LINK = 'https://other.example/?key=def';

async function changeLink(link: string) {
  await press('Settings');
  await fireEvent.changeText(screen.getByLabelText('Source link'), link);
  await press('Done');
}

it('checks again and counts every test towards the target', async () => {
  await render(<App />);
  await press('Check speed');
  engine.measureSpeed.mockResolvedValue({ bytesPerSecond: 2_500_000, usedBytes: 50_000_000 });
  await press('Check again');
  await confirm('50.0 GB');
  expect(engine.start).toHaveBeenCalledWith(
    expect.objectContaining({ maxBytesPerSecond: 1_250_000, initialBytes: 150_000_000 }),
  );
  // The next run starts with a fresh test.
  expect(screen.getByRole('button', { name: 'Check speed' })).toBeTruthy();
});

it('forgets the measured speed, but not the data used, when the link changes', async () => {
  await render(<App />);
  await press('Check speed');
  await changeLink(OTHER_LINK);
  expect(screen.queryByRole('button', { name: 'Use 50.0 GB' })).toBeNull();

  await press('Check speed');
  expect(engine.measureSpeed).toHaveBeenLastCalledWith(OTHER_LINK, 50_000_000_000, 'mobile');
  await confirm('50.0 GB');
  expect(engine.start).toHaveBeenCalledWith(
    expect.objectContaining({ sourceUrl: OTHER_LINK, initialBytes: 200_000_000 }),
  );
});

it('forgets the data used by tests when a run is discarded', async () => {
  await render(<App />);
  await press('Check speed');
  await act(() => emit({ ...RUNNING, phase: 'done', usedBytes: 50e9, bytesPerSecond: 0 }));
  await press('Feed Loop again');
  await act(() => emit(IDLE));
  await press('Check speed');
  await confirm('50.0 GB');
  expect(engine.start).toHaveBeenCalledWith(expect.objectContaining({ initialBytes: 100_000_000 }));
});

it('copes when the tests alone reach the target', async () => {
  engine.loadSettings.mockReturnValue(JSON.stringify({ sourceUrl: LINK, targetGb: 1 }));
  engine.measureSpeed.mockResolvedValue({ bytesPerSecond: 12_500_000, usedBytes: 600_000_000 });
  await render(<App />);
  await press('Check speed');
  await press('Check again');
  expect(screen.getByText('under a minute')).toBeTruthy();
  await confirm('1.0 GB');
  expect(engine.start).toHaveBeenCalledWith(expect.objectContaining({ initialBytes: 1_200_000_000 }));
});

it('cannot start while the speed is being checked again', async () => {
  await render(<App />);
  await press('Check speed');
  engine.measureSpeed.mockReturnValue(new Promise(() => {}));
  await press('Check again');
  expect(screen.getByRole('button', { name: 'Use 50.0 GB' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Checking speed...' })).toBeDisabled();
});

it('clears the error when settings are opened', async () => {
  engine.measureSpeed.mockRejectedValue({ code: 'source_rejected' });
  await render(<App />);
  await press('Check speed');
  await changeLink(OTHER_LINK);
  expect(screen.queryByText(/refused the link/)).toBeNull();
});

it.each([
  ['no_mobile_data', 'No mobile data. Turn it on, then check again. Roaming is never used.'],
  ['no_wifi', 'No Wi-Fi. Connect, then check again. Metered Wi-Fi, such as most phone hotspots, is never used.'],
  ['too_hot', 'Your phone is too hot to check the speed. Let it cool, then check again.'],
  ['battery_low', 'Battery is below 15%. Plug in, then check again.'],
  ['source_unreachable', 'Could not reach the source. Try again in a while.'],
])('words a %s speed test failure as a test, not a run', async (code, message) => {
  engine.measureSpeed.mockRejectedValue({ code });
  await render(<App />);
  await press('Check speed');
  expect(screen.getByText(message)).toBeTruthy();
});

/** Makes the app see Android 13, which asks before showing notifications. */
function onAndroid13(answer: Promise<never> | Promise<'granted'>) {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.spyOn(Platform, 'Version', 'get').mockReturnValue(33);
  return jest.spyOn(PermissionsAndroid, 'request').mockReturnValue(answer);
}

it.each(['start', 'resume'] as const)('can %s only once while asking about notifications', async (action) => {
  let grant!: (value: 'granted') => void;
  onAndroid13(new Promise<'granted'>((resolve) => (grant = resolve)));
  if (action === 'resume') engine.getStatus.mockReturnValue(FAILED);
  await render(<App />);
  if (action === 'start') await press('Check speed');
  const name = action === 'start' ? 'Use 50.0 GB' : 'Carry on';
  if (action === 'start') await confirm('50.0 GB');
  else await press(name);
  expect(screen.getByRole('button', { name })).toBeDisabled();
  await press(name);
  await act(async () => grant('granted'));
  expect(engine[action]).toHaveBeenCalledTimes(1);
  // Ready for the next run.
  if (action === 'resume') expect(screen.getByRole('button', { name })).toBeEnabled();
});

it('starts even if asking about notifications fails', async () => {
  onAndroid13(Promise.reject(new Error('No activity')));
  await render(<App />);
  await press('Check speed');
  await confirm('50.0 GB');
  expect(engine.start).toHaveBeenCalled();
});

it('shows a new run without waiting for its first report', async () => {
  engine.start.mockImplementation(() => engine.getStatus.mockReturnValue({ ...RUNNING, usedBytes: 100e6 }));
  await render(<App />);
  await press('Check speed');
  await confirm('50.0 GB');
  expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();
});

it.each(['running', 'idle'] as const)('answers a poke while %s, for a few seconds', async (phase) => {
  jest.useFakeTimers();
  engine.getStatus.mockReturnValue(phase === 'idle' ? IDLE : RUNNING);
  await render(<App />);
  const loop = phase === 'idle' ? 'Loop looks hungry' : 'Loop is munching data';
  await press(loop);
  await act(() => jest.advanceTimersByTime(2000));
  expect(screen.getByText('Boop!')).toBeTruthy();
  // Another poke starts the wait again.
  await press(loop);
  await act(() => jest.advanceTimersByTime(2000));
  expect(screen.getByText('That tickles!')).toBeTruthy();
  await act(() => jest.advanceTimersByTime(1000));
  expect(screen.queryByText('That tickles!')).toBeNull();
});

it('drops the answer to a poke when the phase changes', async () => {
  await render(<App />);
  await act(() => emit(RUNNING));
  await press('Loop is munching data');
  await act(() => emit({ ...RUNNING, phase: 'done', usedBytes: 50e9 }));
  expect(screen.queryByText('Boop!')).toBeNull();
  await act(() => emit(RUNNING));
  expect(screen.queryByText('Boop!')).toBeNull();
});

it('tells screen readers about changes, but not about the counting', async () => {
  await render(<App />);
  const live = (text: string | RegExp) => {
    for (let node = screen.getByText(text) as ReturnType<typeof screen.getByText> | null; node; node = node.parent) {
      if (!node.props.accessibilityLiveRegion) continue;
      // On Android, React Native leaves out a View that only does layout, and its live region with it.
      if (node.type !== 'Text') expect(node.props.collapsable).toBe(false);
      return node.props.accessibilityLiveRegion;
    }
    return undefined;
  };
  expect(live('Loop is hungry')).toBe('polite');
  await press('Check speed');
  expect(live('2 h 13 min')).toBe('polite');

  engine.measureSpeed.mockRejectedValue({ code: 'source_rejected' });
  await press('Check again');
  expect(live(/refused the link/)).toBe('polite');

  await act(() => emit(RUNNING));
  expect(live('25.0 GB of 50.0 GB')).toBeUndefined();
});

it('puts the source link first and keeps it clear of the keyboard', async () => {
  const avoiding = jest.spyOn(KeyboardAvoidingView.prototype, 'render');
  await render(<App />);
  await press('Settings');
  const page = JSON.stringify(screen.toJSON());
  expect(page.indexOf('Source link')).toBeLessThan(page.indexOf('How much to use'));
  expect(avoiding.mock.contexts[0]).toMatchObject({ props: { behavior: 'padding' } });
});

it('asks before using any data, and takes no for an answer', async () => {
  await render(<App />);
  await press('Check speed');
  await press('Use 50.0 GB');
  expect(screen.getByText('Really use 50.0 GB of mobile data?')).toBeTruthy();
  expect(screen.getByText(/may cost money/)).toBeTruthy();
  await press('Not now');
  expect(screen.queryByText(/Really use/)).toBeNull();
  expect(engine.start).not.toHaveBeenCalled();
});

it('tests and uses Wi-Fi when the switch says so, apart from mobile data', async () => {
  await render(<App />);
  await press('Check speed');
  await pick('Wi-Fi');
  expect(JSON.parse(engine.saveSettings.mock.lastCall![0]).network).toBe('wifi');
  // The mobile speed says nothing about Wi-Fi.
  expect(screen.queryByRole('button', { name: 'Use 50.0 GB' })).toBeNull();

  engine.measureSpeed.mockResolvedValue({ bytesPerSecond: 25_000_000, usedBytes: 200_000_000 });
  await press('Check speed');
  expect(engine.measureSpeed).toHaveBeenLastCalledWith(LINK, 50_000_000_000, 'wifi');
  await press('Use 50.0 GB');
  expect(screen.getByText('Really use 50.0 GB of Wi-Fi?')).toBeTruthy();
  await press('Yes, use 50.0 GB');
  expect(engine.start).toHaveBeenCalledWith(expect.objectContaining({ network: 'wifi', initialBytes: 200_000_000 }));

  // The mobile test still counts towards a mobile run.
  await pick('Mobile data');
  await press('Check speed');
  expect(screen.getByText(/Testing used 300 MB/)).toBeTruthy();
});

it('shows the network of the run and locks the switch until it is over', async () => {
  engine.getStatus.mockReturnValue({ ...RUNNING, network: 'wifi' });
  await render(<App />);
  expect(screen.getByRole('radio', { name: 'Wi-Fi' })).toBeChecked();
  expect(screen.getByRole('radio', { name: 'Mobile data' })).toBeDisabled();
  await act(() => emit(IDLE));
  expect(screen.getByRole('radio', { name: 'Mobile data' })).toBeChecked();
  expect(screen.getByRole('radio', { name: 'Wi-Fi' })).toBeEnabled();
});

it('shows the statistics and keeps them up to date', async () => {
  const stats = { mobileBytes: 31.2e9, wifiBytes: 11.5e9, runs: 17, activeSeconds: 12_300, biggestRunBytes: 10e9 };
  engine.getStats.mockReturnValue(stats);
  await render(<App />);
  await press('Statistics');
  for (const text of ['42.7 GB', '17', '3 h 25 min', '10.0 GB', 'Mobile data: 31.2 GB', 'Wi-Fi: 11.5 GB']) {
    expect(screen.getByText(text)).toBeTruthy();
  }
  engine.getStats.mockReturnValue({ ...stats, runs: 18 });
  await act(() => emit(RUNNING));
  expect(screen.getByText('18')).toBeTruthy();
  await press('Back');
  expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();
});

it('races while the speed is measured', async () => {
  engine.measureSpeed.mockReturnValue(new Promise(() => {}));
  await render(<App />);
  await press('Check speed');
  expect(screen.getByTestId('race')).toBeTruthy();
});

it('can skip the speed test, but not the question', async () => {
  engine.loadSettings.mockReturnValue(JSON.stringify({ sourceUrl: LINK, targetGb: 20, maxMbps: 10 }));
  await render(<App />);
  await press('Skip the test');
  expect(engine.start).not.toHaveBeenCalled();
  expect(screen.getByText('Really use 20.0 GB of mobile data?')).toBeTruthy();
  expect(screen.queryByText(/of your connection free/)).toBeNull();
  await press('Yes, use 20.0 GB');
  expect(engine.measureSpeed).not.toHaveBeenCalled();
  expect(engine.start).toHaveBeenCalledWith({
    sourceUrl: LINK,
    targetBytes: 20_000_000_000,
    maxBytesPerSecond: 1_250_000,
    connections: 4,
    initialBytes: 0,
    network: 'mobile',
  });
});

it('says that a share cannot be left free without a speed test', async () => {
  await render(<App />);
  await press('Skip the test');
  expect(screen.getByText(/cannot leave 50% of your connection free/)).toBeTruthy();
  await press('Not now');

  // With a test it can, so there is nothing to warn about or to skip.
  await press('Check speed');
  expect(screen.queryByRole('button', { name: 'Skip the test' })).toBeNull();
  await press('Use 50.0 GB');
  expect(screen.queryByText(/of your connection free/)).toBeNull();
});

it('keeps the place of every button when a run stops', async () => {
  await render(<App />);
  await act(() => emit(RUNNING));
  const labels = ['Start over', 'Settings', 'Statistics'];
  for (const name of labels) {
    expect(screen.queryByRole('button', { name })).toBeNull();
    expect(screen.getByRole('button', { name, includeHiddenElements: true })).toBeTruthy();
  }
  const lines = () => screen.getAllByText(/./s, { includeHiddenElements: true }).length;
  const before = lines();
  await act(() => emit({ ...RUNNING, phase: 'stopped', bytesPerSecond: 0, reason: 'stopped_by_user' }));
  for (const name of labels) expect(screen.getByRole('button', { name })).toBeEnabled();
  expect(lines()).toBe(before);
});

it('does not carry on when Stop is tapped twice', async () => {
  jest.useFakeTimers();
  engine.stop.mockImplementation(() => emit({ ...RUNNING, phase: 'stopped', bytesPerSecond: 0, reason: 'stopped_by_user' }));
  await render(<App />);
  await act(() => emit(RUNNING));
  await press('Stop');
  await press('Carry on');
  expect(engine.resume).not.toHaveBeenCalled();
  await act(() => jest.advanceTimersByTime(1000));
  await press('Carry on');
  expect(engine.resume).toHaveBeenCalledTimes(1);
  engine.stop.mockReset();
});
