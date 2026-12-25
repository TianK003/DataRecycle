import { useEffect, useRef, useState } from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import GiveEngine, { type Cause, type GiveOptions } from '../../modules/burn-engine/give';
import { CAUSES, type Choices, DEFAULT_CHOICES, sameChoices } from '../domain/causes';

const look = () => ({
  status: GiveEngine.getStatus(),
  choices: (GiveEngine.getOptions() ?? DEFAULT_CHOICES) as Choices,
  agreements: GiveEngine.getAgreements(),
  relayCountry: GiveEngine.relayCountry(),
});

/** Starts giving. Even when that is refused, the allowances must not be forgotten. */
function startWith(options: GiveOptions) {
  try {
    GiveEngine.start(options);
  } catch (e) {
    GiveEngine.saveOptions(options);
    throw e;
  }
}

/** Connects the screens to Give mode's engine, which remembers everything. */
export function useGive() {
  const [seen, setSeen] = useState(look);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [batteryQuestion, setBatteryQuestion] = useState(false);
  // State is too slow to stop a double tap, so this is checked as well.
  const launching = useRef(false);
  const { choices, agreements } = seen;

  useEffect(() => {
    const reports = GiveEngine.addListener('onGiveStatus', (next) => setSeen((last) => ({ ...last, status: next })));
    // The network and the country may have changed while nothing was reported.
    const returns = AppState.addEventListener('change', (state) => {
      if (state === 'active') setSeen(look());
    });
    return () => {
      reports.remove();
      returns.remove();
    };
  }, []);

  /** Says whether it worked, and does not wait for the first report to show what happened. */
  function attempt(action: () => void): boolean {
    setError(null);
    try {
      action();
      return true;
    } catch {
      setError('Loop could not start. Try again.');
      return false;
    } finally {
      setSeen(look());
    }
  }

  async function launch(action: () => void): Promise<boolean> {
    if (launching.current) return false;
    launching.current = true;
    setStarting(true);
    if (Platform.OS === 'android' && Platform.Version >= 33) {
      // Giving works without it, but then there is no notification with a Stop button.
      await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(() => {});
    }
    const worked = attempt(action);
    launching.current = false;
    setStarting(false);
    return worked;
  }

  /** Starts a cause that was agreed to before. */
  const start = (cause: Cause) => launch(() => startWith({ ...choices, cause }));

  /** The first start of a cause. */
  const agreeAndStart = (cause: Cause, next: Choices) =>
    launch(() => {
      GiveEngine.agree(cause);
      startWith({ ...next, cause });
      // Android wakes the app for speed tests, but the other two must keep running. Asked once, for the first of them.
      const runsAllDay = (one: Cause) => one !== 'science';
      if (runsAllDay(cause) && !agreements.some(runsAllDay) && !GiveEngine.isBatteryExempt()) setBatteryQuestion(true);
    });

  /** After a phone restart. */
  const carryOn = () => launch(() => GiveEngine.resume());

  function stop() {
    GiveEngine.stop();
    setSeen(look());
  }

  /**
   * Saves new choices, and hands them to the running cause. That may have to start anew, so call this once for all
   * changes. Asks the engine itself what is going on, because giving can also be stopped in the notification.
   */
  function changeChoices(next: Choices) {
    if (sameChoices(next, choices)) return;
    const { phase, reason, cause } = GiveEngine.getStatus();
    // After a phone restart nothing is given until the user says so.
    if (phase !== 'off' && reason !== 'restarted' && cause) attempt(() => startWith({ ...next, cause }));
    // Before the first start there is no cause yet, and while giving is off it does not matter.
    else attempt(() => GiveEngine.saveOptions({ ...next, cause: cause ?? GiveEngine.getOptions()?.cause ?? CAUSES[0] }));
  }

  return {
    ...seen,
    starting,
    error,
    clearError: () => setError(null),
    start,
    agreeAndStart,
    carryOn,
    stop,
    changeChoices,
    batteryQuestion,
    answerBatteryQuestion: (allow: boolean) => {
      setBatteryQuestion(false);
      if (allow) GiveEngine.askBatteryExemption();
    },
    libraryBytes: () => GiveEngine.libraryBytes(),
    deleteLibrary: () => GiveEngine.deleteLibrary(),
  };
}

export type Give = ReturnType<typeof useGive>;
