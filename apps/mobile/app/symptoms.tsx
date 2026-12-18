import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { MAX_JOURNAL_QUESTIONS, type CareAdvice, type DoctorSummary } from '@uposhom/shared';
import { api } from '../src/api/endpoints';
import { Button } from '../src/components/Button';
import { Card } from '../src/components/Card';
import { EmergencyModal } from '../src/components/EmergencyModal';
import { Header } from '../src/components/Header';
import { MicOrb } from '../src/components/MicOrb';
import { Badge } from '../src/components/Chip';
import { Banner, Disclaimer, IconTile } from '../src/components/Misc';
import { Screen } from '../src/components/Screen';
import { Text } from '../src/components/Text';
import { TextField } from '../src/components/TextField';
import { TourTarget } from '../src/components/TourTarget';
import { useGuide } from '../src/hooks/useGuide';
import { useActiveProfile } from '../src/hooks/queries';
import { useReadAloud } from '../src/hooks/useReadAloud';
import { micStartMessage, speechErrorMessage, useSpeechInput } from '../src/hooks/useSpeechInput';
import { type TFn, useLang, useT } from '../src/i18n';
import { useSettings } from '../src/store/settings';
import { toBn } from '../src/utils/bangla';
import { errorMessage } from '../src/utils/errors';
import { checkRedFlag } from '../src/utils/redflag';
import { openAppSettings } from '../src/utils/permissions';

type Phase = 'describe' | 'question' | 'summary';

/**
 * Screen 7: voice symptom journaling and the 999 emergency modal.
 *  - Voice goes through the phone's Bangla speech recogniser, with the words showing live, or the server
 *    when the phone has none (useSpeechInput). The text lands in an editable box and nothing is saved
 *    before the person has seen it. A text box is always there instead of voice.
 *  - After the complaint, the AI asks the follow-up questions a doctor would ask for that problem, one at a
 *    time, at most ten, each answered by voice or text and skippable. The total is an estimate that can
 *    change as the answers come in. Every question and answer is kept with the summary.
 *  - Every question is read aloud as well as shown (the opening prompt, each follow-up question and the
 *    emergency warning), unless the person turned that off in Settings; "Read again" repeats it. When the
 *    last answer was spoken, the microphone opens by itself once the next question has been read, so a
 *    person can go through the questions by voice alone. Sending is still a tap, after seeing the text.
 *  - A finished journal says which department to see and how soon (summary.care), worked out on the
 *    server from this journal and the person's entries of the last two weeks. It is shown first and
 *    read aloud: people often cannot tell which kind of doctor their problem needs.
 *  - The red-flag check is a deterministic keyword match that runs on the phone before anything is sent,
 *    and the server runs the same guard before any AI call.
 */
export default function Symptoms() {
  const t = useT();
  const lang = useLang();
  const { profile } = useActiveProfile();
  const [phase, setPhase] = useState<Phase>('describe');
  const [text, setText] = useState('');
  const [channel, setChannel] = useState<'TEXT' | 'VOICE'>('TEXT');
  const [sessionId, setSessionId] = useState<string | undefined>();
  const [question, setQuestion] = useState<{ text: string; n: number; total: number } | null>(null);
  const [summary, setSummary] = useState<DoctorSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [micBlocked, setMicBlocked] = useState(false);
  const [emergency, setEmergency] = useState<{ message?: string; dial?: string } | null>(null);
  const readAloud = useSettings((s) => s.readAloud);
  const reader = useReadAloud();
  /** Some of the answer being written was spoken. */
  const spokeThisAnswer = useRef(false);
  /** The last answer sent was spoken: listen again once the next question has been read. */
  const handsFree = useRef(false);

  const speech = useSpeechInput({
    onText: (heard) => {
      setText((prev) => (prev.trim() ? `${prev.trim()} ${heard}` : heard));
      setChannel('VOICE');
      spokeThisAnswer.current = true;
    },
    onError: (err) => setError(speechErrorMessage(err, t)),
  });
  useGuide('symptoms', phase === 'describe' && !!profile);
  const recording = speech.listening;
  const transcribing = speech.transcribing;
  // While listening, the words heard so far show in the box after what is already there.
  const shownText =
    recording && speech.interim
      ? text.trim()
        ? `${text.trim()} ${speech.interim}`
        : speech.interim
      : text;

  const toggleMic = async () => {
    // The microphone must not hear the phone reading the question.
    reader.stop();
    setError(null);
    const r = await speech.toggle();
    if (r !== 'stopped') setMicBlocked(r === 'blocked');
    const msg = micStartMessage(r, t);
    if (msg) setError(msg);
  };

  /** Reads text aloud (when that is on), then listens for the answer if `listenAfter`. */
  const say = (q: string, listenAfter = false) => {
    if (!readAloud) return;
    reader.speak(q, { onFinish: listenAfter ? () => void toggleMic() : undefined });
  };

  // The opening question is read when the screen opens.
  useEffect(() => {
    say(t('symptoms.prompt'));
  }, []);

  const raiseEmergency = (message: string | undefined, dial: string | undefined) => {
    setEmergency({ message, dial });
    // Read the same words the warning shows (EmergencyModal: the dictionary text in English).
    say(lang === 'en' ? t('emergency.message') : message || t('emergency.message'));
  };

  const submit = async (opts: { skip?: boolean } = {}) => {
    if (!profile) return;
    const input = text.trim();
    if (!opts.skip && !input) return setError(t('symptoms.emptyInput'));
    reader.stop();

    // Deterministic red-flag guard first, on the phone, before anything is sent.
    if (!opts.skip && checkRedFlag(input).isRedFlag) {
      raiseEmergency(t('emergency.message'), 'tel:999');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const r = await api.symptoms.journal({
        profileId: profile.id,
        inputText: input,
        channel,
        sessionId,
        skip: opts.skip,
      });
      if (r.isRedFlag) {
        raiseEmergency(r.alertMessage, r.emergencyDial);
        return;
      }
      setSessionId(r.sessionId ?? sessionId);
      setText('');
      // A skip says nothing about voice or typing: keep listening the way the person last answered.
      if (!opts.skip) handsFree.current = spokeThisAnswer.current;
      spokeThisAnswer.current = false;
      if (r.nextQuestion) {
        setQuestion({
          text: r.nextQuestion,
          n: r.questionIndex ?? 1,
          total: r.questionTotal ?? MAX_JOURNAL_QUESTIONS,
        });
        setPhase('question');
        say(r.nextQuestion, handsFree.current);
      } else if (r.summary) {
        setSummary(r.summary);
        setPhase('summary');
        if (r.summary.care) say(careSpeech(r.summary.care, lang, t));
      }
    } catch (e) {
      setError(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  };

  const restart = () => {
    spokeThisAnswer.current = false;
    handsFree.current = false;
    say(t('symptoms.prompt'));
    setPhase('describe');
    setText('');
    setSessionId(undefined);
    setQuestion(null);
    setSummary(null);
    setChannel('TEXT');
  };

  return (
    <>
      <Header title={t('symptoms.title')} />
      <Screen
        edges={['bottom']}
        footer={
          phase === 'summary' && summary ? (
            <>
              <Button
                label={t('symptoms.doctorButton')}
                size="lg"
                icon="file-document-outline"
                onPress={() =>
                  router.push({
                    pathname: '/doctor-summary',
                    params: summary.id ? { summaryId: summary.id } : {},
                  })
                }
              />
              <Button label={t('symptoms.newEntry')} variant="ghost" onPress={restart} />
            </>
          ) : phase !== 'summary' ? (
            <>
              <TourTarget id="symptoms.send">
                <Button
                  label={t('symptoms.send')}
                  size="lg"
                  icon="send"
                  loading={busy}
                  disabled={!text.trim() || recording || transcribing}
                  onPress={() => void submit()}
                />
              </TourTarget>
              {phase === 'question' ? (
                <Button
                  label={t('symptoms.skip')}
                  variant="ghost"
                  onPress={() => void submit({ skip: true })}
                />
              ) : null}
            </>
          ) : undefined
        }
      >
        {phase === 'describe' ? (
          <>
            <Card tone="peach" style={{ alignItems: 'center' }}>
              <Text variant="headlineSmall" style={{ textAlign: 'center' }}>
                {t('symptoms.prompt')}
              </Text>
              <TourTarget id="symptoms.listen" style={{ alignSelf: 'center' }}>
                <ReadAgain
                  speaking={reader.speaking}
                  disabled={recording || transcribing}
                  onRead={() => reader.speak(t('symptoms.prompt'))}
                  onStop={reader.stop}
                  align="center"
                />
              </TourTarget>
            </Card>
            <TourTarget id="symptoms.mic" style={{ alignSelf: 'center' }}>
              <MicOrb
                active={recording}
                busy={transcribing}
                onPress={toggleMic}
                label={recording ? t('symptoms.tapToStop') : t('symptoms.tapToSpeak')}
              />
            </TourTarget>
            <Text
              variant="bodyLarge"
              style={{ textAlign: 'center' }}
              accessibilityLiveRegion="polite"
            >
              {recording ? t('symptoms.listening') : transcribing ? t('symptoms.transcribing') : ''}
            </Text>
          </>
        ) : null}

        {busy && phase !== 'summary' ? (
          <Text
            variant="bodyLarge"
            style={{ textAlign: 'center' }}
            accessibilityLiveRegion="polite"
          >
            {t('symptoms.thinking')}
          </Text>
        ) : null}

        {phase === 'question' && question ? (
          <Card tone="mint" style={{ gap: 8 }}>
            <Text variant="caption">
              {t('symptoms.questionOf', { n: toBn(question.n), total: toBn(question.total) })}
            </Text>
            <Text variant="titleLarge" color="onSurface" accessibilityLiveRegion="polite">
              {question.text}
            </Text>
            <ReadAgain
              speaking={reader.speaking}
              disabled={recording || transcribing}
              onRead={() => reader.speak(question.text)}
              onStop={reader.stop}
            />
          </Card>
        ) : null}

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

        {phase !== 'summary' ? (
          <View style={{ gap: 12 }}>
            {phase === 'question' ? (
              <MicOrb
                active={recording}
                busy={transcribing}
                onPress={toggleMic}
                label={recording ? t('symptoms.tapToStop') : t('symptoms.tapToSpeak')}
              />
            ) : null}
            <TourTarget id="symptoms.write">
              <TextField
                label={
                  phase === 'describe'
                    ? t('symptoms.transcriptLabel')
                    : t('symptoms.answerPlaceholder')
                }
                value={shownText}
                editable={!recording && !transcribing}
                onChangeText={(v) => {
                  setText(v);
                  setError(null);
                }}
                placeholder={t('symptoms.textPlaceholder')}
                multiline
              />
            </TourTarget>
          </View>
        ) : null}

        {phase === 'summary' && summary ? (
          <View style={{ gap: 12 }}>
            {summary.care ? <CareCard care={summary.care} /> : null}
            <Text variant="headlineSmall">{t('symptoms.summaryTitle')}</Text>
            <Card style={{ gap: 6 }}>
              <Line label={t('doctorSummary.symptoms')} value={summary.symptoms} />
              <Line label={t('doctorSummary.onset')} value={summary.onset} />
              <Line label={t('doctorSummary.duration')} value={summary.duration} />
              <Line label={t('doctorSummary.severity')} value={summary.severity} />
              <Line label={t('doctorSummary.triggers')} value={summary.triggers} />
              <Line label={t('doctorSummary.associated')} value={summary.associated} />
              <Line
                label={t('doctorSummary.medicines')}
                value={summary.currentMedicines.join(', ')}
              />
            </Card>
            {summary.qa?.length ? (
              <Card style={{ gap: 10 }}>
                <Text variant="titleMedium" color="onSurface">
                  {t('doctorSummary.qa')}
                </Text>
                {summary.qa.map((q, i) => (
                  <View key={i} style={{ gap: 2 }}>
                    <Text variant="caption">{`${toBn(i + 1)}. ${q.question}`}</Text>
                    <Text variant="bodyLarge" color={q.answer ? 'onSurface' : 'onSurfaceVariant'}>
                      {q.answer ?? t('doctorSummary.skipped')}
                    </Text>
                  </View>
                ))}
              </Card>
            ) : null}
            <Disclaimer text={t('symptoms.disclaimer')} />
          </View>
        ) : null}
      </Screen>

      <EmergencyModal
        visible={!!emergency}
        message={emergency?.message}
        dial={emergency?.dial}
        onDismiss={() => {
          reader.stop();
          setEmergency(null);
        }}
      />
    </>
  );
}

/** The reason in the app's language, or the other one when only that was given. */
function careReason(care: CareAdvice, lang: string): string | undefined {
  return lang === 'en' ? (care.reasonEn ?? care.reasonBn) : (care.reasonBn ?? care.reasonEn);
}

/** What is read aloud when the advice appears: how soon, which doctor, and why. */
function careSpeech(care: CareAdvice, lang: string, t: TFn): string {
  return [
    `${t('care.title')}.`,
    t(`care.urgency.${care.urgency}`),
    `${t(`care.dept.${care.department}`)}.`,
    careReason(care, lang) ?? '',
  ]
    .filter(Boolean)
    .join(' ');
}

const CARE_TONE = { WATCH: 'mint', ROUTINE: 'sun', SOON: 'amber' } as const;
const CARE_BADGE = { WATCH: 'green', ROUTINE: 'primary', SOON: 'amber' } as const;

/** Which department to see and how soon, for the person (the doctor's summary leaves it out). */
function CareCard({ care }: { care: CareAdvice }) {
  const t = useT();
  const lang = useLang();
  const reason = careReason(care, lang);
  return (
    <Card tone={CARE_TONE[care.urgency]} style={{ gap: 10 }} accessibilityLiveRegion="polite">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <IconTile icon="doctor" tint="sky" size={44} />
        <Text variant="titleMedium" color="onSurface" style={{ flex: 1 }}>
          {t('care.title')}
        </Text>
        <Badge tone={CARE_BADGE[care.urgency]} label={t(`care.badge.${care.urgency}`)} />
      </View>
      <Text variant="bodyLarge" color="onSurface">
        {t(`care.urgency.${care.urgency}`)}
      </Text>
      <Text variant="headlineSmall" color="onSurface">
        {t(`care.dept.${care.department}`)}
      </Text>
      {care.alsoDepartment ? (
        <Text variant="bodyLarge">
          {t('care.also', { dept: t(`care.dept.${care.alsoDepartment}`) })}
        </Text>
      ) : null}
      {reason ? <Text variant="bodyLarge">{reason}</Text> : null}
      {care.symptomDays > 1 ? (
        <Text variant="bodyMedium">
          {t('care.repeatDays', { n: toBn(care.symptomDays), days: toBn(care.windowDays) })}
        </Text>
      ) : null}
      <Text variant="caption">{t('care.disclaimer')}</Text>
    </Card>
  );
}

/** Reads the question on screen again, or stops reading it. */
function ReadAgain({
  speaking,
  disabled,
  onRead,
  onStop,
  align = 'flex-start',
}: {
  speaking: boolean;
  align?: 'center' | 'flex-start';
  disabled?: boolean;
  onRead: () => void;
  onStop: () => void;
}) {
  const t = useT();
  return (
    <View style={{ alignSelf: align }}>
      <Button
        label={speaking ? t('symptoms.stopReading') : t('symptoms.readAgain')}
        icon={speaking ? 'volume-off' : 'volume-high'}
        variant="secondary"
        disabled={disabled}
        onPress={speaking ? onStop : onRead}
      />
    </View>
  );
}

function Line({ label, value }: { label: string; value?: string | undefined }) {
  if (!value) return null;
  return (
    <View>
      <Text variant="caption">{label}</Text>
      <Text variant="bodyLarge" color="onSurface">
        {value}
      </Text>
    </View>
  );
}
