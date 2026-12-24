import { describeReason, funFact } from './messages';
import { makePlan, speedLimit } from './plan';
import { DEFAULT_SETTINGS, isValidSourceUrl, parseSettings } from './settings';
import { formatBytes, formatDuration, formatSpeed, mbpsToBytesPerSecond } from './units';

const measured = mbpsToBytesPerSecond(100);

describe('units', () => {
  it('formats sizes, speeds and times', () => {
    expect(formatBytes(250_000_000)).toBe('250 MB');
    expect(formatBytes(12_340_000_000)).toBe('12.3 GB');
    expect(formatSpeed(mbpsToBytesPerSecond(4.25))).toBe('4.3 Mbps');
    expect(formatDuration(30)).toBe('under a minute');
    expect(formatDuration(45 * 60)).toBe('45 min');
    expect(formatDuration(7200)).toBe('2 h');
    expect(formatDuration(5.6 * 3600)).toBe('5 h 36 min');
    expect(formatDuration(Infinity)).toBe('unknown');
  });
});

describe('makePlan', () => {
  it('estimates 50 GB at 100 Mbps as 4000 seconds', () => {
    const plan = makePlan({ ...DEFAULT_SETTINGS, targetGb: 50 }, measured, 0);
    expect(plan.seconds).toBe(4000);
    expect(plan.limitBytesPerSecond).toBeNull();
    expect(plan.meetsDeadline).toBeNull();
  });

  it('uses the stricter of the speed limit and the share', () => {
    expect(makePlan({ ...DEFAULT_SETTINGS, maxMbps: 25, sharePercent: 50 }, measured, 0).limitBytesPerSecond)
      .toBe(mbpsToBytesPerSecond(25));
    expect(makePlan({ ...DEFAULT_SETTINGS, maxMbps: 100, sharePercent: 50 }, measured, 0).limitBytesPerSecond)
      .toBe(mbpsToBytesPerSecond(50));
  });

  it('can only leave a share free once the speed is known', () => {
    const settings = { ...DEFAULT_SETTINGS, maxMbps: 80, sharePercent: 50 };
    expect(speedLimit(settings, measured)).toBe(mbpsToBytesPerSecond(50));
    expect(speedLimit(settings, null)).toBe(mbpsToBytesPerSecond(80));
    expect(speedLimit({ ...DEFAULT_SETTINGS, sharePercent: 50 }, null)).toBeNull();
  });

  it('does not expect more than the measured speed', () => {
    expect(makePlan({ ...DEFAULT_SETTINGS, maxMbps: 500 }, measured, 0).expectedBytesPerSecond).toBe(measured);
  });

  it('counts data already used', () => {
    expect(makePlan({ ...DEFAULT_SETTINGS, targetGb: 1 }, measured, 600_000_000).remainingBytes).toBe(400_000_000);
    expect(makePlan({ ...DEFAULT_SETTINGS, targetGb: 1 }, measured, 2_000_000_000).seconds).toBe(0);
  });

  it('checks the deadline', () => {
    const settings = { ...DEFAULT_SETTINGS, targetGb: 50 };
    expect(makePlan({ ...settings, deadlineHours: 1 }, measured, 0).meetsDeadline).toBe(false);
    expect(makePlan({ ...settings, deadlineHours: 3 }, measured, 0).meetsDeadline).toBe(true);
  });
});

describe('settings', () => {
  it('survives missing and damaged data', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('not json')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{"targetGb":-5,"sharePercent":900}')).toEqual(DEFAULT_SETTINGS);
  });

  it('round-trips', () => {
    const settings = { network: 'wifi', sourceUrl: 'https://a.example/?key=1', targetGb: 50, maxMbps: 25, sharePercent: 50, deadlineHours: 6 };
    expect(parseSettings(JSON.stringify(settings))).toEqual(settings);
  });

  it('accepts only https links', () => {
    expect(isValidSourceUrl('https://source.example.workers.dev/?key=abc')).toBe(true);
    expect(isValidSourceUrl('http://source.example')).toBe(false);
    expect(isValidSourceUrl('')).toBe(false);
  });
});

describe('messages', () => {
  it('has a fallback for unknown reasons', () => {
    expect(describeReason('battery_low')).toContain('15%');
    expect(describeReason('ERR_SOMETHING')).toBe('Something went wrong. Try again.');
  });

  it('puts data in everyday terms', () => {
    expect(funFact(50_000_000)).toBeNull();
    expect(funFact(1_500_000_000)).toBe("About 500 photos' worth");
    expect(funFact(3_000_000_000)).toBe('About 1 hour of HD video');
    expect(funFact(50_000_000_000)).toBe('About 17 hours of HD video');
  });
});
