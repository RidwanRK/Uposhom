import * as Haptics from 'expo-haptics';
import {
  ExpoSpeechRecognitionModule,
  type ExpoSpeechRecognitionErrorCode,
  useSpeechRecognitionEvent,
} from 'expo-speech-recognition';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { api } from '../api/endpoints';
import type { TFn } from '../i18n';
import { getLang, type Lang } from '../i18n/lang';
import { errorMessage } from '../utils/errors';
import { type StartResult, useVoiceRecorder } from './useVoiceRecorder';

export type { StartResult };

export type SpeechInputError =
  /** Nothing was heard. */
  | { kind: 'noSpeech' }
  /** The phone's recogniser needs the internet and could not reach it. */
  | { kind: 'network' }
  /** Recording or transcription failed; `cause` is the API error when there is one. */
  | { kind: 'failed'; cause?: unknown };

interface Options {
  /** The words heard, once the person stops. Appended to the text box by the screen. */
  onText: (text: string) => void;
  onError: (err: SpeechInputError) => void;
}

/** What to show when the microphone could not start; `null` when it did. */
export function micStartMessage(r: StartResult | 'stopped', t: TFn): string | null {
  if (r === 'ok' || r === 'stopped') return null;
  if (r === 'blocked') return t('symptoms.micBlocked');
  if (r === 'denied') return t('symptoms.micDenied');
  return t('common.errorGeneric');
}

/** What to show when listening went wrong. */
export function speechErrorMessage(err: SpeechInputError, t: TFn): string {
  if (err.kind === 'noSpeech') return t('symptoms.noSpeech');
  if (err.kind === 'network') return t('errors.NETWORK');
  return err.cause ? errorMessage(err.cause, t) : t('common.errorGeneric');
}

/** Bangla words the recogniser should prefer (used by Android 13+ recognisers that support it). */
const BIAS_WORDS_BN = [
  'জ্বর',
  'কাশি',
  'কফ',
  'মাথাব্যথা',
  'পেটব্যথা',
  'বমি',
  'পাতলা পায়খানা',
  'শ্বাসকষ্ট',
  'চুলকানি',
  'প্রস্রাব',
  'দুর্বলতা',
  'নাপা',
  'সেকলো',
  'প্যারাসিটামল',
  'প্রেশার',
  'ডায়াবেটিস',
  'ইনসুলিন',
];

/** The same for English, when the app is in English. */
const BIAS_WORDS_EN = [
  'fever',
  'cough',
  'headache',
  'stomach ache',
  'vomiting',
  'diarrhoea',
  'breathless',
  'itching',
  'dizzy',
  'weakness',
  'medicine',
  'next medicine',
  'Napa',
  'Seclo',
  'paracetamol',
  'blood pressure',
  'diabetes',
  'insulin',
];

/**
 * The recogniser's language follows the app's: in English the person speaks English, and a Bangla
 * recogniser writes English speech out in Bangla letters ("নেক্সট মেডিসিন") or hears nothing at all.
 * en-US because every Android recogniser has it, online and offline.
 */
const RECOGNISER: Record<Lang, { lang: string; bias: string[] }> = {
  bn: { lang: 'bn-BD', bias: BIAS_WORDS_BN },
  en: { lang: 'en-US', bias: BIAS_WORDS_EN },
};

/** After stop, how long to wait for the recogniser's 'end' before handing over what was heard. */
const STOP_GRACE_MS = 2500;

/**
 * Errors that are usually momentary: the recogniser still busy with the last session, or the phone's
 * text-to-speech not yet done with the audio (the question was just read aloud). Worth one more try on
 * the phone before falling back to the server.
 */
const TRANSIENT: ExpoSpeechRecognitionErrorCode[] = [
  'busy',
  'client',
  'too-many-requests',
  'audio-capture',
  'unknown',
];
const RETRY_DELAY_MS = 450;

/** Errors that mean this phone's recogniser cannot do the language at all: use the server from now on. */
const UNUSABLE: ExpoSpeechRecognitionErrorCode[] = [
  'language-not-supported',
  'service-not-allowed',
];

/**
 * Languages the phone's recogniser has failed on for good; lasts until the app restarts. Per language:
 * a phone without Bangla may still do English.
 */
const deviceUnusable = new Set<Lang>();

function deviceRecognizerAvailable(lang: Lang): boolean {
  if (deviceUnusable.has(lang)) return false;
  try {
    return ExpoSpeechRecognitionModule.isRecognitionAvailable();
  } catch {
    return false;
  }
}

/** Android 12 and below stop after the first pause; there the person taps again to add more. */
const CONTINUOUS = Platform.OS !== 'android' || (Platform.Version as number) >= 33;

const join = (...parts: string[]) =>
  parts
    .map((p) => p.trim())
    .filter(Boolean)
    .join(' ');

/**
 * Voice input for the symptom journal and the voice question screen, in the app's language.
 *
 * First choice is the phone's own speech recogniser (Google's on Android), in bn-BD or en-US: much more accurate
 * on Bangla than Whisper, free, and the words show live as the person speaks (`interim`). Where the
 * phone has no recogniser, or it cannot do Bangla, it falls back to record-then-transcribe on our
 * server (Groq Whisper), as before. Either way the text lands in an editable box and nothing is sent
 * before the person has seen it.
 */
export function useSpeechInput({ onText, onError }: Options) {
  // start/stop are stable callbacks; the object around them is new on every render.
  const { start: recordStart, stop: recordStop } = useVoiceRecorder();
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  /** The words heard so far in this recording, not yet handed to the screen. */
  const [interim, setInterim] = useState('');

  /** 'retry': the phone's recogniser failed for a moment and is about to be started again. */
  const mode = useRef<'device' | 'retry' | 'server' | null>(null);
  const retried = useRef(false);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The language of the recording in progress. */
  const lang = useRef<Lang>(getLang());
  /** Hands over the text if 'end' never comes after stop (some recognisers stay quiet). */
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finals = useRef<string[]>([]);
  const partial = useRef('');
  const heardAnything = useRef(false);
  const reported = useRef(false);
  const callbacks = useRef({ onText, onError });
  callbacks.current = { onText, onError };

  const startServer = useCallback(async (): Promise<StartResult> => {
    const r = await recordStart();
    if (r === 'ok') {
      mode.current = 'server';
      setListening(true);
    }
    return r;
  }, [recordStart]);

  const clearStopTimer = useCallback(() => {
    if (stopTimer.current) clearTimeout(stopTimer.current);
    stopTimer.current = null;
    if (retryTimer.current) clearTimeout(retryTimer.current);
    retryTimer.current = null;
  }, []);

  /** Starts the phone's recogniser in the language of this recording. Throws if it cannot start. */
  const launchDevice = useCallback(() => {
    const rec = RECOGNISER[lang.current];
    mode.current = 'device';
    ExpoSpeechRecognitionModule.start({
      lang: rec.lang,
      interimResults: true,
      maxAlternatives: 1,
      continuous: CONTINUOUS,
      contextualStrings: rec.bias,
      androidIntentOptions: {
        EXTRA_LANGUAGE_MODEL: 'free_form',
        // Older people pause mid-sentence: do not end the recording on a short silence.
        EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 4000,
      },
    });
  }, []);

  /** The phone's recogniser cannot go on: keep recording with the server, so the person keeps talking. */
  const fallBackToServer = useCallback(() => {
    mode.current = null;
    setInterim('');
    void startServer().then((r) => {
      if (r !== 'ok') {
        setListening(false);
        callbacks.current.onError({ kind: 'failed' });
      }
    });
  }, [startServer]);

  const finishDevice = useCallback(() => {
    // Checked first: the 'end' after an error that is being retried must not cancel the retry.
    if (mode.current !== 'device') return;
    clearStopTimer();
    mode.current = null;
    setListening(false);
    setInterim('');
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    const text = join(...finals.current, partial.current);
    finals.current = [];
    partial.current = '';
    if (text) callbacks.current.onText(text);
    else if (!reported.current) callbacks.current.onError({ kind: 'noSpeech' });
  }, [clearStopTimer]);

  useSpeechRecognitionEvent('result', (e) => {
    if (mode.current !== 'device') return;
    const t = e.results[0]?.transcript?.trim() ?? '';
    if (t) heardAnything.current = true;
    if (e.isFinal) {
      if (t) finals.current.push(t);
      partial.current = '';
    } else {
      partial.current = t;
    }
    setInterim(join(...finals.current, partial.current));
  });

  useSpeechRecognitionEvent('end', finishDevice);

  useSpeechRecognitionEvent('error', (e) => {
    if (mode.current !== 'device' || e.error === 'aborted') return;
    if (UNUSABLE.includes(e.error)) deviceUnusable.add(lang.current);

    if (e.error === 'no-speech' || e.error === 'speech-timeout') {
      reported.current = true;
      if (!heardAnything.current) callbacks.current.onError({ kind: 'noSpeech' });
      return; // 'end' follows and hands over whatever was heard
    }
    if (e.error === 'not-allowed') {
      reported.current = true;
      return callbacks.current.onError({ kind: 'failed' });
    }
    if (e.error === 'network') {
      reported.current = true;
      if (!heardAnything.current) callbacks.current.onError({ kind: 'network' });
      return;
    }
    if (!heardAnything.current) {
      // A momentary failure (often right after the question was read aloud): start the phone's
      // recogniser once more. Before, this went straight to the server recorder: no words showed while
      // the person spoke, and what they said came back as nothing.
      if (TRANSIENT.includes(e.error) && !retried.current) {
        retried.current = true;
        mode.current = 'retry'; // the 'end' that follows this error is ignored
        retryTimer.current = setTimeout(() => {
          retryTimer.current = null;
          if (mode.current !== 'retry') return; // stopped or left meanwhile
          try {
            launchDevice();
          } catch {
            fallBackToServer();
          }
        }, RETRY_DELAY_MS);
        return;
      }
      // Any other failure before a word was heard: carry on with the recorder and the server.
      fallBackToServer();
      return;
    }
    reported.current = true;
  });

  // Leaving the screen mid-recording stops the microphone.
  useEffect(
    () => () => {
      clearStopTimer();
      if (mode.current === 'retry') {
        mode.current = null;
      } else if (mode.current === 'device') {
        mode.current = null;
        try {
          ExpoSpeechRecognitionModule.abort();
        } catch {
          // already stopped
        }
      } else if (mode.current === 'server') {
        mode.current = null;
        void recordStop();
      }
    },
    [recordStop, clearStopTimer],
  );

  const start = useCallback(async (): Promise<StartResult> => {
    if (mode.current) return 'ok';
    lang.current = getLang();
    if (!deviceRecognizerAvailable(lang.current)) return startServer();
    try {
      const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!perm.granted) return perm.canAskAgain === false ? 'blocked' : 'denied';
      finals.current = [];
      partial.current = '';
      heardAnything.current = false;
      reported.current = false;
      retried.current = false;
      setInterim('');
      setListening(true);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      launchDevice();
      return 'ok';
    } catch {
      mode.current = null;
      setListening(false);
      deviceUnusable.add(lang.current);
      return startServer();
    }
  }, [startServer, launchDevice]);

  const stop = useCallback(async () => {
    if (mode.current === 'retry') {
      // Stopped while the recogniser was being restarted: nothing was heard.
      clearStopTimer();
      mode.current = null;
      setListening(false);
      setInterim('');
      callbacks.current.onError({ kind: 'noSpeech' });
      return;
    }
    if (mode.current === 'device') {
      // The recogniser sends its last result, then 'end', which hands the text over. If 'end' never
      // comes, hand over what was heard anyway rather than sit on "Listening..." for ever.
      try {
        ExpoSpeechRecognitionModule.stop();
      } catch {
        // already stopped: finish below
      }
      clearStopTimer();
      stopTimer.current = setTimeout(() => {
        stopTimer.current = null;
        if (mode.current !== 'device') return;
        try {
          ExpoSpeechRecognitionModule.abort();
        } catch {
          // already stopped
        }
        finishDevice();
      }, STOP_GRACE_MS);
      return;
    }
    if (mode.current !== 'server') return;
    mode.current = null;
    setListening(false);
    setTranscribing(true);
    try {
      const file = await recordStop();
      if (!file) return callbacks.current.onError({ kind: 'failed' });
      // The server is told the app's language (Accept-Language), so it transcribes in that language.
      const r = await api.voice.transcribe(file);
      if (r.transcript.trim()) callbacks.current.onText(r.transcript.trim());
      else callbacks.current.onError({ kind: 'noSpeech' });
    } catch (e) {
      callbacks.current.onError({ kind: 'failed', cause: e });
    } finally {
      setTranscribing(false);
    }
  }, [recordStop, finishDevice, clearStopTimer]);

  /** Starts listening, or stops and hands over the text. */
  const toggle = useCallback(async (): Promise<StartResult | 'stopped'> => {
    if (mode.current) {
      await stop();
      return 'stopped';
    }
    return start();
  }, [start, stop]);

  return { listening, transcribing, interim, toggle };
}
