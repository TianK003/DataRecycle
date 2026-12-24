import { useEffect, useRef, useState } from 'react';
import { PermissionsAndroid, Platform } from 'react-native';
import BurnEngine, { type BurnStatus, type NetworkKind } from '../../modules/burn-engine';
import { describeReason, describeTestError } from '../domain/messages';
import { makePlan, type Plan, speedLimit } from '../domain/plan';
import type { Settings } from '../domain/settings';
import { gbToBytes } from '../domain/units';

const CONNECTIONS = 4;
const NO_TESTS: Record<NetworkKind, number> = { mobile: 0, wifi: 0 };

/** Connects the screens to the native engine. */
export function useBurn(settings: Settings) {
  const [status, setStatus] = useState<BurnStatus>(() => BurnEngine.getStatus());
  const [measured, setMeasured] = useState<{
    sourceUrl: string;
    network: NetworkKind;
    bytesPerSecond: number;
  } | null>(null);
  /** Data used by speed tests since the last run started or was discarded. It counts towards the next run
   *  on the same network. */
  const [tests, setTests] = useState(NO_TESTS);
  const testBytes = tests[settings.network];
  const [measuring, setMeasuring] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  // State is too slow to stop a double tap, so this is checked as well.
  const launching = useRef(false);

  useEffect(() => {
    const subscription = BurnEngine.addListener('onStatus', setStatus);
    return () => subscription.remove();
  }, []);

  // A speed measured for another source or network says nothing about this one.
  const speed =
    measured?.sourceUrl === settings.sourceUrl && measured.network === settings.network ? measured : null;
  const plan: Plan | null = speed ? makePlan(settings, speed.bytesPerSecond, testBytes) : null;

  /** Speed tests on the other network stay, since they still count towards a run there. */
  function forgetTests(network: NetworkKind) {
    setMeasured((last) => (last?.network === network ? null : last));
    setTests((used) => ({ ...used, [network]: 0 }));
  }

  async function measure() {
    setError(null);
    setMeasuring(true);
    const { sourceUrl, network } = settings;
    try {
      const result = await BurnEngine.measureSpeed(sourceUrl, gbToBytes(settings.targetGb), network);
      setMeasured({ sourceUrl, network, bytesPerSecond: result.bytesPerSecond });
      setTests((used) => ({ ...used, [network]: used[network] + result.usedBytes }));
    } catch (e) {
      setError(describeTestError((e as { code?: string }).code ?? null));
    } finally {
      setMeasuring(false);
    }
  }

  async function launch(action: () => void) {
    if (launching.current) return;
    launching.current = true;
    setStarting(true);
    setError(null);
    try {
      if (Platform.OS === 'android' && Platform.Version >= 33) {
        // The run works without it, but then there is no progress notification.
        await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(() => {});
      }
      action();
      // Do not wait for the first report to show what happened.
      setStatus(BurnEngine.getStatus());
    } catch {
      setError(describeReason(null));
    } finally {
      launching.current = false;
      setStarting(false);
    }
  }

  /** Works without a speed test too. */
  const start = () =>
    launch(() => {
      BurnEngine.start({
        sourceUrl: settings.sourceUrl,
        targetBytes: gbToBytes(settings.targetGb),
        maxBytesPerSecond: speedLimit(settings, speed?.bytesPerSecond ?? null),
        connections: CONNECTIONS,
        initialBytes: testBytes,
        network: settings.network,
      });
      // The speed tests now belong to this run. The next run starts with a fresh one.
      forgetTests(settings.network);
    });

  const resume = () => launch(() => BurnEngine.resume(settings.sourceUrl));

  return {
    status,
    plan,
    speed,
    testBytes,
    measuring,
    starting,
    error,
    clearError: () => setError(null),
    measure,
    start,
    resume,
    stop: () => BurnEngine.stop(),
    discard: () => {
      BurnEngine.discard();
      forgetTests(status.network);
    },
  };
}
