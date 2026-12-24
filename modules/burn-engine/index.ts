import { NativeModule, requireNativeModule } from 'expo';

export type Phase = 'idle' | 'running' | 'waiting' | 'done' | 'stopped' | 'failed';

/** The network a run uses. It never uses the other one. */
export type NetworkKind = 'mobile' | 'wifi';

export type Reason =
  | 'no_mobile_data'
  | 'no_wifi'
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
  network: NetworkKind;
};

export type StartOptions = {
  sourceUrl: string;
  targetBytes: number;
  /** null means no speed limit. */
  maxBytesPerSecond: number | null;
  connections: number;
  /** Bytes already used towards the target. */
  initialBytes: number;
  network: NetworkKind;
};

export type SpeedResult = { bytesPerSecond: number; usedBytes: number };

/** Everything used so far, over all runs and speed tests. */
export type Stats = {
  mobileBytes: number;
  wifiBytes: number;
  runs: number;
  /** Time spent downloading, without pauses. */
  activeSeconds: number;
  biggestRunBytes: number;
};

declare class BurnEngineModule extends NativeModule<{ onStatus: (status: BurnStatus) => void }> {
  getStatus(): BurnStatus;
  start(options: StartOptions): void;
  /**
   * Continues the latest unfinished run from the given source link. The network, target, speed limit, connections and
   * used bytes stay as they were. A phone restart forgets the run.
   */
  resume(sourceUrl: string): void;
  /** Stops the run but keeps it, so it can be continued. */
  stop(): void;
  /** Forgets the latest run, ready for a new one. */
  discard(): void;
  /** Always rejects with a Reason as the error code. */
  measureSpeed(sourceUrl: string, maxBytes: number, network: NetworkKind): Promise<SpeedResult>;
  getStats(): Stats;
  /** After a phone restart, only the source link is left. */
  loadSettings(): string | null;
  saveSettings(json: string): void;
}

export default requireNativeModule<BurnEngineModule>('BurnEngine');
