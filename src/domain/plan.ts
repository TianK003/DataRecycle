import type { Settings } from './settings';
import { gbToBytes, mbpsToBytesPerSecond } from './units';

export type Plan = {
  targetBytes: number;
  remainingBytes: number;
  /** Speed limit to hand to the engine. null means no limit. */
  limitBytesPerSecond: number | null;
  /** Speed the estimate is based on. */
  expectedBytesPerSecond: number;
  seconds: number;
  /** null when there is no deadline. */
  meetsDeadline: boolean | null;
};

/** Works out the speed limit and how long the target will take. */
export function makePlan(settings: Settings, measuredBytesPerSecond: number, usedBytes: number): Plan {
  const limits: number[] = [];
  if (settings.maxMbps !== null) limits.push(mbpsToBytesPerSecond(settings.maxMbps));
  if (settings.sharePercent < 100) limits.push((measuredBytesPerSecond * settings.sharePercent) / 100);
  const limit = limits.length > 0 ? Math.max(1, Math.round(Math.min(...limits))) : null;
  const expected = Math.min(measuredBytesPerSecond, limit ?? Infinity);
  const targetBytes = gbToBytes(settings.targetGb);
  const remainingBytes = Math.max(0, targetBytes - usedBytes);
  const seconds = remainingBytes / expected;
  return {
    targetBytes,
    remainingBytes,
    limitBytesPerSecond: limit,
    expectedBytesPerSecond: expected,
    seconds,
    meetsDeadline: settings.deadlineHours === null ? null : seconds <= settings.deadlineHours * 3600,
  };
}
