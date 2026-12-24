import { NativeModule, requireNativeModule } from 'expo';

export type Phase = 'idle' | 'running' | 'waiting' | 'done' | 'stopped' | 'failed';

export type Reason =
  | 'no_mobile_data'
  | 'too_hot'
  | 'battery_low'
  | 'not_a_source'
  | 'source_rejected'
  | 'source_unreachable'
  | 'stopped_by_user'
  | 'stopped_by_system';

export type BurnStatus = {
  phase: Phase;
  usedBytes: number;
  targetBytes: number;
  bytesPerSecond: number;
  reason: Reason | null;
};

export type StartOptions = {
  sourceUrl: string;
  targetBytes: number;
  /** null means no speed limit. */
  maxBytesPerSecond: number | null;
  connections: number;
  /** Bytes already used towards the target. */
  initialBytes: number;
};

export type SpeedResult = { bytesPerSecond: number; usedBytes: number };

declare class BurnEngineModule extends NativeModule<{ onStatus: (status: BurnStatus) => void }> {
  getStatus(): BurnStatus;
  start(options: StartOptions): void;
  /**
   * Continues the latest unfinished run from the given source link. The target, speed limit, connections and used
   * bytes stay as they were.
   */
  resume(sourceUrl: string): void;
  /** Stops the run but keeps it, so it can be continued. */
  stop(): void;
  /** Forgets the latest run, ready for a new one. */
  discard(): void;
  /** Always rejects with a Reason as the error code. */
  measureSpeed(sourceUrl: string, maxBytes: number): Promise<SpeedResult>;
  loadSettings(): string | null;
  saveSettings(json: string): void;
}

export default requireNativeModule<BurnEngineModule>('BurnEngine');
