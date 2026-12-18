import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
import { getReadAloud } from '../utils/readAloudNative';
import { playServerSpeech, type ServerSpeech } from '../utils/serverSpeech';
import { speakableText, speechLanguage } from '../utils/speech';

interface SpeakOptions {
  /**
   * Called once the text has been read to the end, or when the phone could not read it (the text is
   * on screen either way). Not called when reading was stopped: by `stop`, a new `speak`, or leaving
   * the screen.
   */
  onFinish?: () => void;
}

/** Why Bangla could not be read aloud: the voice is not downloaded, or no engine on the phone has one. */
export type MissingVoice = 'missingData' | 'unsupported';

/** A little slower than normal: most people using this are older. */
const RATE = 0.9;

/** Utterance ids for the native module, unique across every screen using this hook. */
let seq = 0;

/**
 * Reads text aloud with the phone's text-to-speech, in Bangla or English by the text's own script.
 * Best effort: the text is always on screen too. Only one thing is read at a time, and reading stops
 * when the screen closes.
 *
 * Bangla goes through modules/read-aloud, which uses Google's text-to-speech when the phone's default
 * engine has no Bangla (Samsung's, for one: expo-speech then read Bangla as silence). When the phone
 * has no Bangla voice at all, the audio is made on our server (src/utils/serverSpeech.ts). Only when
 * that fails too (no internet, no key on the server) does `missingVoice` say why, so the screen can
 * offer `installVoice`. English stays on expo-speech.
 */
export function useReadAloud() {
  const [speaking, setSpeaking] = useState(false);
  const [missingVoice, setMissingVoice] = useState<MissingVoice | null>(null);
  /** Bumped on every speak and stop, so callbacks from an earlier utterance are ignored. */
  const current = useRef(0);
  /** The native utterance being read, and what to do when it ends. */
  const pending = useRef<{ id: string; end: (failed?: MissingVoice) => void } | null>(null);
  /** Server audio being played. */
  const server = useRef<ServerSpeech | null>(null);

  useEffect(() => {
    const native = getReadAloud();
    if (!native) return;
    const subs = [
      native.addListener('onDone', (e) => {
        if (pending.current?.id === e.id) pending.current.end();
      }),
      native.addListener('onError', (e) => {
        if (pending.current?.id !== e.id) return;
        const why = e.reason === 'missingData' || e.reason === 'unsupported' ? e.reason : undefined;
        pending.current.end(why);
      }),
      native.addListener('onStopped', (e) => {
        if (pending.current?.id !== e.id) return;
        pending.current = null;
        setSpeaking(false);
      }),
    ];
    return () => subs.forEach((s) => s.remove());
  }, []);

  const stopAll = useCallback(() => {
    pending.current = null;
    server.current?.stop();
    server.current = null;
    void Speech.stop().catch(() => undefined);
    void getReadAloud()
      ?.stop()
      .catch(() => undefined);
  }, []);

  const stop = useCallback(() => {
    current.current += 1;
    setSpeaking(false);
    stopAll();
  }, [stopAll]);

  const speak = useCallback(
    (text: string, opts: SpeakOptions = {}) => {
      const s = speakableText(text);
      current.current += 1;
      const id = current.current;
      const lang = speechLanguage(s);
      const native = lang === 'bn' ? getReadAloud() : null;
      // The native module stops whatever it was reading itself; stopping it here as well could land
      // after the new speak and cut it off.
      pending.current = null;
      server.current?.stop();
      server.current = null;
      void Speech.stop().catch(() => undefined);
      if (!native) {
        void getReadAloud()
          ?.stop()
          .catch(() => undefined);
      }
      if (!s) {
        setSpeaking(false);
        return;
      }
      const mine = () => id === current.current;
      const finish = () => {
        if (!mine()) return;
        setSpeaking(false);
        opts.onFinish?.();
      };
      setSpeaking(true);

      /** The phone has no voice for this: play audio made on the server, else say why it is silent. */
      const viaServer = async (why: MissingVoice) => {
        try {
          const h = await playServerSpeech(s, lang, mine, () => {
            server.current = null;
            finish();
          });
          if (h && mine()) {
            server.current = h;
            setMissingVoice(null);
          } else h?.stop();
        } catch {
          if (mine()) setMissingVoice(why);
          finish();
        }
      };

      if (native) {
        const nid = `ra-${++seq}`;
        pending.current = {
          id: nid,
          end: (failed) => {
            pending.current = null;
            if (failed) return void viaServer(failed);
            if (mine()) setMissingVoice(null);
            finish();
          },
        };
        native.speak(nid, s, 'bn', RATE).catch(() => {
          if (pending.current?.id === nid) pending.current.end();
        });
        return;
      }

      const viaExpo = () => {
        try {
          Speech.speak(s, {
            language: lang,
            rate: RATE,
            onDone: finish,
            onError: finish,
            onStopped: () => {
              if (mine()) setSpeaking(false);
            },
          });
        } catch {
          finish();
        }
      };

      // Builds without the native module: expo-speech, on the default engine. When that has no Bangla
      // voice it would read in silence, so use the server instead.
      if (lang === 'bn') {
        void Speech.getAvailableVoicesAsync()
          .then((voices) => voices.some((v) => v.language.toLowerCase().startsWith('bn')))
          .catch(() => true)
          .then((hasBangla) => {
            if (!mine()) return;
            if (hasBangla) viaExpo();
            else void viaServer('unsupported');
          });
        return;
      }
      viaExpo();
    },
    [],
  );

  /** Opens where the Bangla voice can be got: Google's voice download, or the Play Store for it. */
  const installVoice = useCallback(() => {
    const why = missingVoice;
    setMissingVoice(null); // asked again the next time Bangla cannot be read
    const native = getReadAloud();
    if (why === 'missingData' && native?.installVoiceData()) return;
    void Linking.openURL('market://details?id=com.google.android.tts').catch(() =>
      Linking.sendIntent('com.android.settings.TTS_SETTINGS').catch(() => undefined),
    );
  }, [missingVoice]);

  // Leaving the screen stops reading.
  useEffect(
    () => () => {
      current.current += 1;
      stopAll();
    },
    [stopAll],
  );

  return { speak, stop, speaking, missingVoice, installVoice };
}
