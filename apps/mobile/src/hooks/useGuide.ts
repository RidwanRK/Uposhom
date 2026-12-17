import { router, useIsFocused } from 'expo-router';
import { useEffect } from 'react';
import { mainGuideFor, type GuideId } from '../data/guides';
import { useSession } from '../store/session';
import { canStart, useTour } from '../store/tour';

/** Lets the screen finish sliding in before the first card. */
const START_DELAY = 500;

function useAutoStart(guide: GuideId, ready: boolean): boolean {
  const focused = useIsFocused();
  const account = useSession((s) => s.user?.id);
  const can = useTour((s) => canStart(s, guide, account));
  useEffect(() => {
    if (!focused || !ready || !can || !account) return;
    const id = setTimeout(() => {
      // Two guides can wait on one screen: the first to start wins, the other takes its turn after.
      if (canStart(useTour.getState(), guide, account)) useTour.getState().start(guide, account);
    }, START_DELAY);
    return () => clearTimeout(id);
  }, [focused, ready, can, account, guide]);
  return focused;
}

/**
 * A screen's own button guide: opens by itself the first time the screen does, once `ready` (its
 * buttons are there). Leaving the screen ends it, and it is offered again next time.
 */
export function useGuide(guide: GuideId, ready = true): void {
  const focused = useAutoStart(guide, ready);
  useEffect(() => {
    if (!focused) return;
    return () => {
      const { active, interrupt } = useTour.getState();
      if (active?.guide === guide) interrupt();
    };
  }, [focused, guide]);
}

/** The main guide, from the first tab. It walks through the other tabs, so leaving this one is fine. */
export function useMainGuide(ready: boolean): void {
  const role = useSession((s) => s.user?.role);
  useAutoStart(mainGuideFor(role), ready);
}

/** Opens an account's first tab, where its main guide starts and ends. */
export function openFirstTab(): void {
  const pharmacy = useSession.getState().user?.role === 'PHARMACY_OWNER';
  const home = pharmacy ? '/(pharmacy)/dashboard' : '/(tabs)';
  // From a screen on top of the tabs (Settings), go back down to them rather than open a second set.
  if (router.canDismiss()) router.dismissTo(home);
  else router.navigate(home);
}

/** "How to use the app": the whole guide from the start, and every screen's own guide once more. */
export function replayGuide(): void {
  const account = useSession.getState().user?.id;
  if (!account) return;
  useTour.getState().replay(account);
  openFirstTab();
}
