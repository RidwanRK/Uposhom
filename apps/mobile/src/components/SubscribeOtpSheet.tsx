import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../api/client';
import { api } from '../api/endpoints';
import { useT } from '../i18n';
import { useSession } from '../store/session';
import { toBn, toLatinDigits } from '../utils/bangla';
import { errorMessage } from '../utils/errors';
import { OTP_LENGTH, cleanOtp, isOtpComplete } from '../utils/otp';
import { maskMsisdn, normalizeBdMsisdn } from '../utils/phone';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { colors } from '../theme/colors';
import { Text } from './Text';
import { TextField } from './TextField';

/** The server's codes last five minutes; a little less, so a reopened sheet never shows a dead code. */
const CODE_REUSE_MS = 4 * 60 * 1000;

/** 8801XXXXXXXXX (as the server stores it) to 01XXXXXXXXX (as people type it). */
const localForm = (msisdn: string) => (msisdn.startsWith('880') ? msisdn.slice(2) : msisdn);

/**
 * Premium subscription by OTP (Applink OTP API). Accounts sign in by email, so this is where the
 * number to bill is asked. Step 1: the number; the server records the consent the person ticked and
 * Applink texts a code to that number. Step 2: the code; a successful check binds the number to the
 * account and activates the subscription. Once a number is verified on the account it is the only
 * one accepted, so it is filled in and locked. Premium itself only shows once the server's own
 * record says ACTIVE.
 */
export function SubscribeOtpSheet({
  visible,
  consentWording,
  onClose,
  onDone,
}: {
  visible: boolean;
  /** The exact wording on screen, stored as the consent evidence. */
  consentWording: string;
  onClose: () => void;
  /** The code was accepted: the caller refreshes the subscription status. */
  onDone: () => void;
}) {
  const t = useT();
  const verified = useSession((s) => s.user?.msisdn ?? null);
  const updateUser = useSession((s) => s.updateUser);
  const locked = verified !== null;
  const [phone, setPhone] = useState(verified ? localForm(verified) : '');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Where and when the last code went. Reopening the sheet soon after must not send a second SMS:
  // codes are paid, rate limited, and Applink may refuse a second one while the first is valid.
  const last = useRef<{ to: string; at: number } | null>(null);

  useEffect(() => {
    if (!visible) return;
    if (verified) setPhone(localForm(verified));
    const recent = last.current && Date.now() - last.current.at < CODE_REUSE_MS;
    setSentTo(recent ? last.current!.to : null);
    setOtp('');
    setError(null);
    setPhoneError(null);
  }, [visible, verified]);

  const send = async () => {
    const msisdn = normalizeBdMsisdn(phone);
    if (!msisdn) {
      setPhoneError(t('auth.phone.invalid'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.billing.requestSubscribeOtp(msisdn, consentWording);
      last.current = { to: msisdn, at: Date.now() };
      setSentTo(msisdn);
    } catch (e) {
      setError(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    if (!sentTo) return;
    setBusy(true);
    setError(null);
    try {
      await api.billing.verifySubscribeOtp(sentTo, toLatinDigits(otp));
      last.current = null; // the code is used up
      // The number is now bound to the account: later visits show it filled in and locked.
      await updateUser({ msisdn: `88${sentTo}` });
      onDone();
    } catch (e) {
      // An expired code cannot be retried: offer to send a new one.
      if (e instanceof ApiError && e.code === 'OTP_EXPIRED') {
        last.current = null;
        setSentTo(null);
      }
      setError(errorMessage(e, t));
      setOtp('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet visible={visible} onClose={onClose} title={t('premium.otpTitle')}>
      {!sentTo ? (
        <>
          <Text variant="bodyLarge">{t('premium.otpBody')}</Text>
          <TextField
            label={t('premium.phoneLabel')}
            value={phone}
            onChangeText={(v) => {
              setPhone(v);
              setPhoneError(null);
              setError(null);
            }}
            editable={!locked}
            keyboardType="phone-pad"
            placeholder={t('auth.phone.placeholder')}
            maxLength={18}
            autoComplete="tel"
            hint={locked ? t('premium.phoneLocked') : undefined}
            error={phoneError}
            style={{ fontSize: 22, letterSpacing: 1 }}
          />
          <Button
            label={t('premium.otpSend')}
            loading={busy}
            disabled={phone.trim().length < 4}
            onPress={send}
          />
        </>
      ) : (
        <>
          <Text variant="bodyLarge">
            {t('premium.otpCodeBody', { phone: toBn(maskMsisdn(sentTo)) })}
          </Text>
          <TextField
            value={otp}
            onChangeText={(v) => setOtp(cleanOtp(v))}
            keyboardType="number-pad"
            maxLength={OTP_LENGTH}
            autoFocus
            error={error}
            accessibilityLabel={t('auth.otp.smsLabel', { n: toBn(OTP_LENGTH) })}
            style={{ fontSize: 28, textAlign: 'center', letterSpacing: 8 }}
          />
          <Button
            label={t('premium.otpVerify')}
            loading={busy}
            disabled={!isOtpComplete(otp)}
            onPress={verify}
          />
          {!locked ? (
            <Button
              label={t('premium.changeNumber')}
              variant="ghost"
              onPress={() => {
                last.current = null;
                setSentTo(null);
                setOtp('');
                setError(null);
              }}
            />
          ) : null}
        </>
      )}
      {!sentTo && error ? (
        <Text variant="bodyMedium" style={{ color: colors.emergency }}>
          {error}
        </Text>
      ) : null}
    </BottomSheet>
  );
}
