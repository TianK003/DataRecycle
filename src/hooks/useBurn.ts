import { useEffect, useState } from 'react';
import { PermissionsAndroid, Platform } from 'react-native';
import BurnEngine, { type BurnStatus, type SpeedResult } from '../../modules/burn-engine';
import { describeReason } from '../domain/messages';
import { makePlan, type Plan } from '../domain/plan';
import type { Settings } from '../domain/settings';
import { gbToBytes } from '../domain/units';

const CONNECTIONS = 4;

/** Connects the screens to the native engine. */
export function useBurn(settings: Settings) {
  const [status, setStatus] = useState<BurnStatus>(() => BurnEngine.getStatus());
  const [speed, setSpeed] = useState<SpeedResult | null>(null);
  const [measuring, setMeasuring] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const subscription = BurnEngine.addListener('onStatus', setStatus);
    return () => subscription.remove();
  }, []);

  const plan: Plan | null = speed ? makePlan(settings, speed.bytesPerSecond, speed.usedBytes) : null;

  async function measure() {
    setError(null);
    setMeasuring(true);
    try {
      setSpeed(await BurnEngine.measureSpeed(settings.sourceUrl, gbToBytes(settings.targetGb)));
    } catch (e) {
      setError(describeReason((e as { code?: string }).code ?? null));
    } finally {
      setMeasuring(false);
    }
  }

  async function launch(action: () => void) {
    setError(null);
    if (Platform.OS === 'android' && Platform.Version >= 33) {
      // The run works without it, but then there is no progress notification.
      await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    }
    try {
      action();
    } catch {
      setError(describeReason(null));
    }
  }

  const start = () =>
    launch(() => {
      if (!plan || !speed) return;
      BurnEngine.start({
        sourceUrl: settings.sourceUrl,
        targetBytes: plan.targetBytes,
        maxBytesPerSecond: plan.limitBytesPerSecond,
        connections: CONNECTIONS,
        initialBytes: speed.usedBytes,
      });
      // The speed test now belongs to this run. The next run starts with a fresh test.
      setSpeed(null);
    });

  const resume = () => launch(() => BurnEngine.resume(settings.sourceUrl));

  return {
    status,
    plan,
    speed,
    measuring,
    error,
    measure,
    start,
    resume,
    stop: () => BurnEngine.stop(),
    discard: () => BurnEngine.discard(),
  };
}
