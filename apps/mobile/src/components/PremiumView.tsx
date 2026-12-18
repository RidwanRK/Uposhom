import { useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { api } from '../api/endpoints';
import { BottomSheet } from '../components/BottomSheet';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ContourLines } from '../components/Decor';
import { Icon } from '../components/Icon';
import { Banner, ErrorState, Loading } from '../components/Misc';
import { SubscribeOtpSheet } from '../components/SubscribeOtpSheet';
import { Text } from '../components/Text';
import { TourTarget } from '../components/TourTarget';
import { PROFILE_LIMITS } from '@uposhom/shared';
import {
  invalidateSubscriptionDependents,
  useEntitlements,
  useSubscription,
} from '../hooks/queries';
import { useGuide } from '../hooks/useGuide';
import { trList, useT } from '../i18n';
import { useSession } from '../store/session';
import { colors } from '../theme/colors';
import { MIN_TOUCH, radius } from '../theme/spacing';
import { toBn } from '../utils/bangla';
import { errorMessage } from '../utils/errors';

/**
 * Screen 11: Premium upgrade and consent (also the pharmacy plan in the Subscription tab).
 * Nothing is requested until the unticked consent box is ticked. After confirming, Premium unlocks only
 * when the server's own subscription record says ACTIVE (this screen polls), never from the tap alone.
 */
export function PremiumView() {
  const t = useT();
  const qc = useQueryClient();
  const isPharmacy = useSession((s) => s.user?.role === 'PHARMACY_OWNER');
  const [waiting, setWaiting] = useState(false);
  const { data, isLoading, isError, error, refetch } = useSubscription(waiting);
  const { data: entitlements } = useEntitlements();
  const [agreed, setAgreed] = useState(false); // unticked by default
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [askCode, setAskCode] = useState(false);
  // The server keeps saying CANCELLED until the next subscription, so the notice is tied to the
  // cancellation made here: it goes on refresh, and on leaving (the pharmacy tab stays mounted).
  const [justCancelled, setJustCancelled] = useState(false);
  useFocusEffect(useCallback(() => () => setJustCancelled(false), []));

  const status = data?.status ?? 'INACTIVE';
  useGuide('premium', !!data && status !== 'ACTIVE' && status !== 'PENDING');

  // Keep polling while the carrier has not confirmed yet.
  useEffect(() => {
    setWaiting(status === 'PENDING');
    if (status === 'ACTIVE' || status === 'CANCELLED') {
      invalidateSubscriptionDependents(qc);
    }
  }, [status, qc]);

  // The code was accepted by Applink: refresh the server's own record. Premium shows only when it
  // says ACTIVE (or PENDING while the carrier settles it).
  const codeAccepted = async () => {
    setAskCode(false);
    setMessage(null);
    setJustCancelled(false);
    try {
      await refetch();
    } catch (e) {
      setMessage(errorMessage(e, t));
    }
  };

  const cancel = async () => {
    setConfirmCancel(false);
    setMessage(null);
    setBusy(true);
    try {
      await api.billing.unsubscribe();
      setJustCancelled(true);
      await refetch();
      invalidateSubscriptionDependents(qc);
      setAgreed(false);
    } catch (e) {
      setMessage(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  };

  if (isLoading && !data) return <Loading label={t('common.loading')} />;
  if (isError && !data) return <ErrorState error={error} onRetry={() => void refetch()} />;

  // Members from PROFILE_LIMITS; scans and SMS from the server's configured allowances. Without
  // those (an older server), the perks that need them are left out rather than guessed.
  const plans = entitlements?.plans;
  const perks = trList(isPharmacy ? 'premium.pharmacyPerks' : 'premium.perks', {
    members: toBn(PROFILE_LIMITS.premium),
    freeMembers: toBn(PROFILE_LIMITS.free),
    ...(plans
      ? {
          scans: toBn(plans.premium.scans),
          freeScans: toBn(plans.free.scans),
          sms: toBn(plans.premium.sms),
          freeSms: toBn(plans.free.sms),
        }
      : {}),
  }).filter((p) => !p.includes('{{'));
  // The price the server bills ('30.00' -> 30), so the consent shown and stored always matches it.
  const price = Number(data?.amount);
  const amount = toBn(Number.isFinite(price) && price > 0 ? price : 30);
  const consent = t('premium.consent', { amount });

  // Shown beside whichever button failed: subscribing or cancelling.
  const errorText = message ? (
    <Text
      variant="bodyMedium"
      style={{ color: colors.emergency }}
      accessibilityLiveRegion="assertive"
    >
      {message}
    </Text>
  ) : null;

  return (
    <View style={{ gap: 16 }}>
      <View style={styles.hero}>
        <ContourLines opacity={0.26} />
        <View style={styles.crown}>
          <Icon name="crown-outline" size={30} color="primary" />
        </View>
        {perks.map((p) => (
          <View key={p} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
            <Icon name="check-circle" size={24} color={colors.sand} />
            <Text variant="bodyLarge" style={{ flex: 1, color: colors.onPrimary }}>
              {p}
            </Text>
          </View>
        ))}
      </View>

      {status === 'ACTIVE' ? (
        <>
          <Banner icon="check-decagram" tone="mint" text={t('premium.active')} />
          {errorText}
          <Button
            label={t('premium.cancel')}
            variant="secondary"
            loading={busy}
            onPress={() => setConfirmCancel(true)}
          />
          <Text variant="caption">{t('premium.stopSms')}</Text>
        </>
      ) : status === 'PENDING' ? (
        <>
          <Banner icon="timer-sand" tone="mint" text={t('premium.pending')} />
          <Loading />
        </>
      ) : (
        <>
          {justCancelled && status === 'CANCELLED' ? (
            <Banner icon="information-outline" tone="mint" text={t('premium.cancelled')} />
          ) : null}
          <Card style={{ gap: 12 }}>
            <Text variant="titleMedium" accessibilityRole="header">
              {t(isPharmacy ? 'premium.pharmacyTitle' : 'premium.title')}
            </Text>
            <Text variant="bodyLarge" color="onSurface">
              {consent}
            </Text>
            <TourTarget id="premium.agree">
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: agreed }}
                onPress={() => setAgreed((v) => !v)}
                style={{
                  minHeight: MIN_TOUCH,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <View
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 8,
                    borderWidth: 3,
                    borderColor: colors.primary,
                    backgroundColor: agreed ? colors.primary : colors.surface,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {agreed ? <Icon name="check-bold" size={24} color="onPrimary" /> : null}
                </View>
                <Text variant="titleMedium" style={{ flex: 1 }}>
                  {t('premium.checkbox')}
                </Text>
              </Pressable>
            </TourTarget>
          </Card>
          {errorText}
          <TourTarget id="premium.start">
            <Button
              label={t('premium.confirm', { amount })}
              disabled={!agreed}
              loading={busy}
              onPress={() => setAskCode(true)}
            />
          </TourTarget>
        </>
      )}

      {/* The consent wording shown on screen is what is stored as evidence when the code is sent. */}
      <SubscribeOtpSheet
        visible={askCode}
        consentWording={consent}
        onClose={() => setAskCode(false)}
        onDone={codeAccepted}
      />

      <BottomSheet
        visible={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        title={t('premium.cancel')}
        footer={
          <>
            <Button label={t('premium.cancel')} variant="danger" onPress={cancel} />
            <Button
              label={t('common.back')}
              variant="ghost"
              onPress={() => setConfirmCancel(false)}
            />
          </>
        }
      >
        <Text variant="bodyLarge">{t('premium.cancelConfirm')}</Text>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    backgroundColor: colors.primary,
    borderRadius: radius.xl,
    padding: 20,
    gap: 12,
    overflow: 'hidden',
  },
  crown: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: colors.sand,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
});
