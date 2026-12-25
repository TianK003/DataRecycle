import { useLayoutEffect } from 'react';

/** Longer than a double tap takes. */
const CALM_MS = 600;

/** Not the time of day, because that can be set back. */
let changedAt = -Infinity;
const note = () => {
  changedAt = performance.now();
};

/** Notes a change of screen: when this mounts, when `what` changes and when it is gone. */
export function useScreenChange(what?: string) {
  useLayoutEffect(() => {
    note();
    return note;
  }, [what]);
}

/**
 * True right after a change of screen, when the second half of a double tap would land on whatever has taken the place of
 * the button. The outermost View takes such touches, before any button gets them, and does nothing with them.
 */
export const isTooSoon = () => performance.now() - changedAt < CALM_MS;
