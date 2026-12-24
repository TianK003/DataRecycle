import { act, fireEvent, render, screen } from '@testing-library/react-native';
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
    loadSettings: jest.fn(),
    saveSettings: jest.fn(),
  },
}));

const engine = jest.mocked(BurnEngine);
const IDLE: BurnStatus = { phase: 'idle', usedBytes: 0, targetBytes: 0, bytesPerSecond: 0, reason: null };
const LINK = 'https://source.example/?key=abc';
let emit: (status: BurnStatus) => void;

beforeEach(() => {
  jest.clearAllMocks();
  engine.getStatus.mockReturnValue(IDLE);
  engine.addListener.mockImplementation((_event, listener) => {
    emit = listener as typeof emit;
    return { remove: jest.fn() };
  });
  engine.loadSettings.mockReturnValue(JSON.stringify({ sourceUrl: LINK, targetGb: 50, sharePercent: 50, deadlineHours: 1 }));
  engine.measureSpeed.mockResolvedValue({ bytesPerSecond: 12_500_000, usedBytes: 100_000_000 });
});

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));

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
  expect(engine.measureSpeed).toHaveBeenCalledWith(LINK, 50_000_000_000);
  // 49.9 GB at half of 100 Mbps.
  expect(await screen.findByText('2 h 13 min')).toBeTruthy();
  expect(screen.getByText('That is longer than your 1 h deadline.')).toBeTruthy();

  await press('Use 50.0 GB');
  expect(engine.start).toHaveBeenCalledWith({
    sourceUrl: LINK,
    targetBytes: 50_000_000_000,
    maxBytesPerSecond: 6_250_000,
    connections: 4,
    initialBytes: 100_000_000,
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
    emit({ phase: 'running', usedBytes: 25e9, targetBytes: 50e9, bytesPerSecond: 12_500_000, reason: null }),
  );
  expect(screen.getByText('25.0 GB of 50.0 GB')).toBeTruthy();
  expect(screen.getByText('100 Mbps, about 33 min left')).toBeTruthy();
  await press('Stop');
  expect(engine.stop).toHaveBeenCalled();

  await act(() => emit({ phase: 'done', usedBytes: 50e9, targetBytes: 50e9, bytesPerSecond: 0, reason: null }));
  expect(screen.getByText('Completely stuffed!')).toBeTruthy();
  await press('Feed Loop again');
  expect(engine.discard).toHaveBeenCalled();
});

it('offers to continue an interrupted run', async () => {
  engine.getStatus.mockReturnValue({
    phase: 'stopped', usedBytes: 5e9, targetBytes: 50e9, bytesPerSecond: 0, reason: 'stopped_by_system',
  });
  await render(<App />);
  expect(screen.getByText(/Android paused the run/)).toBeTruthy();
  await press('Carry on');
  expect(engine.resume).toHaveBeenCalledWith(LINK);
});

const FAILED: BurnStatus = {
  phase: 'failed', usedBytes: 40e9, targetBytes: 50e9, bytesPerSecond: 0, reason: 'source_rejected',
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
