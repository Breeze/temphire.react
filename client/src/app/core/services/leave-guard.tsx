import { useEffect, useRef } from 'react';
import { useBlocker } from 'react-router';

/** Asks whether the active screen may be left; resolves `false` to stay. */
export type CanLeave = () => Promise<boolean>;

/**
 * The active screen's "may I leave?" question, so that the shell can ask it before signing out.
 *
 * New in the React port.  Angular put the question on the route (`canDeactivate`), and the shell's
 * Logout navigated to Home first and only signed out if the navigation succeeded - the router
 * answered `false` when the screen said stay.  React Router has no route-level guard for leaving;
 * a component blocks navigation itself with `useBlocker` (see `useLeaveGuard`), and a navigation
 * does not report whether it was blocked.  So the screen also files its question here, and the
 * shell's Logout asks it directly (`confirmLeave`).
 *
 * A plain module variable, not a store or a context: nothing renders from it, it is only called.
 * (It was a context provider wrapping the shell before.)
 */
let current: CanLeave | null = null;

/** Files `canLeave` as the active screen's question; returns the function that withdraws it. */
function register(canLeave: CanLeave): () => void {
  current = canLeave;
  return () => {
    // Only its own: a screen that unmounts late must not withdraw a newer screen's question.
    if (current === canLeave) {
      current = null;
    }
  };
}

/** Asks the active screen whether it may be left; true when no screen has a question. */
export function confirmLeave(): Promise<boolean> {
  return current ? current() : Promise.resolve(true);
}

/**
 * Port of the Angular client's `pendingChangesGuard` / `CanComponentDeactivate`: while `ask` is
 * true, navigating to another page first calls `canLeave`, and stays put if it resolves `false`.
 * Changing only the query string - a link from Quinn to another person - is not leaving.
 */
export function useLeaveGuard(ask: boolean, canLeave: CanLeave): void {
  // The latest `canLeave`, in a ref.  A function made during render is new on every render, so
  // listing it as a dependency would re-run the effects below on every keystroke.  A ref is a box
  // that outlives renders; updating it after each render keeps it current without re-running them.
  const latest = useRef(canLeave);
  useEffect(() => {
    latest.current = canLeave;
  });

  // Navigation is guarded by the blocker below.  Logout can't rely on it: `navigate()` doesn't say
  // whether a blocker stopped it.  So the question is also filed for the shell to ask directly
  // (`confirmLeave`), and withdrawn on unmount.
  useEffect(() => register(() => latest.current()), []);

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => ask && currentLocation.pathname !== nextLocation.pathname,
  );

  // When a navigation is blocked, ask, then let it go on or cancel it.  The `asking` ref stops a
  // second dialog if the component renders again while the first is open.
  const asking = useRef(false);
  useEffect(() => {
    if (blocker.state !== 'blocked' || asking.current) {
      return;
    }

    asking.current = true;
    void latest.current().then((mayLeave) => {
      asking.current = false;
      if (mayLeave) {
        blocker.proceed();
      } else {
        blocker.reset();
      }
    });
  }, [blocker]);
}

