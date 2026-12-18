import { useState } from 'react';
import { View } from 'react-native';
import { ApiError } from '../src/api/client';
import { api } from '../src/api/endpoints';
import { Button } from '../src/components/Button';
import { Card } from '../src/components/Card';
import { Chip } from '../src/components/Chip';
import { Header } from '../src/components/Header';
import { MicOrb } from '../src/components/MicOrb';
import { Banner } from '../src/components/Misc';
import { Screen } from '../src/components/Screen';
import { Text } from '../src/components/Text';
import { TextField } from '../src/components/TextField';
import { TourTarget } from '../src/components/TourTarget';
import { useGuide } from '../src/hooks/useGuide';
import { useActiveProfile } from '../src/hooks/queries';
import { useReadAloud } from '../src/hooks/useReadAloud';
import { micStartMessage, speechErrorMessage, useSpeechInput } from '../src/hooks/useSpeechInput';
import { useT } from '../src/i18n';
import { errorMessage } from '../src/utils/errors';
import { answerScheduleQuestion } from '../src/utils/scheduleAnswer';
import { openAppSettings } from '../src/utils/permissions';

type Phase = 'idle' | 'ask' | 'asking' | 'answer';

/**
 * Screen 9: voice schedule query. Speak (the phone's Bangla recogniser, words shown live, or the server
 * when the phone has none), then the editable transcript, then the answer.
 * Nothing is acted on before the person sees the transcript. A voice query is read-only: it never marks a
 * dose or changes a schedule. The answer is read aloud with Android text-to-speech.
 */
export default function Voice() {
  const t = useT();
  const { profile } = useActiveProfile();
  const [phase, setPhase] = useState<Phase>('idle');
  const [text, setText] = useState('');
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [micBlocked, setMicBlocked] = useState(false);
  const speech = useSpeechInput({
    onText: (heard) => {
      setText((prev) => (prev.trim() ? `${prev.trim()} ${heard}` : heard));
      setPhase('ask');
    },
    onError: (err) => {
      setError(speechErrorMessage(err, t));
      setPhase('ask');
    },
  });
  const recording = speech.listening;
  const transcribing = speech.transcribing;
  const shownText =
    recording && speech.interim
      ? text.trim()
        ? `${text.trim()} ${speech.interim}`
        : speech.interim
      : text;

  const reader = useReadAloud();
  const speak = (s: string) => reader.speak(s);

  const toggleMic = async () => {
    reader.stop();
    setError(null);
    const r = await speech.toggle();
    if (r !== 'stopped') setMicBlocked(r === 'blocked');
    const msg = micStartMessage(r, t);
    if (msg) setError(msg);
  };

  const ask = async (q: string) => {
    if (!q.trim() || !profile) return;
    setPhase('asking');
    setError(null);
    try {
      let reply: string;
      try {
        reply = (await api.voice.query(profile.id, q.trim())).answerText;
      } catch (e) {
        // The triage endpoint is not served yet: answer from the schedule the server already gave us.
        if (e instanceof ApiError && !e.isNetwork && (e.status === 404 || e.status >= 500)) {
          const today = await api.doses.today(profile.id, 1);
          reply = answerScheduleQuestion(today.doses, q);
        } else throw e;
      }
      setAnswer(reply);
      setPhase('answer');
      speak(reply);
    } catch (e) {
      setError(errorMessage(e, t));
      setPhase('ask');
    }
  };

  const reset = () => {
    reader.stop();
    setText('');
    setAnswer('');
    setError(null);
    setPhase('idle');
  };

  const showInput = phase === 'idle' || phase === 'ask';
  useGuide('voice', !!profile);

  return (
    <>
      <Header title={t('voice.title')} />
      <Screen
        edges={['bottom']}
        footer={
          showInput ? (
            <TourTarget id="voice.ask">
              <Button
                label={t('voice.ask')}
                size="lg"
                icon="send"
                disabled={!text.trim() || recording || transcribing}
                onPress={() => void ask(text)}
              />
            </TourTarget>
          ) : phase === 'answer' ? (
            <Button label={t('voice.askAgain')} size="lg" icon="microphone" onPress={reset} />
          ) : undefined
        }
      >
        <Card tone="lilac" style={{ alignItems: 'center', gap: 6 }}>
          <Text variant="headlineSmall" style={{ textAlign: 'center' }}>
            {t('voice.prompt')}
          </Text>
        </Card>

        <TourTarget id="voice.mic" style={{ alignSelf: 'center' }}>
          <MicOrb
            active={recording}
            busy={transcribing || phase === 'asking'}
            onPress={toggleMic}
            label={recording ? t('symptoms.tapToStop') : t('symptoms.tapToSpeak')}
          />
        </TourTarget>
        <Text variant="bodyLarge" style={{ textAlign: 'center' }} accessibilityLiveRegion="polite">
          {recording
            ? t('symptoms.listening')
            : transcribing
              ? t('symptoms.transcribing')
              : phase === 'asking'
                ? t('common.loading')
                : ''}
        </Text>

        {error ? <Banner icon="alert-circle-outline" text={error} /> : null}
        {reader.missingVoice ? (
          <Banner
            icon="volume-off"
            text={
              reader.missingVoice === 'missingData'
                ? t('symptoms.voiceMissingData')
                : t('symptoms.voiceUnsupported')
            }
            actionLabel={t('symptoms.voiceInstall')}
            onAction={reader.installVoice}
          />
        ) : null}
        {micBlocked ? (
          <Button
            label={t('common.openSettings')}
            icon="cog-outline"
            variant="secondary"
            onPress={() => void openAppSettings()}
          />
        ) : null}

        {showInput ? (
          <View style={{ gap: 12 }}>
            <TourTarget id="voice.ready" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Chip label={t('voice.chipNext')} onPress={() => void ask(t('voice.chipNext'))} />
              <Chip label={t('voice.chipLeft')} onPress={() => void ask(t('voice.chipLeft'))} />
            </TourTarget>
            <TourTarget id="voice.write">
              <TextField
                label={t('symptoms.transcriptLabel')}
                value={shownText}
                editable={!recording && !transcribing}
                onChangeText={setText}
                placeholder={t('symptoms.textPlaceholder')}
              />
            </TourTarget>
          </View>
        ) : null}

        {phase === 'answer' ? (
          <View style={{ gap: 12 }}>
            <Text variant="caption">{t('voice.readOnly')}</Text>
            <Card tone="mint" style={{ gap: 8 }} accessibilityLiveRegion="polite">
              <Text variant="titleMedium" color="primary">
                {t('voice.answer')}
              </Text>
              <Text variant="titleLarge" color="onSurface">
                {answer}
              </Text>
            </Card>
            <Button
              label={t('voice.replay')}
              icon="volume-high"
              variant="secondary"
              onPress={() => speak(answer)}
            />
          </View>
        ) : null}
      </Screen>
    </>
  );
}
