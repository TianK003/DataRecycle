import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** The last answer, so that a new component does not start moving before it has asked. */
let known = false;

/** True when the user has asked their phone for fewer animations. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(known);

  useEffect(() => {
    let mounted = true;
    const update = (value: boolean) => {
      known = value;
      if (mounted) setReduced(value);
    };
    void AccessibilityInfo.isReduceMotionEnabled().then(update);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', update);
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  return reduced;
}
