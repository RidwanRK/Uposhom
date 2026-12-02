import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { LinkRole, MealTimes, ProfileLink } from '@uposhom/shared';
import { api } from '../../src/api/endpoints';
import { AppointmentsSection } from '../../src/components/AppointmentsSection';
import { BottomSheet } from '../../src/components/BottomSheet';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
import { Badge, Chip } from '../../src/components/Chip';
import { Header } from '../../src/components/Header';
import {
  Avatar,
  Banner,
  ErrorState,
  IconTile,
  Loading,
  SectionTitle,
} from '../../src/components/Misc';
import { Screen } from '../../src/components/Screen';
import { Text } from '../../src/components/Text';
import { TextField } from '../../src/components/TextField';
import { TimeStepper } from '../../src/components/TimeStepper';
import { useNotify } from '../../src/components/Toast';
import { qk, useCircle, usePhoneLinking } from '../../src/hooks/queries';
import { bn, useT } from '../../src/i18n';
import { useSettings } from '../../src/store/settings';
import { colors, tints } from '../../src/theme/colors';
import { radius } from '../../src/theme/spacing';
import { formatPercentBn, toLatinDigits } from '../../src/utils/bangla';
import { errorMessage } from '../../src/utils/errors';
import { normalizeBdMsisdn } from '../../src/utils/phone';
import { cleanOtp, isOtpComplete } from '../../src/utils/otp';

const ROLES: LinkRole[] = ['ADMIN', 'CAREGIVER', 'VIEWER'];
const MEAL_KEYS = ['morning', 'noon', 'evening', 'night'] as const;
const DEFAULT_MEALS: MealTimes = {
  morning: '08:00',
  noon: '13:30',
  evening: '17:00',
  night: '20:30',
};

/** Screen 14: Profile details. Fields, meal times, quiet hours, roles, secondary caregiver, own phone. */
export default function ProfileDetails() {
  const t = useT();
  const qc = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, isLoading, isError, error, refetch } = useCircle();
  const profile = data?.profiles.find((p) => p.id === id);
  const isAdmin = profile?.myRole === 'ADMIN';
  const phoneLinking = usePhoneLinking();
  const lockToProfile = useSettings((s) => s.lockToProfile);
  const [lockOpen, setLockOpen] = useState(false);
  // Other members the locked phone may also show. None by default: each member sees only themselves.
  const [alsoSees, setAlsoSees] = useState<string[]>([]);
  const others = (data?.profiles ?? []).filter((p) => p.id !== id);

  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [allergies, setAllergies] = useState('');
  const [meals, setMeals] = useState<MealTimes>(DEFAULT_MEALS);
  const [quiet, setQuiet] = useState({ start: '22:00', end: '06:00' });
  const [busy, setBusy] = useState(false);
  const notify = useNotify();
  const [removeFor, setRemoveFor] = useState<ProfileLink | null>(null);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const activeProfileId = useSettings((s) => s.activeProfileId);
  const setActiveProfileId = useSettings((s) => s.setActiveProfileId);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invitePhone, setInvitePhone] = useState('');
  const [inviteRole, setInviteRole] = useState<LinkRole>('CAREGIVER');
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkPhone, setLinkPhone] = useState('');
  const [linkSent, setLinkSent] = useState(false);
  const [linkOtp, setLinkOtp] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    setName(profile.name);
    setAge(profile.age != null ? String(profile.age) : '');
    setAllergies(profile.allergies ?? '');
    setMeals(profile.mealTimes);
    if (profile.quietHours) setQuiet(profile.quietHours);
  }, [profile?.id]);

  const refresh = () => qc.invalidateQueries({ queryKey: qk.circle });

  /** Something on the form differs from what is saved: only then is Save offered. */
  const dirty =
    !!profile &&
    (name.trim() !== profile.name ||
      age !== (profile.age != null ? String(profile.age) : '') ||
      allergies !== (profile.allergies ?? '') ||
      MEAL_KEYS.some((k) => meals[k] !== profile.mealTimes[k]) ||
      quiet.start !== (profile.quietHours?.start ?? '22:00') ||
      quiet.end !== (profile.quietHours?.end ?? '06:00'));

  const save = async () => {
    if (!profile) return;
    setBusy(true);
    try {
      await api.circles.updateProfile(profile.id, {
        name: name.trim(),
        age: age ? Number(toLatinDigits(age)) : undefined,
        allergies,
        mealTimes: meals,
        quietHours: quiet,
      });
      await refresh();
      notify(t('profile.saved'));
    } catch (e) {
      notify(errorMessage(e, t), 'error');
    } finally {
      setBusy(false);
    }
  };

  const invite = async () => {
    const m = normalizeBdMsisdn(invitePhone);
    if (!m || !profile) return setInviteError(t('auth.phone.invalid'));
    await api.circles.invite({ profileId: profile.id, msisdn: m, role: inviteRole });
    await refresh();
    setInviteOpen(false);
    setInvitePhone('');
    setInviteError(null);
  };

  const rel = (
    profile && profile.relationship in bn.family.relationship ? profile.relationship : 'OTHER'
  ) as keyof typeof bn.family.relationship;

  if (isLoading && !data)
    return (
      <>
        <Header title={t('profile.title')} />
        <Loading />
      </>
    );
  if (isError || !profile)
    return (
      <>
        <Header title={t('profile.title')} />
        <ErrorState error={error} onRetry={() => void refetch()} />
      </>
    );

  return (
    <>
      <Header title={profile.name} />
      <Screen
        edges={['bottom']}
        footer={
          isAdmin ? (
            // Pinned, so Save is in the same place however far down the person has scrolled.
            <Button
              label={t('common.save')}
              icon="content-save-outline"
              size="lg"
              loading={busy}
              disabled={!dirty || !name.trim()}
              onPress={save}
            />
          ) : undefined
        }
      >
        <View style={styles.hero}>
          <Avatar emoji={profile.avatar} size={84} bg={colors.surface} />
          <Text variant="headlineSmall" style={{ textAlign: 'center' }}>
            {profile.name}
          </Text>
          <View style={styles.heroBadges}>
            <Badge label={t(`family.relationship.${rel}`)} tone="primary" />
            {profile.adherenceRate != null ? (
              <Badge
                icon="chart-donut"
                tone={profile.adherenceRate >= 80 ? 'green' : 'amber'}
                label={`${formatPercentBn(profile.adherenceRate)} ${t('family.adherence')}`}
              />
            ) : null}
          </View>
        </View>
        {!isAdmin ? (
          <Banner icon="information-outline" tone="mint" text={t('profile.adminOnly')} />
        ) : null}

        <Card style={{ gap: 14 }}>
          <TextField
            label={t('profile.name')}
            value={name}
            onChangeText={setName}
            editable={isAdmin}
          />
          <TextField
            label={t('profile.age')}
            value={age}
            onChangeText={(v) => setAge(toLatinDigits(v).replace(/\D/g, '').slice(0, 3))}
            keyboardType="number-pad"
            editable={isAdmin}
          />
          <TextField
            label={t('profile.allergies')}
            hint={t('profile.allergiesHint')}
            value={allergies}
            onChangeText={setAllergies}
            multiline
            editable={isAdmin}
          />
        </Card>

        <Card style={{ gap: 8 }}>
          <SectionTitle>{t('profile.mealTimes')}</SectionTitle>
          <TimeStepper
            label={t('addDependent.morning')}
            value={meals.morning}
            onChange={(v) => isAdmin && setMeals({ ...meals, morning: v })}
          />
          <TimeStepper
            label={t('addDependent.noon')}
            value={meals.noon}
            onChange={(v) => isAdmin && setMeals({ ...meals, noon: v })}
          />
          <TimeStepper
            label={t('addDependent.evening')}
            value={meals.evening}
            onChange={(v) => isAdmin && setMeals({ ...meals, evening: v })}
          />
          <TimeStepper
            label={t('addDependent.night')}
            value={meals.night}
            onChange={(v) => isAdmin && setMeals({ ...meals, night: v })}
          />
        </Card>

        <Card style={{ gap: 8 }}>
          <SectionTitle>{t('profile.quietHours')}</SectionTitle>
          <Text variant="caption">{t('profile.quietHint')}</Text>
          <TimeStepper
            label={t('profile.quietStart')}
            value={quiet.start}
            onChange={(v) => isAdmin && setQuiet({ ...quiet, start: v })}
          />
          <TimeStepper
            label={t('profile.quietEnd')}
            value={quiet.end}
            onChange={(v) => isAdmin && setQuiet({ ...quiet, end: v })}
          />
        </Card>

        <View style={{ gap: 10 }}>
          <SectionTitle>{t('profile.people')}</SectionTitle>
          {(profile.links ?? []).map((l) => (
            <Card key={l.id} style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <IconTile icon="account-outline" tint="sky" size={44} />
                <Text variant="titleMedium" style={{ flex: 1 }}>
                  {l.name}
                </Text>
                <Badge
                  label={t(`profile.roles.${l.role}`)}
                  tone={l.role === 'ADMIN' ? 'green' : 'primary'}
                />
              </View>
              {l.isSecondaryCaregiver ? (
                <Badge label={t('profile.secondary')} tone="amber" icon="shield-account" />
              ) : null}
              {isAdmin ? (
                <>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {ROLES.map((r) => (
                      <Chip
                        key={r}
                        label={t(`profile.roles.${r}`)}
                        selected={l.role === r}
                        onPress={async () => {
                          await api.circles.changeRole(l.id, r);
                          await refresh();
                        }}
                      />
                    ))}
                  </View>
                  {l.role === 'CAREGIVER' && !l.isSecondaryCaregiver ? (
                    <Button
                      label={t('profile.makeSecondary')}
                      variant="tonal"
                      onPress={async () => {
                        await api.circles.setSecondaryCaregiver(profile.id, l.id);
                        await refresh();
                      }}
                    />
                  ) : null}
                  {l.role !== 'ADMIN' ? (
                    <Button
                      label={t('profile.removePerson')}
                      variant="ghost"
                      icon="account-remove-outline"
                      onPress={() => {
                        setRemoveFor(l);
                        setRemoveOpen(true);
                      }}
                    />
                  ) : null}
                </>
              ) : null}
            </Card>
          ))}
          {isAdmin && phoneLinking ? (
            <Button
              label={t('profile.invite')}
              icon="account-plus-outline"
              variant="secondary"
              onPress={() => setInviteOpen(true)}
            />
          ) : null}
        </View>

        <AppointmentsSection profileId={profile.id} canEdit={profile.myRole !== 'VIEWER'} />

        {isAdmin ? (
          <Card style={{ gap: 10 }}>
            <SectionTitle>{t('deviceLock.section')}</SectionTitle>
            <Text variant="caption">{t('deviceLock.sectionHint', { name: profile.name })}</Text>
            <Button
              label={t('deviceLock.lockAction', { name: profile.name })}
              icon="cellphone-lock"
              variant="secondary"
              onPress={() => setLockOpen(true)}
            />
          </Card>
        ) : null}

        {isAdmin && profile.relationship !== 'SELF' ? (
          <Card style={{ gap: 10 }}>
            <SectionTitle>{t('profile.deleteSection')}</SectionTitle>
            <Text variant="caption">{t('profile.deleteHint')}</Text>
            <Button
              label={t('profile.deleteAction', { name: profile.name })}
              icon="account-remove-outline"
              variant="danger"
              onPress={() => setDeleteOpen(true)}
            />
          </Card>
        ) : null}

        {phoneLinking ? (
          <Card style={{ gap: 10 }}>
            <SectionTitle>{t('profile.ownPhone')}</SectionTitle>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <IconTile
                icon={profile.phoneLinked ? 'cellphone-check' : 'cellphone-off'}
                tint={profile.phoneLinked ? 'mint' : 'peach'}
                size={44}
              />
              <Text variant="bodyLarge" style={{ flex: 1 }}>
                {profile.phoneLinked ? t('profile.phoneLinked') : t('profile.phoneNotLinked')}
              </Text>
            </View>
            {isAdmin ? (
              <Button
                label={t('profile.reverify')}
                variant="secondary"
                onPress={() => setLinkOpen(true)}
              />
            ) : null}
          </Card>
        ) : null}
      </Screen>

      <BottomSheet
        visible={lockOpen}
        onClose={() => setLockOpen(false)}
        title={t('deviceLock.lockTitle', { name: profile.name })}
      >
        <Text variant="bodyLarge">{t('deviceLock.lockBody')}</Text>
        {others.length > 0 ? (
          <View style={{ gap: 8 }}>
            <Text variant="titleMedium">
              {t('deviceLock.alsoSeesTitle', { name: profile.name })}
            </Text>
            <Text variant="caption">{t('deviceLock.alsoSeesHint')}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {others.map((o) => {
                const on = alsoSees.includes(o.id);
                return (
                  <Chip
                    key={o.id}
                    label={o.name}
                    selected={on}
                    onPress={() =>
                      setAlsoSees(on ? alsoSees.filter((x) => x !== o.id) : [...alsoSees, o.id])
                    }
                  />
                );
              })}
            </View>
          </View>
        ) : null}
        <Button
          label={t('deviceLock.lockConfirm')}
          icon="cellphone-lock"
          onPress={() => {
            lockToProfile(profile.id, alsoSees);
            setLockOpen(false);
            setAlsoSees([]);
            router.replace('/(tabs)');
          }}
        />
      </BottomSheet>

      <BottomSheet
        visible={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={t('profile.deleteTitle', { name: profile.name })}
      >
        <Text variant="bodyLarge">{t('profile.deleteBody')}</Text>
        <Button
          label={t('profile.deleteConfirm')}
          icon="account-remove-outline"
          variant="danger"
          loading={busy}
          onPress={async () => {
            setBusy(true);
            try {
              await api.circles.deleteProfile(profile.id);
              if (activeProfileId === profile.id) setActiveProfileId(null);
              setBusy(false);
              setDeleteOpen(false);
              // Leave first: this screen has nothing to show once the profile is gone.
              router.replace('/(tabs)/family');
              void refresh();
              notify(t('profile.deleted', { name: profile.name }));
            } catch (e) {
              setBusy(false);
              notify(errorMessage(e, t), 'error');
            }
          }}
        />
      </BottomSheet>

      <BottomSheet
        visible={removeOpen}
        onClose={() => setRemoveOpen(false)}
        title={t('profile.removeTitle', { name: removeFor?.name ?? '' })}
      >
        <Text variant="bodyLarge">{t('profile.removeBody')}</Text>
        <Button
          label={t('profile.removePerson')}
          icon="account-remove-outline"
          variant="danger"
          loading={busy}
          onPress={async () => {
            if (!removeFor) return;
            setBusy(true);
            try {
              await api.circles.removeLink(removeFor.id);
              await refresh();
              setBusy(false);
              // Close only once the content is settled: changing it while the sheet animates out
              // leaves the sheet stuck on screen (web). removeFor stays set until the next open.
              setRemoveOpen(false);
            } catch (e) {
              setBusy(false);
              notify(errorMessage(e, t), 'error');
            }
          }}
        />
      </BottomSheet>

      <BottomSheet
        visible={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title={t('profile.invite')}
      >
        <TextField
          label={t('profile.invitePhone')}
          value={invitePhone}
          onChangeText={setInvitePhone}
          keyboardType="phone-pad"
          error={inviteError}
        />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {ROLES.filter((r) => r !== 'ADMIN').map((r) => (
            <Chip
              key={r}
              label={t(`profile.roles.${r}`)}
              selected={inviteRole === r}
              onPress={() => setInviteRole(r)}
            />
          ))}
        </View>
        <Button label={t('common.add')} onPress={invite} />
      </BottomSheet>

      <BottomSheet
        visible={linkOpen}
        onClose={() => setLinkOpen(false)}
        title={t('addDependent.consentTitle')}
      >
        <Text variant="bodyLarge">{t('addDependent.consentBody')}</Text>
        <TextField
          label={t('addDependent.phone')}
          value={linkPhone}
          onChangeText={setLinkPhone}
          keyboardType="phone-pad"
          error={linkSent ? null : linkError}
        />
        {!linkSent ? (
          <Button
            label={t('addDependent.consentSend')}
            onPress={async () => {
              const m = normalizeBdMsisdn(linkPhone);
              if (!m) return setLinkError(t('auth.phone.invalid'));
              try {
                await api.circles.requestLink(profile.id, m);
                setLinkSent(true);
                setLinkError(null);
              } catch (e) {
                setLinkError(errorMessage(e, t));
              }
            }}
          />
        ) : (
          <>
            <TextField
              label={t('auth.otp.label')}
              value={linkOtp}
              onChangeText={(v) => setLinkOtp(cleanOtp(v))}
              keyboardType="number-pad"
              error={linkError}
            />
            <Button
              label={t('addDependent.consentVerify')}
              disabled={!isOtpComplete(linkOtp)}
              onPress={async () => {
                try {
                  await api.circles.verifyLink(
                    profile.id,
                    normalizeBdMsisdn(linkPhone) ?? linkPhone,
                    linkOtp,
                  );
                  await refresh();
                  setLinkOpen(false);
                  setLinkSent(false);
                  setLinkOtp('');
                } catch (e) {
                  setLinkError(errorMessage(e, t));
                }
              }}
            />
          </>
        )}
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  hero: {
    alignItems: 'center',
    gap: 8,
    padding: 20,
    borderRadius: radius.xl,
    backgroundColor: tints.mint.bg,
  },
  heroBadges: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
});
