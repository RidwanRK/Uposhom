import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { api } from '../src/api/endpoints';
import { BottomSheet } from '../src/components/BottomSheet';
import { Button } from '../src/components/Button';
import { Card } from '../src/components/Card';
import { Header } from '../src/components/Header';
import { Icon, type IconName } from '../src/components/Icon';
import { Badge } from '../src/components/Chip';
import { Banner, IconTile, SectionTitle } from '../src/components/Misc';
import { Screen } from '../src/components/Screen';
import { Segmented } from '../src/components/Segmented';
import { StepUpSheet } from '../src/components/StepUpSheet';
import { Switch56 } from '../src/components/Switch56';
import { Text } from '../src/components/Text';
import { TourTarget } from '../src/components/TourTarget';
import { replayGuide, useGuide } from '../src/hooks/useGuide';
import { Divider } from '../src/components/ui/divider';
import { Pressable } from '../src/components/ui/pressable';
import { cache } from '../src/db/cache';
import {
  invalidateSubscriptionDependents,
  qk,
  useEntitlements,
  useSubscription,
} from '../src/hooks/queries';
import { useT } from '../src/i18n';
import {
  cancelAllReminders,
  getReminderHealth,
  refreshReminders,
  type ReminderHealth,
} from '../src/notifications/reminders';
import { useSession } from '../src/store/session';
import { useSettings } from '../src/store/settings';
import { colors, type TintName } from '../src/theme/colors';
import { MIN_TOUCH } from '../src/theme/spacing';
import { toBn } from '../src/utils/bangla';
import { errorMessage } from '../src/utils/errors';
import { deletePhotos } from '../src/utils/prescriptionPhotos';

/** Screen 15: Settings. Reminders, discreet SMS, text size, subscription, privacy, help, sign out. */
export default function Settings() {
  const t = useT();
  const qc = useQueryClient();
  const user = useSession((s) => s.user);
  const clear = useSession((s) => s.clear);
  const largeText = useSettings((s) => s.largeText);
  const setLargeText = useSettings((s) => s.setLargeText);
  const readAloud = useSettings((s) => s.readAloud);
  const setReadAloud = useSettings((s) => s.setReadAloud);
  const language = useSettings((s) => s.language);
  const setLanguage = useSettings((s) => s.setLanguage);
  const reminderStyle = useSettings((s) => s.reminderStyle);
  const setReminderStyle = useSettings((s) => s.setReminderStyle);
  const [health, setHealth] = useState<ReminderHealth | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'signOut' | 'stopSms' | 'delete' | null>(null);
  const [stepUp, setStepUp] = useState(false);

  const entitlements = useEntitlements();
  const subscription = useSubscription();
  // A Pharmacy account has no doses or reminders: the reminder settings and usage are not its own.
  const isPharmacy = user?.role === 'PHARMACY_OWNER';
  const settings = useQuery({
    queryKey: qk.settings,
    queryFn: () => api.account.getSettings(),
    enabled: !isPharmacy,
  });
  const update = useMutation({
    mutationFn: (b: Partial<{ discreetSms: boolean; smsReminders: boolean }>) =>
      api.account.putSettings(b),
    onSuccess: (data) => qc.setQueryData(qk.settings, data),
    onError: (e) => setMessage(errorMessage(e, t)),
  });

  useFocusEffect(
    useCallback(() => {
      void getReminderHealth().then(setHealth);
    }, []),
  );

  const premium = entitlements.data?.tier === 'PREMIUM' || subscription.data?.status === 'ACTIVE';

  const endSession = async (afterDelete = false) => {
    await cache.clear();
    if (afterDelete) {
      await deletePhotos();
      await useSession.getState().forgetAccount();
    }
    await clear();
    await cancelAllReminders().catch(() => undefined);
    // Signed out: offer this account again (password only). Deleted: back to the start.
    router.replace(afterDelete ? '/(auth)/account-type' : '/(auth)/sign-in');
  };

  const signOut = async () => {
    try {
      await api.auth.logout(useSession.getState().refreshToken);
    } catch {
      // sign out on this phone even if the server cannot be reached
    }
    await endSession();
  };

  const stopSms = async () => {
    setConfirm(null);
    setMessage(null);
    try {
      await api.account.optOut('SMS');
      setMessage(t('settings.stopSmsDone'));
      void qc.invalidateQueries({ queryKey: qk.subscription });
      invalidateSubscriptionDependents(qc);
    } catch (e) {
      setMessage(errorMessage(e, t));
    }
  };

  const deleteAll = async (token: string) => {
    setStepUp(false);
    try {
      await api.account.deleteAll(token);
      await endSession(true);
    } catch (e) {
      setMessage(errorMessage(e, t));
    }
  };

  useGuide('settings');

  const notifOk = !!health && !health.supported ? null : health?.notifications;

  return (
    <>
      <Header title={t('settings.title')} />
      <Screen edges={['bottom']}>
        {message ? <Banner icon="information-outline" tone="mint" text={message} /> : null}

        {isPharmacy ? null : (
          <>
            <SectionTitle>{t('settings.reminders')}</SectionTitle>
            <Card style={{ gap: 6 }}>
              <Row
                icon="bell-outline"
                tint="sun"
                label={t('settings.notifications')}
                value={
                  notifOk == null ? '—' : notifOk ? t('settings.granted') : t('settings.denied')
                }
                ok={notifOk}
              />
              <TourTarget id="settings.style" style={{ gap: 8 }}>
                <Text variant="titleMedium">{t('settings.reminderType')}</Text>
                <Segmented
                  options={[
                    { value: 'alarm', label: t('reminderStyle.alarmTitle') },
                    { value: 'notification', label: t('reminderStyle.notificationTitle') },
                  ]}
                  value={reminderStyle}
                  onChange={(style) => {
                    if (style === reminderStyle) return;
                    setReminderStyle(style);
                    // Every waiting reminder is set again in the new kind.
                    void refreshReminders();
                  }}
                />
                <Text variant="caption">{t('settings.reminderTypeHint')}</Text>
              </TourTarget>
              <TourTarget id="settings.battery">
                <Button
                  label={t('settings.fixBattery')}
                  variant="secondary"
                  icon="battery-heart-outline"
                  onPress={() => router.push('/battery-setup')}
                />
              </TourTarget>
              <TourTarget id="settings.sms">
                <Switch56
                  value={settings.data?.smsReminders ?? true}
                  onValueChange={(v) => update.mutate({ smsReminders: v })}
                  label={t('settings.sms')}
                  disabled={!settings.data}
                />
              </TourTarget>
              <TourTarget id="settings.discreet">
                <Switch56
                  value={settings.data?.discreetSms ?? false}
                  onValueChange={(v) => update.mutate({ discreetSms: v })}
                  label={t('settings.discreet')}
                  hint={t('settings.discreetHint')}
                  disabled={!settings.data}
                />
              </TourTarget>
            </Card>
          </>
        )}

        <SectionTitle>{t('settings.language')}</SectionTitle>
        <Card style={{ gap: 6 }}>
          <View
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: MIN_TOUCH }}
          >
            <IconTile icon="translate" tint="sky" size={44} />
            <Text variant="titleMedium" style={{ flex: 1 }}>
              {t('settings.languageLabel')}
            </Text>
          </View>
          {/* Each option is written in its own language so it can be found from either one. */}
          <TourTarget id="settings.language">
            <Segmented
              options={[
                { value: 'bn', label: 'বাংলা' },
                { value: 'en', label: 'English' },
              ]}
              value={language}
              onChange={(lang) => {
                if (lang === language) return;
                setLanguage(lang);
                // Refetch so reminders are rebuilt in the new language and screens pick up new text.
                void qc.invalidateQueries();
              }}
            />
          </TourTarget>
          <Text variant="caption">{t('settings.languageHint')}</Text>
          <TourTarget id="settings.largeText">
            <Switch56
              value={largeText}
              onValueChange={setLargeText}
              label={t('settings.largeText')}
            />
          </TourTarget>
          {isPharmacy ? null : (
            <TourTarget id="settings.readAloud">
              <Switch56
                value={readAloud}
                onValueChange={setReadAloud}
                label={t('settings.readAloud')}
                hint={t('settings.readAloudHint')}
              />
            </TourTarget>
          )}
        </Card>

        <SectionTitle>{t('settings.subscription')}</SectionTitle>
        <TourTarget id="settings.plan">
          <Card style={{ gap: 10 }}>
            <Row
              icon="crown-outline"
              tint="peach"
              label={t('settings.plan')}
              value={premium ? t('settings.planPremium') : t('settings.planFree')}
              ok={premium ? true : null}
            />
            <Button
              label={premium ? t('premium.cancel') : t('common.premiumTake')}
              variant={premium ? 'secondary' : 'primary'}
              onPress={() =>
                router.push(
                  user?.role === 'PHARMACY_OWNER' ? '/(pharmacy)/subscription' : '/premium',
                )
              }
            />
            {entitlements.data && !isPharmacy ? (
              <View style={{ gap: 2 }}>
                <Text variant="titleMedium">{t('settings.usage')}</Text>
                <Text variant="bodyMedium">
                  {t('settings.scans')}: {toBn(entitlements.data.scans.used)} /{' '}
                  {toBn(entitlements.data.scans.limit)}
                </Text>
                <Text variant="bodyMedium">
                  {t('settings.smsUsed')}: {toBn(entitlements.data.sms.used)} /{' '}
                  {toBn(entitlements.data.sms.limit)}
                </Text>
              </View>
            ) : null}
          </Card>
        </TourTarget>

        <SectionTitle>{t('settings.help')}</SectionTitle>
        <Card style={{ paddingVertical: 6 }}>
          <LinkRow
            icon="gesture-tap-button"
            tint="sun"
            label={t('guide.replay')}
            onPress={replayGuide}
          />
          <Divider style={ROW_INDENT} />
          {isPharmacy ? null : (
            <>
              <LinkRow
                icon="clipboard-text-outline"
                tint="peach"
                label={t('order.myOrders')}
                onPress={() => router.push('/orders')}
              />
              <Divider style={ROW_INDENT} />
            </>
          )}
          <LinkRow
            icon="lifebuoy"
            tint="mint"
            label={t('settings.support')}
            onPress={() => router.push('/legal/support')}
          />
          <Divider style={ROW_INDENT} />
          <LinkRow
            icon="file-document-outline"
            tint="sky"
            label={t('settings.terms')}
            onPress={() => router.push('/legal/terms')}
          />
          <Divider style={ROW_INDENT} />
          <LinkRow
            icon="shield-lock-outline"
            tint="lilac"
            label={t('settings.privacyPolicy')}
            onPress={() => router.push('/legal/privacy')}
          />
          {user?.isAdmin ? (
            <>
              <Divider style={ROW_INDENT} />
              <LinkRow
                icon="console"
                tint="sun"
                label={t('settings.developer')}
                onPress={() => router.push('/admin/traces')}
              />
            </>
          ) : null}
        </Card>

        <TourTarget id="settings.signOut">
          <Button
            label={t('settings.signOut')}
            variant="secondary"
            icon="logout"
            onPress={() => setConfirm('signOut')}
          />
        </TourTarget>

        {/* Hard-to-undo actions last, apart from everything else, each behind a confirmation. */}
        <SectionTitle>{t('settings.privacy')}</SectionTitle>
        <Card style={{ paddingVertical: 6 }}>
          <TourTarget id="settings.stopSms">
            <LinkRow
              icon="message-off-outline"
              tint="sun"
              label={t('settings.stopSms')}
              onPress={() => setConfirm('stopSms')}
            />
          </TourTarget>
          <Divider style={ROW_INDENT} />
          <TourTarget id="settings.delete">
            <LinkRow
              icon="delete-forever-outline"
              tint="rose"
              label={t('settings.deleteAll')}
              danger
              onPress={() => setConfirm('delete')}
            />
          </TourTarget>
        </Card>
      </Screen>

      <BottomSheet
        visible={confirm === 'signOut'}
        onClose={() => setConfirm(null)}
        title={t('settings.signOut')}
        footer={
          <>
            <Button
              label={t('settings.signOut')}
              variant="danger"
              icon="logout"
              onPress={signOut}
            />
            <Button label={t('common.cancel')} variant="ghost" onPress={() => setConfirm(null)} />
          </>
        }
      >
        <Text variant="bodyLarge">{t('settings.signOutConfirm')}</Text>
      </BottomSheet>

      <BottomSheet
        visible={confirm === 'stopSms'}
        onClose={() => setConfirm(null)}
        title={t('settings.stopSms')}
        footer={
          <>
            <Button label={t('settings.stopSms')} variant="danger" onPress={stopSms} />
            <Button label={t('common.cancel')} variant="ghost" onPress={() => setConfirm(null)} />
          </>
        }
      >
        <Text variant="bodyLarge">{t('settings.stopSmsConfirm')}</Text>
      </BottomSheet>

      <BottomSheet
        visible={confirm === 'delete'}
        onClose={() => setConfirm(null)}
        title={t('settings.deleteAll')}
        footer={
          <>
            <Button
              label={t('settings.deleteAll')}
              variant="danger"
              icon="delete-forever-outline"
              onPress={() => {
                setConfirm(null);
                setStepUp(true);
              }}
            />
            <Button label={t('common.cancel')} variant="ghost" onPress={() => setConfirm(null)} />
          </>
        }
      >
        <Text variant="bodyLarge">{t('settings.deleteBody')}</Text>
      </BottomSheet>

      {/* Deleting everything needs a fresh code to the signed-in number first. */}
      <StepUpSheet visible={stepUp} onClose={() => setStepUp(false)} onToken={deleteAll} />
    </>
  );
}

function Row({
  icon,
  tint,
  label,
  value,
  ok,
}: {
  icon: IconName;
  tint: TintName;
  label: string;
  value: string;
  /** true: green, false: amber warning, null or undefined: neutral grey. */
  ok?: boolean | null;
}) {
  return (
    <View style={{ minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <IconTile icon={icon} tint={tint} size={44} />
      <Text variant="titleMedium" style={{ flex: 1 }}>
        {label}
      </Text>
      <View>
        <Badge label={value} tone={ok == null ? 'gray' : ok ? 'green' : 'amber'} />
      </View>
    </View>
  );
}

function LinkRow({
  icon,
  tint,
  label,
  onPress,
  danger,
}: {
  icon: IconName;
  tint: TintName;
  label: string;
  onPress: () => void;
  /** Red label for an action that cannot be undone. */
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{ minHeight: MIN_TOUCH + 4, flexDirection: 'row', alignItems: 'center', gap: 12 }}
    >
      <IconTile icon={icon} tint={tint} size={44} />
      <Text
        variant="titleMedium"
        style={{ flex: 1, color: danger ? colors.emergency : colors.onSurface }}
      >
        {label}
      </Text>
      <Icon name="chevron-right" size={24} color="onSurfaceVariant" />
    </Pressable>
  );
}

/** Row separators start after the 44dp icon tile and its gap, in line with the label. */
const ROW_INDENT = { marginLeft: 56 };
