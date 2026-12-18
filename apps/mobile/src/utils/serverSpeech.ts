import { createAudioPlayer } from 'expo-audio';
import { api } from '../api/endpoints';

/** A server reading in progress. */
export interface ServerSpeech {
  stop: () => void;
}

/** If the audio has not loaded by then, give up rather than look busy for ever. */
const LOAD_TIMEOUT_MS = 10_000;

/** FNV-1a: a short, stable file name for a piece of text. */
function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

/**
 * Reads `text` aloud with audio made on our server (Google Cloud Text-to-Speech), for phones that have
 * no voice for the language. The audio is kept in the app's cache, so a sentence heard before (the
 * opening prompt, a common question) plays at once and offline.
 *
 * Resolves once playing, or null when `isCurrent` turned false meanwhile (stopped, or something newer
 * is being read). Rejects when the audio could not be got: no key on the server, no internet, or the
 * daily limit. `onEnd` is called when it has played to the end, or failed to load.
 */
export async function playServerSpeech(
  text: string,
  lang: 'bn' | 'en',
  isCurrent: () => boolean,
  onEnd: () => void,
): Promise<ServerSpeech | null> {
  const { Directory, File, Paths } = await import('expo-file-system');
  const dir = new Directory(Paths.cache, 'speech');
  dir.create({ intermediates: true, idempotent: true });
  const file = new File(dir, `${lang}-${hash(text)}-${text.length}.mp3`);

  if (!file.exists) {
    const r = await api.speech.synthesize(text, lang);
    if (!isCurrent()) return null;
    try {
      await file.write(r.audio, { encoding: 'base64' });
    } catch (e) {
      if (file.exists) file.delete();
      throw e;
    }
  }
  if (!isCurrent()) return null;

  const player = createAudioPlayer({ uri: file.uri });
  let done = false;
  const finish = (notify: boolean) => {
    if (done) return;
    done = true;
    clearTimeout(guard);
    sub.remove();
    try {
      player.pause();
      player.remove();
    } catch {
      // already released
    }
    if (notify) onEnd();
  };
  const sub = player.addListener('playbackStatusUpdate', (s) => {
    if (s.didJustFinish) finish(true);
  });
  const guard = setTimeout(() => {
    if (!player.isLoaded) {
      // A broken cached file would fail the same way next time.
      if (file.exists) file.delete();
      finish(true);
    }
  }, LOAD_TIMEOUT_MS);
  player.play();
  return { stop: () => finish(false) };
}
