import { useEffect, useRef, useState } from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import GiveEngine, { type Cause } from '../../modules/burn-engine/give';
import { type Choices, DEFAULT_CHOICES, sameChoices } from '../domain/causes';

/** The house changes shape when giving starts or stops, so a second tap would land on something else. */
const AFTER_CHANGE_MS = 800;

const look = () => ({
  status: GiveEngine.getStatus(),
  agreements: GiveEngine.getAgreements(),
  relayCountry: GiveEngine.relayCountry(),
});

/** Connects the screens to Give mode's engine. */
export function useGive() {
  const [seen, setSeen] = useState(look);
  /** The engine only learns about new choices when giving starts, so they are kept here until then. */
  const [choices, setChoices] = useState<Choices>(() => GiveEngine.getOptions() ?? DEFAULT_CHOICES);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [batteryQuestion, setBatteryQuestion] = useState(false);
  // State is too slow to stop a double tap, so this is checked as well.
  const launching = useRef(false);
  const changedAt = useRef(0);
  const { status, agreements } = seen;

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

  /** Resolves to whether it worked. */
  async function launch(action: () => void): Promise<boolean> {
    if (launching.current) return false;
    launching.current = true;
    setStarting(true);
    setError(null);
    try {
      if (Platform.OS === 'android' && Platform.Version >= 33) {
        // Giving works without it, but then there is no notification with a Stop button.
        await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(() => {});
      }
      action();
      return true;
    } catch {
      setError('Loop could not start. Try again.');
      return false;
    } finally {
      // Do not wait for the first report to show what happened.
      setSeen(look());
      changedAt.current = Date.now();
      launching.current = false;
      setStarting(false);
    }
  }

  /** Starts a cause that was agreed to before. */
  const start = (cause: Cause) => launch(() => GiveEngine.start({ ...choices, cause }));

  /** The first start of a cause. */
  const agreeAndStart = (cause: Cause, next: Choices) =>
    launch(() => {
      GiveEngine.agree(cause);
      GiveEngine.start({ ...next, cause });
      setChoices(next);
      // Android wakes the app for speed tests, but the other two must keep running. Asked once, for the first of them.
      const runsAllDay = (one: Cause) => one !== 'science';
      if (runsAllDay(cause) && !agreements.some(runsAllDay) && !GiveEngine.isBatteryExempt()) setBatteryQuestion(true);
    });

  /** After a phone restart. */
  const carryOn = () =>
    launch(() => {
      const saved = GiveEngine.getOptions();
      if (status.cause && saved && !sameChoices(saved, choices)) GiveEngine.start({ ...choices, cause: status.cause });
      else GiveEngine.resume();
    });

  function stop() {
    GiveEngine.stop();
    setSeen(look());
    changedAt.current = Date.now();
  }

  /** While Loop gives, this starts the cause anew, so call it once for all changes. */
  function changeChoices(next: Choices) {
    if (sameChoices(next, choices)) return;
    const { phase, reason, cause } = status;
    // After a phone restart nothing is given until the user says so.
    if (phase === 'off' || reason === 'restarted' || !cause) return setChoices(next);
    void launch(() => {
      GiveEngine.start({ ...next, cause });
      setChoices(next);
    });
  }

  return {
    ...seen,
    choices,
    starting,
    error,
    clearError: () => setError(null),
    /** False for a moment after giving started or stopped. */
    isSettled: () => Date.now() - changedAt.current > AFTER_CHANGE_MS,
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
