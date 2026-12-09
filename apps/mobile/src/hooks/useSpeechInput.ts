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
const BIAS_WORDS = [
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

/** Errors that mean this phone's recogniser cannot do Bangla at all: use the server from now on. */
const UNUSABLE: ExpoSpeechRecognitionErrorCode[] = [
  'language-not-supported',
  'service-not-allowed',
];

/** Set once the phone's recogniser has failed for good; lasts until the app restarts. */
let deviceUnusable = false;

function deviceRecognizerAvailable(): boolean {
  if (deviceUnusable) return false;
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
 * Bangla voice input for the symptom journal and the voice question screen.
 *
 * First choice is the phone's own speech recogniser (Google's on Android) in bn-BD: much more accurate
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

  const mode = useRef<'device' | 'server' | null>(null);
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

  const finishDevice = useCallback(() => {
    if (mode.current !== 'device') return;
    mode.current = null;
    setListening(false);
    setInterim('');
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    const text = join(...finals.current, partial.current);
    finals.current = [];
    partial.current = '';
    if (text) callbacks.current.onText(text);
    else if (!reported.current) callbacks.current.onError({ kind: 'noSpeech' });
  }, []);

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
    if (UNUSABLE.includes(e.error)) deviceUnusable = true;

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
    // Any other failure before a word was heard: carry on with the recorder and the server, so the
    // person just keeps talking.
    if (!heardAnything.current) {
      mode.current = null;
      setInterim('');
      void startServer().then((r) => {
        if (r !== 'ok') {
          setListening(false);
          callbacks.current.onError({ kind: 'failed' });
        }
      });
      return;
    }
    reported.current = true;
  });

  // Leaving the screen mid-recording stops the microphone.
  useEffect(
    () => () => {
      if (mode.current === 'device') {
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
    [recordStop],
  );

  const start = useCallback(async (): Promise<StartResult> => {
    if (mode.current) return 'ok';
    if (!deviceRecognizerAvailable()) return startServer();
    try {
      const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!perm.granted) return perm.canAskAgain === false ? 'blocked' : 'denied';
      finals.current = [];
      partial.current = '';
      heardAnything.current = false;
      reported.current = false;
      setInterim('');
      mode.current = 'device';
      setListening(true);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      ExpoSpeechRecognitionModule.start({
        lang: 'bn-BD',
        interimResults: true,
        maxAlternatives: 1,
        continuous: CONTINUOUS,
        contextualStrings: BIAS_WORDS,
        androidIntentOptions: {
          EXTRA_LANGUAGE_MODEL: 'free_form',
          // Older people pause mid-sentence: do not end the recording on a short silence.
          EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 4000,
        },
      });
      return 'ok';
    } catch {
      mode.current = null;
      setListening(false);
      deviceUnusable = true;
      return startServer();
    }
  }, [startServer]);

  const stop = useCallback(async () => {
    if (mode.current === 'device') {
      // The recogniser sends its last result, then 'end', which hands the text over.
      ExpoSpeechRecognitionModule.stop();
      return;
    }
    if (mode.current !== 'server') return;
    mode.current = null;
    setListening(false);
    setTranscribing(true);
    try {
      const file = await recordStop();
      if (!file) return callbacks.current.onError({ kind: 'failed' });
      const r = await api.voice.transcribe(file);
      if (r.transcript.trim()) callbacks.current.onText(r.transcript.trim());
      else callbacks.current.onError({ kind: 'noSpeech' });
    } catch (e) {
      callbacks.current.onError({ kind: 'failed', cause: e });
    } finally {
      setTranscribing(false);
    }
  }, [recordStop]);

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
