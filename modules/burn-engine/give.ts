import { NativeModule, requireNativeModule } from 'expo';
import type { NetworkKind } from './index';

/** What data is given to. One cause is active at a time. */
export type Cause = 'relay' | 'science' | 'library';

/** `ready` means on, but nobody needs help right now. */
export type GivePhase = 'off' | 'giving' | 'ready' | 'resting';

/** Why Loop rests. It carries on by itself, except after `restarted`. */
export type RestReason =
  | 'restarted'
  | 'burning'
  | 'country'
  | 'no_network'
  | 'vpn'
  | 'roaming'
  | 'metered_wifi'
  | 'data_saver'
  | 'network_off'
  | 'allowance_used'
  | 'too_hot'
  | 'battery_low'
  | 'not_charging'
  | 'unavailable';

export type GiveOptions = {
  cause: Cause;
  /** Allowance a month. 0 means off. */
  mobileBytes: number;
  wifiBytes: number;
  /** The day of the month, 1 to 31, on which the allowances start again. */
  renewalDay: number;
  onlyCharging: boolean;
  /** Storage that the library may use. */
  shelfBytes: number;
};

export type GiveStatus = {
  phase: GivePhase;
  cause: Cause | null;
  reason: RestReason | null;
  /** The network that the phone is using. */
  network: NetworkKind | null;
  bytesPerSecond: number;
  /** Given this month. */
  mobileUsed: number;
  wifiUsed: number;
  helpingNow: number;
  /** When the next science test is due, in milliseconds since 1970. */
  nextTestAt: number | null;
};

/** Everything ever given. */
export type GiveStats = {
  mobileBytes: number;
  wifiBytes: number;
  peopleHelped: number;
  testsDone: number;
  libraryDownloaded: number;
  libraryUploaded: number;
};

declare class GiveEngineModule extends NativeModule<{ onGiveStatus: (status: GiveStatus) => void }> {
  getStatus(): GiveStatus;
  /** The latest choices, also while Give mode is off. null before the first start. */
  getOptions(): GiveOptions | null;
  getStats(): GiveStats;
  /** Keeps new choices without starting anything. While Give mode is on, use `start` instead. */
  saveOptions(options: GiveOptions): void;
  /** Starts, or carries on with new options. Throws when the cause has not been agreed to. */
  start(options: GiveOptions): void;
  stop(): void;
  /** Carries on after a phone restart. */
  resume(): void;
  agree(cause: Cause): void;
  getAgreements(): Cause[];
  /** Whether relaying is safe in the countries of the SIM and the network. */
  relayCountry(): 'ok' | 'warn' | 'off';
  /** Storage that the library uses now. */
  libraryBytes(): number;
  deleteLibrary(): Promise<void>;
  isBatteryExempt(): boolean;
  /** Opens Android's question about running in the background. */
  askBatteryExemption(): void;
}

export default requireNativeModule<GiveEngineModule>('GiveEngine');
