import * as Haptics from 'expo-haptics';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import type { Dose } from '@uposhom/shared';
import { flushTaken, holdTaken, undoTaken, useTakenHold } from '../store/takenHold';
import type { useDoseAction } from './queries';

/**
 * "I took it" with a way back: the dose shows as taken at once, and for a few seconds `undo` opens
 * it again. Only then is the answer sent.
 */
export function useTakeDose(act: ReturnType<typeof useDoseAction>) {
  const held = useTakenHold((s) => s.held);
  // The app may be closed in the background: an answer still waiting for its undo goes now.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') flushTaken();
    });
    return () => sub.remove();
  }, []);
  return {
    take: (...doses: Dose[]) => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => undefined,
      );
      for (const dose of doses) {
        holdTaken(dose.id, () => act.mutateAsync({ dose, body: { action: 'TAKEN' } }));
      }
    },
    undo: undoTaken,
    canUndo: (doseId: string) => !!held[doseId] && !held[doseId].sending,
  };
}
