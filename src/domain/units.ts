/** Carriers count in decimal gigabytes. */
export const BYTES_PER_GB = 1_000_000_000;

export const gbToBytes = (gb: number) => Math.round(gb * BYTES_PER_GB);
export const mbpsToBytesPerSecond = (mbps: number) => (mbps * 1_000_000) / 8;
export const bytesPerSecondToMbps = (bytes: number) => (bytes * 8) / 1_000_000;

export function formatBytes(bytes: number): string {
  if (bytes >= BYTES_PER_GB) return `${(bytes / BYTES_PER_GB).toFixed(bytes >= 100 * BYTES_PER_GB ? 0 : 1)} GB`;
  return `${Math.round(bytes / 1_000_000)} MB`;
}

export function formatSpeed(bytesPerSecond: number): string {
  const mbps = bytesPerSecondToMbps(bytesPerSecond);
  return `${mbps >= 10 ? Math.round(mbps) : mbps.toFixed(1)} Mbps`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds)) return 'unknown';
  if (seconds < 60) return 'under a minute';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}
