import type { BurnStatus, NetworkKind, Phase, Reason } from '../../modules/burn-engine';
import { BYTES_PER_GB } from './units';

export const NETWORK_NAMES: Record<NetworkKind, string> = { mobile: 'mobile data', wifi: 'Wi-Fi' };

const REASONS: Record<Reason, string> = {
  no_mobile_data: 'Waiting for mobile data. Turn it on to carry on. Roaming is never used.',
  no_wifi: 'Waiting for Wi-Fi. Connect to carry on. Metered Wi-Fi, such as most phone hotspots, is never used.',
  too_hot: 'Your phone is hot, so Loop is cooling down.',
  battery_low: 'Battery is below 15%. Plug in to carry on.',
  not_a_source: 'That link is not a DataRecycle source. Check it in settings.',
  source_rejected: 'The source refused the link. Check the key in settings.',
  source_unreachable: 'Could not reach the source. Try again in a while.',
  stopped_by_user: 'Stopped. Loop saved you a seat.',
  stopped_by_system: 'Android paused the run. You can carry on from here.',
};

export const describeReason = (reason: string | null, phase?: Phase): string =>
  phase === 'waiting' && reason === 'stopped_by_system'
    ? 'Android paused the run. It carries on by itself.'
    : (REASONS[reason as Reason] ?? 'Something went wrong. Try again.');

/** A speed test that fails has ended, so nothing is waiting or will carry on by itself. */
const TEST_ERRORS: Partial<Record<Reason, string>> = {
  no_mobile_data: 'No mobile data. Turn it on, then check again. Roaming is never used.',
  no_wifi: 'No Wi-Fi. Connect, then check again. Metered Wi-Fi, such as most phone hotspots, is never used.',
  too_hot: 'Your phone is too hot to check the speed. Let it cool, then check again.',
  battery_low: 'Battery is below 15%. Plug in, then check again.',
};

export const describeTestError = (reason: string | null): string =>
  TEST_ERRORS[reason as Reason] ?? describeReason(reason);

export function headline(status: BurnStatus): string {
  switch (status.phase) {
    case 'idle':
      return 'Loop is hungry';
    case 'running':
      return 'Nom nom nom';
    case 'waiting':
      return 'Taking a breather';
    case 'done':
      return 'Completely stuffed!';
    case 'stopped':
      return 'Snack break';
    case 'failed':
      return 'Tummy ache';
  }
}

/** Puts an amount of data in everyday terms. Rough figures: 3 GB per hour of HD video, 3 MB per photo. */
export function funFact(bytes: number): string | null {
  const gb = bytes / BYTES_PER_GB;
  if (gb < 0.1) return null;
  if (gb < 3) return `About ${Math.round((gb * 1000) / 3).toLocaleString('en')} photos' worth`;
  const hours = Math.round(gb / 3);
  return `About ${hours} ${hours === 1 ? 'hour' : 'hours'} of HD video`;
}
