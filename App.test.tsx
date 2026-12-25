import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import {
  Animated,
  AppState,
  type AppStateStatus,
  BackHandler,
  KeyboardAvoidingView,
  Linking,
  PermissionsAndroid,
  Platform,
  processColor,
  StyleSheet,
} from 'react-native';
import App from './App';
import BurnEngine, { type BurnStatus } from './modules/burn-engine';
import GiveEngine, {
  type Cause,
  type GiveOptions,
  type GiveStatus,
  type RestReason,
} from './modules/burn-engine/give';
import { accents } from './src/theme';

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

jest.mock('./modules/burn-engine/give', () => ({
  __esModule: true,
  default: {
    addListener: jest.fn(),
    getStatus: jest.fn(),
    getOptions: jest.fn(),
    getStats: jest.fn(),
    saveOptions: jest.fn(),
    start: jest.fn(),
    stop: jest.fn(),
    resume: jest.fn(),
    agree: jest.fn(),
    getAgreements: jest.fn(),
    relayCountry: jest.fn(),
    libraryBytes: jest.fn(),
    deleteLibrary: jest.fn(),
    isBatteryExempt: jest.fn(),
    askBatteryExemption: jest.fn(),
  },
}));

const engine = jest.mocked(BurnEngine);
const giver = jest.mocked(GiveEngine);
const IDLE: BurnStatus = {
  phase: 'idle', usedBytes: 0, targetBytes: 0, bytesPerSecond: 0, reason: null, network: 'mobile',
};
const LINK = 'https://source.example/?key=abc';
let emit: (status: BurnStatus) => void;

const GIVE_OFF: GiveStatus = {
  phase: 'off', cause: null, reason: null, network: 'wifi', bytesPerSecond: 0, mobileUsed: 0, wifiUsed: 0, helpingNow: 0,
  nextTestAt: null,
};
const GIVING: GiveStatus = { ...GIVE_OFF, phase: 'giving', cause: 'relay', helpingNow: 2, wifiUsed: 3.2e9 };
const OPTIONS: GiveOptions = {
  cause: 'relay', mobileBytes: 5e9, wifiBytes: 50e9, renewalDay: 1, onlyCharging: false, shelfBytes: 2e9,
};
let emitGive: (status: GiveStatus) => void;
/** What Give's engine has on disk. */
let saved: GiveOptions | null;
/** Time that has passed for the app's clock, on top of the real time. */
let skipped = 0;
const realTime = Date.now;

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

  giver.addListener.mockImplementation((_event, listener) => {
    emitGive = listener as typeof emitGive;
    return { remove: jest.fn() };
  });
  agreed();
  giver.getStatus.mockReturnValue(GIVE_OFF);
  saved = null;
  giver.getOptions.mockImplementation(() => saved);
  giver.saveOptions.mockImplementation((options) => void (saved = options));
  giver.getStats.mockReturnValue({
    mobileBytes: 0, wifiBytes: 0, peopleHelped: 0, testsDone: 0, libraryDownloaded: 0, libraryUploaded: 0,
  });
  giver.start.mockImplementation((options) => {
    saved = options;
    giver.getStatus.mockReturnValue({ ...GIVE_OFF, phase: 'ready', cause: options.cause });
  });
  giver.stop.mockImplementation(() => void giver.getStatus.mockReturnValue(GIVE_OFF));
  giver.resume.mockReset();
  giver.relayCountry.mockReturnValue('ok');
  giver.libraryBytes.mockReturnValue(0);
  giver.deleteLibrary.mockResolvedValue(undefined);
  giver.isBatteryExempt.mockReturnValue(true);

  jest.spyOn(performance, 'now').mockImplementation(() => realTime() + skipped);
});

/** Leaves the app's own clock alone, which the taps below move on. */
const fakeTimers = () => jest.useFakeTimers({ doNotFake: ['performance'] });

type Element = ReturnType<typeof screen.getByText>;

/** Testing-library leaves out that a parent may take a touch before its children do. */
async function touch(element: Element) {
  for (let node = element.parent; node; node = node.parent) {
    if (node.props.onStartShouldSetResponderCapture?.()) return;
  }
  await fireEvent.press(element);
}

/** A tap of its own. */
function tap(element: Element) {
  skipped += 1000;
  return touch(element);
}

/** Makes the engine remember agreements, starting with these. */
function agreed(...causes: Cause[]) {
  giver.getAgreements.mockImplementation(() => [...causes]);
  giver.agree.mockImplementation((cause) => void causes.push(cause));
}

const press = (name: string) => tap(screen.getByRole('button', { name }));
const pick = (name: string) => tap(screen.getByRole('radio', { name }));
/** The second half of a double tap, on what is there by then. */
const pressAgain = (name: string | RegExp) => touch(screen.getByRole('button', { name }));

/** Presses a room of the house, or its one line. */
const enter = (room: string) => tap(screen.getByRole('button', { name: new RegExp(`^${room}`) }));

/** Opens the Burn screen, which is one step away from the house when there is no run. */
async function openBurn() {
  await render(<App />);
  if (screen.queryByText('Where should Loop go?')) await enter('Burn');
}

/** Presses the start button and answers the question that follows. */
async function confirm(amount: string) {
  await press(`Use ${amount}`);
  await press(`Yes, use ${amount}`);
}

it('asks for a source before anything else', async () => {
  engine.loadSettings.mockReturnValue(null);
  await openBurn();
  await press('Add a source');
  await fireEvent.changeText(screen.getByLabelText('Source link'), ` ${LINK} `);
  expect(JSON.parse(engine.saveSettings.mock.lastCall![0]).sourceUrl).toBe(LINK);
});

it('measures, shows the estimate and starts with the planned limit', async () => {
  await openBurn();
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
  await openBurn();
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
  await openBurn();
  await press('Check speed');
  expect(await screen.findByText(/refused the link/)).toBeTruthy();
});

it('follows a run from progress to done', async () => {
  await openBurn();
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
  await openBurn();
  await act(() => emit(RUNNING));
  const begin = [jest.spyOn(Animated, 'timing'), jest.spyOn(Animated, 'loop'), jest.spyOn(Animated, 'sequence')];
  await act(() => emit({ ...RUNNING, usedBytes: 25.01e9 }));
  await act(() => emit({ ...RUNNING, usedBytes: 31e9, bytesPerSecond: 5_000_000 }));
  expect(screen.getByText('31.0 GB of 50.0 GB')).toBeTruthy();
  for (const spy of begin) expect(spy).not.toHaveBeenCalled();
});

it('says that a run paused by Android carries on by itself', async () => {
  engine.getStatus.mockReturnValue({ ...RUNNING, phase: 'waiting', bytesPerSecond: 0, reason: 'stopped_by_system' });
  await openBurn();
  expect(screen.getByText('Android paused the run. It carries on by itself.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Carry on' })).toBeNull();
});

it('offers to continue an interrupted run', async () => {
  engine.getStatus.mockReturnValue({
    phase: 'stopped', usedBytes: 5e9, targetBytes: 50e9, bytesPerSecond: 0, reason: 'stopped_by_system', network: 'mobile',
  });
  await openBurn();
  expect(screen.getByText('Android paused the run. You can carry on from here.')).toBeTruthy();
  await press('Carry on');
  expect(engine.resume).toHaveBeenCalledWith(LINK);
});

const FAILED: BurnStatus = {
  phase: 'failed', usedBytes: 40e9, targetBytes: 50e9, bytesPerSecond: 0, reason: 'source_rejected', network: 'mobile',
};

it.each(['stopped', 'failed'] as const)('carries on a %s run with a link fixed in settings', async (phase) => {
  engine.getStatus.mockReturnValue({ ...FAILED, phase });
  await openBurn();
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
  await openBurn();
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
  await openBurn();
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
  await openBurn();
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
  await openBurn();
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
  await openBurn();
  await press('Check speed');
  await press('Check again');
  expect(screen.getByText('under a minute')).toBeTruthy();
  await confirm('1.0 GB');
  expect(engine.start).toHaveBeenCalledWith(expect.objectContaining({ initialBytes: 1_200_000_000 }));
});

it('cannot start while the speed is being checked again', async () => {
  await openBurn();
  await press('Check speed');
  engine.measureSpeed.mockReturnValue(new Promise(() => {}));
  await press('Check again');
  expect(screen.getByRole('button', { name: 'Use 50.0 GB' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Checking speed...' })).toBeDisabled();
});

it('clears the error when settings are opened', async () => {
  engine.measureSpeed.mockRejectedValue({ code: 'source_rejected' });
  await openBurn();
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
  await openBurn();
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
  await openBurn();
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
  await openBurn();
  await press('Check speed');
  await confirm('50.0 GB');
  expect(engine.start).toHaveBeenCalled();
});

it('shows a new run without waiting for its first report', async () => {
  engine.start.mockImplementation(() => engine.getStatus.mockReturnValue({ ...RUNNING, usedBytes: 100e6 }));
  await openBurn();
  await press('Check speed');
  await confirm('50.0 GB');
  expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();
});

it.each(['running', 'idle'] as const)('answers a poke while %s, for a few seconds', async (phase) => {
  fakeTimers();
  engine.getStatus.mockReturnValue(phase === 'idle' ? IDLE : RUNNING);
  await openBurn();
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
  await openBurn();
  await act(() => emit(RUNNING));
  await press('Loop is munching data');
  await act(() => emit({ ...RUNNING, phase: 'done', usedBytes: 50e9 }));
  expect(screen.queryByText('Boop!')).toBeNull();
  await act(() => emit(RUNNING));
  expect(screen.queryByText('Boop!')).toBeNull();
});

/** How screen readers are told about changes to this text, if at all. */
function liveRegion(text: string | RegExp) {
  for (let node = screen.getByText(text) as ReturnType<typeof screen.getByText> | null; node; node = node.parent) {
    if (!node.props.accessibilityLiveRegion) continue;
    // On Android, React Native leaves out a View that only does layout, and its live region with it.
    if (node.type !== 'Text') expect(node.props.collapsable).toBe(false);
    return node.props.accessibilityLiveRegion;
  }
  return undefined;
}

it('tells screen readers about changes, but not about the counting', async () => {
  await openBurn();
  expect(liveRegion('Loop is hungry')).toBe('polite');
  await press('Check speed');
  expect(liveRegion('2 h 13 min')).toBe('polite');

  engine.measureSpeed.mockRejectedValue({ code: 'source_rejected' });
  await press('Check again');
  expect(liveRegion(/refused the link/)).toBe('polite');

  await act(() => emit(RUNNING));
  expect(liveRegion('25.0 GB of 50.0 GB')).toBeUndefined();
});

it('puts the source link first and keeps it clear of the keyboard', async () => {
  const avoiding = jest.spyOn(KeyboardAvoidingView.prototype, 'render');
  await openBurn();
  await press('Settings');
  const page = JSON.stringify(screen.toJSON());
  expect(page.indexOf('Source link')).toBeLessThan(page.indexOf('How much to use'));
  expect(avoiding.mock.contexts[0]).toMatchObject({ props: { behavior: 'padding' } });
});

it('asks before using any data, and takes no for an answer', async () => {
  await openBurn();
  await press('Check speed');
  await press('Use 50.0 GB');
  expect(screen.getByText('Really use 50.0 GB of mobile data?')).toBeTruthy();
  expect(screen.getByText(/may cost money/)).toBeTruthy();
  await press('Not now');
  expect(screen.queryByText(/Really use/)).toBeNull();
  expect(engine.start).not.toHaveBeenCalled();
});

it('tests and uses Wi-Fi when the switch says so, apart from mobile data', async () => {
  await openBurn();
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
  await openBurn();
  expect(screen.getByRole('radio', { name: 'Wi-Fi' })).toBeChecked();
  expect(screen.getByRole('radio', { name: 'Mobile data' })).toBeDisabled();
  await act(() => emit(IDLE));
  expect(screen.getByRole('radio', { name: 'Mobile data' })).toBeChecked();
  expect(screen.getByRole('radio', { name: 'Wi-Fi' })).toBeEnabled();
});

it('shows the statistics and keeps them up to date', async () => {
  const stats = { mobileBytes: 31.2e9, wifiBytes: 11.5e9, runs: 17, activeSeconds: 12_300, biggestRunBytes: 10e9 };
  engine.getStats.mockReturnValue(stats);
  await openBurn();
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
  await openBurn();
  await press('Check speed');
  expect(screen.getByTestId('race')).toBeTruthy();
});

it('can skip the speed test, but not the question', async () => {
  engine.loadSettings.mockReturnValue(JSON.stringify({ sourceUrl: LINK, targetGb: 20, maxMbps: 10 }));
  await openBurn();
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
  await openBurn();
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
  await openBurn();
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
  fakeTimers();
  engine.stop.mockImplementation(() => emit({ ...RUNNING, phase: 'stopped', bytesPerSecond: 0, reason: 'stopped_by_user' }));
  await openBurn();
  await act(() => emit(RUNNING));
  await press('Stop');
  await press('Carry on');
  expect(engine.resume).not.toHaveBeenCalled();
  await act(() => jest.advanceTimersByTime(1000));
  await press('Carry on');
  expect(engine.resume).toHaveBeenCalledTimes(1);
  engine.stop.mockReset();
});

// Loop's house and Give mode

const ROOMS = ['Open internet', 'Internet science', 'Free library', 'Burn'];
const isOnHouse = () => screen.queryByText('Where should Loop go?') !== null;

/** Presses Android's back button. False means that nobody listens, so the app closes. */
let pressBack: () => Promise<boolean>;
/** Sends the app to the background or brings it back. */
let goTo: (state: 'background' | 'active') => Promise<void>;

beforeEach(() => {
  const listeners: (() => boolean | null | undefined)[] = [];
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, listener) => {
    listeners.push(listener as (typeof listeners)[number]);
    return { remove: () => void listeners.splice(listeners.indexOf(listener as (typeof listeners)[number]), 1) };
  });
  pressBack = async () => {
    let handled = false;
    await act(() => {
      handled = listeners.at(-1)?.() === true;
    });
    return handled;
  };

  const watchers = new Set<(state: AppStateStatus) => void>();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, watcher) => {
    watchers.add(watcher as (state: AppStateStatus) => void);
    return { remove: () => void watchers.delete(watcher as (state: AppStateStatus) => void) } as never;
  });
  goTo = async (state) => {
    await act(() => [...watchers].forEach((watcher) => watcher(state)));
  };
});

/** The chips of one row, since "Off" and "10 GB" are in more than one. */
const row = (name: string) => within(screen.getByLabelText(name));
const choose = (title: string, choice: string) => tap(row(title).getByRole('radio', { name: choice }));
const isChosen = (title: string, choice: string) => expect(row(title).getByRole('radio', { name: choice })).toBeChecked();

/** Closes the app completely and opens it again. Only what the engine has saved is left. */
async function reopen() {
  await screen.unmount();
  await render(<App />);
}

it('shows a room for every cause and Burn on the ground floor', async () => {
  await render(<App />);
  expect(isOnHouse()).toBe(true);
  for (const room of ROOMS) expect(screen.getByRole('button', { name: new RegExp(`^${room}`) })).toBeEnabled();
  for (const text of ['Up to several GB a day', 'About 0.5 GB a day', 'Up to 0.5 GB a day', 'Up to 100 GB']) {
    expect(screen.getByText(text)).toBeTruthy();
  }
  await enter('Burn');
  expect(screen.getByText('Loop is hungry')).toBeTruthy();
  await press("Back to Loop's house");
  expect(isOnHouse()).toBe(true);
});

it.each(['running', 'waiting', 'done', 'stopped', 'failed'] as const)('opens on the Burn screen with a %s run', async (phase) => {
  engine.getStatus.mockReturnValue({ ...RUNNING, phase });
  await render(<App />);
  expect(screen.getByText('25.0 GB of 50.0 GB')).toBeTruthy();
  // The run goes on while the house is open.
  await press("Back to Loop's house");
  expect(isOnHouse()).toBe(true);
  expect(screen.queryByText('A run is going on') !== null).toBe(phase === 'running' || phase === 'waiting');
});

it('goes back to the house with the back button, and leaves the app from there', async () => {
  await render(<App />);
  expect(await pressBack()).toBe(false);

  for (const open of [() => enter('Burn'), () => enter('Free library'), () => press('Settings'), () => press('Statistics')]) {
    await open();
    expect(isOnHouse()).toBe(false);
    expect(await pressBack()).toBe(true);
    expect(isOnHouse()).toBe(true);
  }

  // Screens that belong to Burn lead back to Burn first.
  await enter('Burn');
  await press('Settings');
  expect(screen.getByLabelText('Source link')).toBeTruthy();
  await pressBack();
  await press('Statistics');
  await pressBack();
  expect(screen.getByText('Loop is hungry')).toBeTruthy();
});

it('asks for agreement and allowances before a new cause', async () => {
  await render(<App />);
  await enter('Free library');
  expect(screen.getByText(/visible to anyone/)).toBeTruthy();
  expect(row('Mobile data a month').getByRole('radio', { name: '5 GB' })).toBeChecked();
  expect(row('Wi-Fi a month').getByRole('radio', { name: '50 GB' })).toBeChecked();
  expect(row('Library shelf').getByRole('radio', { name: '2 GB' })).toBeChecked();

  await choose('Mobile data a month', 'Off');
  await choose('Wi-Fi a month', '20 GB');
  await choose('Library shelf', '10 GB');
  await press('Renewal day: Day 1');
  await pick('15');
  expect(giver.agree).not.toHaveBeenCalled();
  await press('Agree and start');

  expect(giver.agree).toHaveBeenCalledWith('library');
  expect(giver.start).toHaveBeenCalledWith({
    cause: 'library', mobileBytes: 0, wifiBytes: 20e9, renewalDay: 15, onlyCharging: false, shelfBytes: 10e9,
  });
  expect(giver.agree.mock.invocationCallOrder[0]).toBeLessThan(giver.start.mock.invocationCallOrder[0]);
  // The room is open without waiting for the first report.
  expect(screen.getByText('Loop is on duty')).toBeTruthy();
  expect(screen.getByText('Ready to help')).toBeTruthy();
});

it('takes no for an answer', async () => {
  await render(<App />);
  await enter('Open internet');
  expect(screen.queryByLabelText('Library shelf')).toBeNull();
  await press('Not now');
  expect(isOnHouse()).toBe(true);
  expect(giver.agree).not.toHaveBeenCalled();
  expect(giver.start).not.toHaveBeenCalled();
});

it('links to both privacy policies before science starts', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await render(<App />);
  await enter('Internet science');
  expect(screen.getByText(/16 or older/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('link', { name: "M-Lab's privacy policy" }));
  expect(open).toHaveBeenLastCalledWith('https://www.measurementlab.net/privacy/');
  await fireEvent.press(screen.getByRole('link', { name: "DataRecycle's privacy policy" }));
  expect(open).toHaveBeenLastCalledWith('https://github.com/TianK003/DataRecycle/blob/main/PRIVACY.md');
});

it('starts a cause that was agreed to before at once, with the saved options', async () => {
  agreed('science');
  const known = { ...OPTIONS, mobileBytes: 1e9, renewalDay: 20, onlyCharging: true };
  saved = known;
  await render(<App />);
  await enter('Internet science');
  expect(giver.start).toHaveBeenCalledWith({ ...known, cause: 'science' });
  expect(giver.agree).not.toHaveBeenCalled();
  expect(screen.getByText('Ready to help')).toBeTruthy();
});

it('asks once before it changes to another cause', async () => {
  agreed('relay', 'science');
  saved = OPTIONS;
  giver.getStatus.mockReturnValue(GIVING);
  await render(<App />);
  await enter('Internet science');
  expect(screen.getByText('Move Loop to Internet science?')).toBeTruthy();
  await press('Not now');
  expect(giver.start).not.toHaveBeenCalled();

  await enter('Internet science');
  await press('Yes, move Loop');
  expect(giver.start).toHaveBeenCalledTimes(1);
  expect(giver.start).toHaveBeenCalledWith({ ...OPTIONS, cause: 'science' });

  // The agreement is question enough for a cause that is new.
  await enter('Free library');
  expect(screen.queryByText(/Move Loop/)).toBeNull();
  expect(screen.getByText(/Loop then leaves Internet science/)).toBeTruthy();
  await press('Agree and start');
  expect(giver.start).toHaveBeenLastCalledWith({ ...OPTIONS, cause: 'library' });
});

it('closes the relay where it is dangerous', async () => {
  agreed('relay');
  giver.relayCountry.mockReturnValue('off');
  await render(<App />);
  expect(screen.getByText(/^Closed\. Running a relay/)).toBeTruthy();
  expect(screen.getByRole('button', { name: /^Open internet.*Closed/ })).toBeDisabled();
  await enter('Open internet');
  expect(giver.start).not.toHaveBeenCalled();
  expect(isOnHouse()).toBe(true);
});

it('warns about the relay where it may be risky', async () => {
  giver.relayCountry.mockReturnValue('warn');
  await render(<App />);
  expect(screen.getByRole('button', { name: /^Open internet.*Take care/ })).toBeEnabled();
  await enter('Open internet');
  expect(screen.getByText(/may be risky where you are/)).toBeTruthy();
  await press('Not now');
  await enter('Free library');
  expect(screen.queryByText(/may be risky/)).toBeNull();
});

it('opens the room of the active cause and follows it', async () => {
  saved = OPTIONS;
  giver.getStatus.mockReturnValue(GIVING);
  await render(<App />);
  expect(screen.getByTestId('scene-relay')).toBeTruthy();
  expect(screen.getByText('2 people are getting through')).toBeTruthy();
  expect(screen.getByText('Giving over Wi-Fi')).toBeTruthy();
  expect(screen.getByText('Wi-Fi this month: 3.2 GB of 50 GB')).toBeTruthy();
  expect(screen.getByRole('progressbar').props.accessibilityValue.now).toBe(6);
  // The others shrink to one line each.
  expect(screen.queryByText('About 0.5 GB a day')).toBeNull();
  for (const room of ROOMS.slice(1)) expect(screen.getByRole('button', { name: new RegExp(`^${room}`) })).toBeTruthy();

  await act(() => emitGive({ ...GIVING, phase: 'ready', helpingNow: 0, network: 'mobile', mobileUsed: 1e9 }));
  expect(screen.getByText('Ready to help')).toBeTruthy();
  expect(screen.getByText('Mobile data this month: 1.0 GB of 5 GB')).toBeTruthy();

  await press('Stop giving');
  expect(giver.stop).toHaveBeenCalledTimes(1);
  expect(isOnHouse()).toBe(true);
});

const RESTING: [RestReason, string][] = [
  ['restarted', 'Loop waits for you, such as after a phone restart. Tap Carry on to give again.'],
  ['burning', 'A Burn run or speed test is going on. Loop carries on when it ends or you stop it.'],
  ['country', 'The relay stays off in the country of your SIM card or network. Pick another cause.'],
  ['no_network', 'No internet. Turn on Wi-Fi or mobile data to carry on.'],
  ['vpn', 'Your VPN is on. Turn it off to carry on.'],
  ['roaming', 'You are roaming, which could cost money. Connect to Wi-Fi to carry on.'],
  ['metered_wifi', 'This Wi-Fi is metered, like most phone hotspots. Connect to another one to carry on.'],
  ['data_saver', 'Data Saver is on. Turn it off or connect to Wi-Fi to carry on.'],
  ['network_off', 'Giving over Wi-Fi is off. Loop carries on when your phone uses mobile data.'],
  [
    'allowance_used',
    "This month's Wi-Fi allowance is used up. Loop carries on when your phone uses mobile data, or from your renewal day.",
  ],
  ['too_hot', 'Your phone is hot. Let it cool down, and Loop carries on.'],
  ['battery_low', 'Battery is below 30%. Plug in to carry on.'],
  ['not_charging', 'Loop only gives while your phone is charging. Plug in to carry on.'],
  ['unavailable', 'Loop cannot get to work right now. It keeps trying by itself, so you can leave it on.'],
];

it.each(RESTING)('says why Loop rests: %s', async (reason, text) => {
  giver.getStatus.mockReturnValue({ ...GIVING, phase: 'resting', helpingNow: 0, reason });
  await render(<App />);
  expect(screen.getByText('Loop is taking a nap')).toBeTruthy();
  expect(screen.getByText(text)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Stop giving' })).toBeTruthy();
  // It carries on by itself after everything but a phone restart.
  expect(screen.queryByRole('button', { name: 'Carry on' }) !== null).toBe(reason === 'restarted');
});

const RESTARTED: GiveStatus = { ...GIVING, phase: 'resting', helpingNow: 0, reason: 'restarted' };

it('carries on after a phone restart when asked to', async () => {
  saved = OPTIONS;
  giver.getStatus.mockReturnValue(RESTARTED);
  giver.resume.mockImplementation(() => void giver.getStatus.mockReturnValue(GIVING));
  await render(<App />);
  await press('Carry on');
  expect(giver.resume).toHaveBeenCalledTimes(1);
  expect(giver.start).not.toHaveBeenCalled();
  expect(screen.getByText('Loop is on duty')).toBeTruthy();
});

it('shows what was burned and what was given apart', async () => {
  engine.getStats.mockReturnValue({ mobileBytes: 31.2e9, wifiBytes: 0, runs: 17, activeSeconds: 0, biggestRunBytes: 10e9 });
  giver.getStats.mockReturnValue({
    mobileBytes: 1.5e9, wifiBytes: 6e9, peopleHelped: 23, testsDone: 9, libraryDownloaded: 2e9, libraryUploaded: 3.1e9,
  });
  await render(<App />);
  await press('Statistics');
  const page = JSON.stringify(screen.toJSON());
  expect(page.indexOf('Burned')).toBeLessThan(page.indexOf('eaten in total'));
  expect(page.indexOf('eaten in total')).toBeLessThan(page.indexOf('Given'));
  for (const text of ['7.5 GB', '23', '9', '1.6 times', 'Mobile data: 1.5 GB', 'Wi-Fi: 6.0 GB']) {
    expect(screen.getByText(text)).toBeTruthy();
  }
  expect(screen.getByText('Library: 2.0 GB taken, 3.1 GB given back')).toBeTruthy();
  await press('Back');
  expect(isOnHouse()).toBe(true);
});

it('cannot start with both allowances off, and says why', async () => {
  await render(<App />);
  await enter('Open internet');
  await choose('Mobile data a month', 'Off');
  expect(screen.getByRole('button', { name: 'Agree and start' })).toBeEnabled();
  await choose('Wi-Fi a month', 'Off');
  expect(screen.getByRole('button', { name: 'Agree and start' })).toBeDisabled();
  expect(screen.getByText(/Both are off/)).toBeTruthy();
});

it('sends a known cause with both allowances off to settings', async () => {
  agreed('relay');
  saved = { ...OPTIONS, mobileBytes: 0, wifiBytes: 0 };
  await render(<App />);
  await enter('Open internet');
  expect(giver.start).not.toHaveBeenCalled();
  expect(screen.getByText('Both allowances are off')).toBeTruthy();
  await press('Open settings');
  expect(screen.getByText(/Both are off/)).toBeTruthy();
  await choose('Wi-Fi a month', '10 GB');
  await press('Done');
  await enter('Open internet');
  expect(giver.start).toHaveBeenCalledWith({ ...OPTIONS, mobileBytes: 0, wifiBytes: 10e9 });
});

it('warns that the library cannot fetch files without Wi-Fi', async () => {
  await render(<App />);
  await enter('Free library');
  expect(screen.queryByText(/only fetched over Wi-Fi/)).toBeNull();
  await choose('Wi-Fi a month', 'Off');
  expect(screen.getByText(/only fetched over Wi-Fi/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Agree and start' })).toBeEnabled();
});

it.each([
  ['wifi', 'wifi'],
  ['mobile', 'mobile'],
  [null, 'mobile'],
] as const)('gives Loop the colour of the network in use: %s', async (network, look) => {
  giver.getStatus.mockReturnValue({ ...GIVE_OFF, network });
  await render(<App />);
  const page = JSON.stringify(screen.toJSON());
  const isPainted = (kind: 'mobile' | 'wifi') => page.includes(String(processColor(accents[kind].dark)));
  expect([isPainted('mobile'), isPainted('wifi')]).toEqual([look === 'mobile', look === 'wifi']);
});

it('deletes the library files after a question', async () => {
  giver.libraryBytes.mockReturnValue(1.2e9);
  giver.deleteLibrary.mockImplementation(async () => void giver.libraryBytes.mockReturnValue(0));
  await render(<App />);
  await press('Settings');
  expect(screen.getByText('Library files use 1.2 GB of your storage.')).toBeTruthy();
  await press('Delete library files');
  expect(giver.deleteLibrary).not.toHaveBeenCalled();
  await press('Yes, delete them');
  expect(giver.deleteLibrary).toHaveBeenCalledTimes(1);
  expect(screen.getByText('There are no library files on your phone.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Delete library files' })).toBeNull();
});

it('says when the library files could not be deleted', async () => {
  giver.libraryBytes.mockReturnValue(1.2e9);
  giver.deleteLibrary.mockRejectedValue(new Error('busy'));
  await render(<App />);
  await press('Settings');
  await press('Delete library files');
  await press('Yes, delete them');
  expect(screen.getByText('Could not delete the files. Try again.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Delete library files' })).toBeEnabled();
});

it('offers once to keep Loop awake, after the first start of the relay or library', async () => {
  giver.isBatteryExempt.mockReturnValue(false);
  await render(<App />);
  await enter('Internet science');
  await press('Agree and start');
  // Android runs the tests by itself.
  expect(screen.queryByText(/Xiaomi/)).toBeNull();

  await enter('Open internet');
  await press('Agree and start');
  expect(screen.getByText(/Xiaomi.*Samsung/)).toBeTruthy();
  await press('Allow it');
  expect(giver.askBatteryExemption).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/Xiaomi/)).toBeNull();

  await enter('Free library');
  await press('Agree and start');
  expect(giver.start).toHaveBeenCalledTimes(3);
  expect(screen.queryByText(/Xiaomi/)).toBeNull();
});

it('does not ask to keep Loop awake when Android already does', async () => {
  await render(<App />);
  await enter('Open internet');
  await press('Agree and start');
  expect(giver.start).toHaveBeenCalled();
  expect(screen.queryByText(/Xiaomi/)).toBeNull();
});

it('starts giving only once while asking about notifications', async () => {
  let grant!: (value: 'granted') => void;
  onAndroid13(new Promise<'granted'>((resolve) => (grant = resolve)));
  await render(<App />);
  await enter('Open internet');
  await press('Agree and start');
  await press('Agree and start');
  expect(giver.start).not.toHaveBeenCalled();
  await act(async () => grant('granted'));
  expect(giver.start).toHaveBeenCalledTimes(1);
});

it('stays on the agreement and says so when the start fails', async () => {
  giver.start.mockImplementation(() => {
    throw new Error('refused');
  });
  await render(<App />);
  await enter('Open internet');
  await press('Agree and start');
  expect(screen.getByText('Loop could not start. Try again.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Agree and start' })).toBeEnabled();
  await press('Not now');
  expect(screen.queryByText('Loop could not start. Try again.')).toBeNull();
});

it('does not move anything when progress of giving comes in', async () => {
  saved = OPTIONS;
  giver.getStatus.mockReturnValue(GIVING);
  await render(<App />);
  const begin = [jest.spyOn(Animated, 'timing'), jest.spyOn(Animated, 'loop'), jest.spyOn(Animated, 'sequence')];
  const lines = () => screen.getAllByText(/./s, { includeHiddenElements: true }).length;
  const before = lines();
  await act(() => emitGive({ ...GIVING, bytesPerSecond: 40_000, wifiUsed: 3.4e9 }));
  await act(() => emitGive({ ...GIVING, bytesPerSecond: 90_000, wifiUsed: 4.1e9, helpingNow: 3 }));
  expect(screen.getByText('Wi-Fi this month: 4.1 GB of 50 GB')).toBeTruthy();
  for (const spy of begin) expect(spy).not.toHaveBeenCalled();
  expect(lines()).toBe(before);
  // People come and go all day, so the card keeps its lines when Loop waits for the next one.
  await act(() => emitGive({ ...GIVING, phase: 'ready', helpingNow: 0 }));
  expect(lines()).toBe(before);
});

it('tells screen readers why Loop rests, but not about every person', async () => {
  giver.getStatus.mockReturnValue(GIVING);
  await render(<App />);
  expect(liveRegion('Loop is on duty')).toBe('polite');
  expect(liveRegion('2 people are getting through')).toBeUndefined();
  await act(() => emitGive({ ...GIVING, phase: 'resting', reason: 'vpn' }));
  expect(liveRegion(/^Your VPN is on/)).toBe('polite');
});

it('looks again when the app comes back to the front', async () => {
  await render(<App />);
  giver.getStatus.mockReturnValue(GIVING);
  giver.relayCountry.mockReturnValue('warn');
  await goTo('background');
  expect(isOnHouse()).toBe(true);
  await goTo('active');
  expect(screen.getByText('2 people are getting through')).toBeTruthy();
});

// Allowances protect the user's money, so they must be saved whatever happens next.

it.each(['Done', 'background'] as const)('remembers settings changed while giving is off: %s', async (way) => {
  agreed('relay');
  saved = OPTIONS;
  await render(<App />);
  await press('Settings');
  await choose('Mobile data a month', 'Off');
  await (way === 'Done' ? press('Done') : goTo('background'));
  expect(giver.start).not.toHaveBeenCalled();

  await reopen();
  await enter('Open internet');
  expect(giver.start).toHaveBeenCalledWith({ ...OPTIONS, mobileBytes: 0 });
});

it('remembers settings from before the first start', async () => {
  await render(<App />);
  await press('Settings');
  await choose('Wi-Fi a month', '10 GB');
  await press('Done');
  await reopen();
  await enter('Free library');
  isChosen('Wi-Fi a month', '10 GB');
});

it('saves settings after a phone restart without giving, also for Carry on in the notification', async () => {
  saved = OPTIONS;
  giver.getStatus.mockReturnValue(RESTARTED);
  await render(<App />);
  await press('Settings');
  await choose('Mobile data a month', '1 GB');
  await press('Done');
  expect(giver.saveOptions).toHaveBeenCalledWith({ ...OPTIONS, mobileBytes: 1e9 });
  expect(giver.start).not.toHaveBeenCalled();
  // The engine carries on with what it has saved.
  await press('Carry on');
  expect(giver.resume).toHaveBeenCalledTimes(1);
  expect(giver.start).not.toHaveBeenCalled();
});

it('hands new settings to the running cause once, when they are done', async () => {
  saved = OPTIONS;
  giver.getStatus.mockReturnValue(GIVING);
  await render(<App />);
  // Nothing changed, so giving goes on undisturbed.
  await press('Settings');
  await press('Done');
  expect(giver.start).not.toHaveBeenCalled();

  await press('Settings');
  await choose('Mobile data a month', 'Off');
  await choose('Mobile data a month', '1 GB');
  await choose('When to give', 'While charging');
  expect(giver.start).not.toHaveBeenCalled();
  // The back button keeps the changes too.
  await pressBack();
  expect(giver.start).toHaveBeenCalledTimes(1);
  expect(giver.start).toHaveBeenCalledWith({ ...OPTIONS, mobileBytes: 1e9, onlyCharging: true });
});

it('hands new settings to the running cause when the app is left, and not a second time', async () => {
  saved = OPTIONS;
  giver.getStatus.mockReturnValue(GIVING);
  await render(<App />);
  await press('Settings');
  await choose('Mobile data a month', 'Off');
  await goTo('background');
  expect(giver.start).toHaveBeenCalledTimes(1);
  expect(giver.start).toHaveBeenCalledWith({ ...OPTIONS, mobileBytes: 0 });
  await goTo('active');
  isChosen('Mobile data a month', 'Off');
  await press('Done');
  expect(giver.start).toHaveBeenCalledTimes(1);
});

it('does not start giving again when it was stopped while settings were open', async () => {
  saved = OPTIONS;
  giver.getStatus.mockReturnValue(GIVING);
  await render(<App />);
  await press('Settings');
  await choose('Mobile data a month', '1 GB');
  // Stopped in the notification, and the report has not come in yet.
  giver.getStatus.mockReturnValue(GIVE_OFF);
  await press('Done');
  expect(giver.start).not.toHaveBeenCalled();
  expect(giver.saveOptions).toHaveBeenCalledWith({ ...OPTIONS, mobileBytes: 1e9 });
});

/** The engine refuses to start and turns giving off. */
const refuse = () =>
  giver.start.mockImplementation(() => {
    giver.getStatus.mockReturnValue(GIVE_OFF);
    throw new Error('refused');
  });

it('keeps new settings when the engine refuses to go on with them', async () => {
  agreed('relay');
  saved = OPTIONS;
  giver.getStatus.mockReturnValue(GIVING);
  refuse();
  await render(<App />);
  await press('Settings');
  await choose('Mobile data a month', 'Off');
  await press('Done');
  expect(screen.getByText('Loop could not start. Try again.')).toBeTruthy();
  await enter('Open internet');
  expect(giver.start).toHaveBeenLastCalledWith({ ...OPTIONS, mobileBytes: 0 });
  await reopen();
  await press('Settings');
  isChosen('Mobile data a month', 'Off');
});

it('keeps the allowances of an agreement when the start is refused', async () => {
  refuse();
  await render(<App />);
  await enter('Open internet');
  await choose('Mobile data a month', 'Off');
  await press('Agree and start');
  await reopen();
  // Agreed to by now, so the next tap starts at once.
  await enter('Open internet');
  expect(giver.start).toHaveBeenLastCalledWith({ ...OPTIONS, mobileBytes: 0 });
});

// The second half of a double tap lands on whatever has taken the place of the button.

it('ignores the second half of a double tap after every change of screen', async () => {
  agreed('relay', 'library');
  saved = OPTIONS;
  giver.libraryBytes.mockReturnValue(1.2e9);
  await render(<App />);
  await enter('Internet science');
  await press('Not now');
  await pressAgain(/^Free library/);
  await press('Settings');
  await press('Done');
  await pressAgain(/^Open internet/);
  expect(giver.start).not.toHaveBeenCalled();

  // A question that opens or closes is a change as well.
  await press('Settings');
  await press('Delete library files');
  await pressAgain('Yes, delete them');
  expect(giver.deleteLibrary).not.toHaveBeenCalled();
  await press('Renewal day: Day 1');
  await pick('15');
  await touch(row('Wi-Fi a month').getByRole('radio', { name: '200 GB' }));
  isChosen('Wi-Fi a month', '50 GB');
  await press('Done');

  await enter('Burn');
  await pressAgain('Check speed');
  expect(engine.measureSpeed).not.toHaveBeenCalled();
  await press('Skip the test');
  await pressAgain('Yes, use 50.0 GB');
  expect(engine.start).not.toHaveBeenCalled();
});

it('ignores the second half of a double tap when giving starts, moves or stops', async () => {
  agreed('relay', 'library');
  saved = OPTIONS;
  await render(<App />);
  await enter('Open internet');
  await pressAgain('Stop giving');
  expect(giver.stop).not.toHaveBeenCalled();
  await enter('Free library');
  await pressAgain('Yes, move Loop');
  expect(giver.start).toHaveBeenCalledTimes(1);
  await press('Not now');
  await press('Stop giving');
  await pressAgain(/^Free library/);
  await pressAgain(/^Burn/);
  expect(giver.start).toHaveBeenCalledTimes(1);
  expect(isOnHouse()).toBe(true);
  await enter('Free library');
  expect(giver.start).toHaveBeenCalledTimes(2);
});

it('does not stop answering when the clock of the phone is set back', async () => {
  saved = OPTIONS;
  await render(<App />);
  await enter('Open internet');
  await press('Agree and start');
  jest.spyOn(Date, 'now').mockReturnValue(Date.now() - 3_600_000);
  await press('Stop giving');
  expect(giver.stop).toHaveBeenCalledTimes(1);
});

const styleOf = (element: Element | null) => StyleSheet.flatten(element?.props.style) ?? {};

it.each(['relay', 'science', 'library'] as const)('keeps Stop giving of the %s on a small screen', async (cause) => {
  giver.getStatus.mockReturnValue({ ...GIVING, cause });
  await render(<App />);
  // The open room comes right after the roof, whichever cause it is.
  const names = screen.getAllByRole('button').map((button) => button.props.accessibilityLabel ?? 'Stop giving');
  expect(names.slice(0, 3)).toEqual(['Statistics', 'Settings', 'Stop giving']);
  // The roof and the open room ask for less than the screen, which is 640 high here, and the scene for next to nothing.
  const scene = screen.getByTestId(`scene-${cause}`).parent!.parent!;
  expect(styleOf(scene).minHeight).toBeLessThanOrEqual(70);
  expect(styleOf(screen.getByTestId('first screen')).minHeight).toBeLessThan(640);
});

it('has room for Loop at work above the card', async () => {
  giver.getStatus.mockReturnValue(GIVING);
  await render(<App />);
  const layout = { nativeEvent: { layout: { width: 390, height: 330 } } };
  await fireEvent(screen.getByTestId('scene-relay'), 'layout', layout);
  await press('Loop the lifeguard is helping');
  // Scenes keep everything that matters in their upper two thirds, so the card may cover the rest.
  expect(styleOf(screen.getByTestId('scene-relay').parent)).toMatchObject({ position: 'absolute', height: '150%' });
});
