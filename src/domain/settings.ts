import type { NetworkKind } from '../../modules/burn-engine';

export type Settings = {
  network: NetworkKind;
  /** Full link to the data source, including its key. */
  sourceUrl: string;
  targetGb: number;
  /** null means no limit. */
  maxMbps: number | null;
  /** Share of the measured speed the app may use, 10 to 100. */
  sharePercent: number;
  /** Warn if the target cannot be reached within this many hours. null means no deadline. */
  deadlineHours: number | null;
};

export const DEFAULT_SETTINGS: Settings = {
  network: 'mobile',
  sourceUrl: '',
  targetGb: 10,
  maxMbps: null,
  sharePercent: 100,
  deadlineHours: null,
};

export const TARGET_CHOICES = [1, 5, 10, 20, 50, 100];
export const MAX_MBPS_CHOICES = [null, 5, 10, 25, 50, 100];
export const SHARE_CHOICES = [25, 50, 75, 100];
export const DEADLINE_CHOICES = [null, 1, 3, 6, 12, 24];

export const isValidSourceUrl = (url: string) => /^https:\/\/[^\s/]+\.[^\s/]+/.test(url);

/** Reads saved settings, falling back to the default for anything missing or damaged. */
export function parseSettings(json: string | null): Settings {
  let saved: Partial<Record<keyof Settings, unknown>> = {};
  try {
    const value: unknown = JSON.parse(json ?? '{}');
    if (value && typeof value === 'object') saved = value;
  } catch {
    // Damaged settings are treated as missing.
  }
  const positive = (value: unknown): value is number => typeof value === 'number' && value > 0;
  const d = DEFAULT_SETTINGS;
  return {
    network: saved.network === 'wifi' ? 'wifi' : d.network,
    sourceUrl: typeof saved.sourceUrl === 'string' ? saved.sourceUrl : d.sourceUrl,
    targetGb: positive(saved.targetGb) ? saved.targetGb : d.targetGb,
    maxMbps: positive(saved.maxMbps) ? saved.maxMbps : d.maxMbps,
    sharePercent: positive(saved.sharePercent) ? Math.min(100, saved.sharePercent) : d.sharePercent,
    deadlineHours: positive(saved.deadlineHours) ? saved.deadlineHours : d.deadlineHours,
  };
}
