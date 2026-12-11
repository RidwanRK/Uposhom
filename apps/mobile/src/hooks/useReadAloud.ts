import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState } from 'react';
import { speakableText, speechLanguage } from '../utils/speech';

interface SpeakOptions {
  /**
   * Called once the text has been read to the end, or when the phone could not read it (the text is
   * on screen either way). Not called when reading was stopped: by `stop`, a new `speak`, or leaving
   * the screen.
   */
  onFinish?: () => void;
}

/**
 * Reads text aloud with the phone's text-to-speech (Android: Google TTS), in Bangla or English by the
 * text's own script. Best effort: the text is always on screen too. Only one thing is read at a time,
 * and reading stops when the screen closes.
 */
export function useReadAloud() {
  const [speaking, setSpeaking] = useState(false);
  /** Bumped on every speak and stop, so callbacks from an earlier utterance are ignored. */
  const current = useRef(0);

  const stop = useCallback(() => {
    current.current += 1;
    setSpeaking(false);
    void Speech.stop().catch(() => undefined);
  }, []);

  const speak = useCallback((text: string, opts: SpeakOptions = {}) => {
    const s = speakableText(text);
    current.current += 1;
    const id = current.current;
    void Speech.stop().catch(() => undefined);
    if (!s) return;
    const mine = () => id === current.current;
    const finish = () => {
      if (!mine()) return;
      setSpeaking(false);
      opts.onFinish?.();
    };
    try {
      setSpeaking(true);
      Speech.speak(s, {
        language: speechLanguage(s),
        // A little slower than normal: most people using this are older.
        rate: 0.9,
        onDone: finish,
        onError: finish,
        onStopped: () => {
          if (mine()) setSpeaking(false);
        },
      });
    } catch {
      finish();
    }
  }, []);

  // Leaving the screen stops reading.
  useEffect(
    () => () => {
      current.current += 1;
      void Speech.stop().catch(() => undefined);
    },
    [],
  );

  return { speak, stop, speaking };
}
