import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { api } from '../src/api/endpoints';
import { Button } from '../src/components/Button';
import { Chip } from '../src/components/Chip';
import { Header } from '../src/components/Header';
import { Banner, ErrorState, Loading } from '../src/components/Misc';
import { Screen } from '../src/components/Screen';
import { SuggestionList } from '../src/components/SuggestionList';
import { Text } from '../src/components/Text';
import { TextField } from '../src/components/TextField';
import { useNotify } from '../src/components/Toast';
import { TourTarget } from '../src/components/TourTarget';
import { useGuide } from '../src/hooks/useGuide';
import { canActOn, useActiveProfile, useCircle, useQuickDose } from '../src/hooks/queries';
import { useT } from '../src/i18n';
import { formatTimeBn } from '../src/utils/dates';
import { errorMessage } from '../src/utils/errors';

/**
 * "I just took it": logs a medicine that is on no schedule (a headache, a fever) as taken now. Only
 * the name is needed, so it takes a few seconds. There is no pattern, course or reminder.
 */
export default function QuickDose() {
  const t = useT();
  const notify = useNotify();
  const circle = useCircle();
  const { profile, profiles, setActive } = useActiveProfile();
  const people = profiles.filter(canActOn);
  const save = useQuickDose();
  const [name, setName] = useState('');
  const [strength, setStrength] = useState('');
  const [form, setForm] = useState<string | undefined>();
  /** The catalogue name last tapped: its suggestions have done their job. */
  const [picked, setPicked] = useState('');
  const [missing, setMissing] = useState(false);

  const q = name.trim();
  const suggest = useQuery({
    queryKey: ['suggest', q],
    enabled: q.length >= 2 && q !== picked,
    queryFn: () => api.drugs.search(q),
    staleTime: 60_000,
  });
  const suggestions = q.length >= 2 && q !== picked ? (suggest.data?.results ?? []) : [];
  const allowed = !!profile && canActOn(profile);
  useGuide('quick', allowed);

  const submit = () => {
    if (!q) return setMissing(true);
    if (!profile || !allowed || save.isPending) return;
    save.mutate(
      {
        profileId: profile.id,
        body: {
          brandName: q,
          ...(strength.trim() ? { dosageStrength: strength.trim() } : {}),
          ...(form ? { form } : {}),
        },
      },
      {
        onSuccess: ({ dose }) => {
          notify(t('quick.saved', { name: dose.medicine, time: formatTimeBn(dose.dueAt) }));
          if (router.canGoBack()) router.back();
          else router.replace('/');
        },
      },
    );
  };

  return (
    <>
      <Header
        title={t('quick.title')}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      />
      <Screen
        edges={['bottom']}
        footer={
          <TourTarget id="quick.save">
            <Button
              label={t('quick.save')}
              icon="check"
              size="lg"
              loading={save.isPending}
              disabled={!allowed}
              onPress={submit}
            />
          </TourTarget>
        }
      >
        <Text variant="bodyMedium">{t('quick.hint')}</Text>
        {save.isError ? (
          <Banner icon="alert-circle-outline" text={errorMessage(save.error, t)} />
        ) : null}
        {!profile && circle.isPending ? <Loading label={t('common.loading')} /> : null}
        {!profile && circle.isError ? (
          <ErrorState error={circle.error} onRetry={() => void circle.refetch()} />
        ) : null}

        {people.length > 1 || (people.length === 1 && !allowed) ? (
          <View style={{ gap: 6 }}>
            <Text variant="titleMedium">{t('quick.forWhom')}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {people.map((p) => (
                <Chip
                  key={p.id}
                  label={p.name}
                  selected={p.id === profile?.id}
                  onPress={() => setActive(p.id)}
                />
              ))}
            </View>
          </View>
        ) : null}
        {profile?.allergies ? (
          <Banner
            icon="alert-octagon-outline"
            text={t('confirm.allergyReminder', { text: profile.allergies })}
          />
        ) : null}

        <TourTarget id="quick.name" style={{ gap: 8 }}>
          <TextField
            label={t('confirm.brand')}
            value={name}
            onChangeText={(v) => {
              setName(v);
              setMissing(false);
              // Typed over a tapped medicine: its form no longer applies.
              setForm(undefined);
              setPicked('');
            }}
            placeholder={t('confirm.brandPlaceholder')}
            maxLength={120}
            autoFocus
            error={missing ? t('quick.needName') : null}
          />
          {suggestions.length > 0 ? (
            <SuggestionList
              drugs={suggestions}
              onPick={(d) => {
                setName(d.nameEn);
                setPicked(d.nameEn);
                setStrength(d.strength);
                setForm(d.form);
              }}
            />
          ) : null}
        </TourTarget>
        <TextField
          label={t('quick.strength')}
          value={strength}
          onChangeText={setStrength}
          placeholder="500mg"
          maxLength={60}
          autoCapitalize="none"
        />
      </Screen>
    </>
  );
}
