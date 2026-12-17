import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { CreateMemberCodeResponse, MemberDevice, Profile } from '@uposhom/shared';
import { api } from '../api/endpoints';
import { useT } from '../i18n';
import { colors } from '../theme/colors';
import { radius } from '../theme/spacing';
import { toBn } from '../utils/bangla';
import { formatTimeBn, relativeAgoBn } from '../utils/dates';
import { errorMessage } from '../utils/errors';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { Card } from './Card';
import { Chip } from './Chip';
import { IconTile, SectionTitle } from './Misc';
import { Text } from './Text';
import { useNotify } from './Toast';
import { TourTarget } from './TourTarget';

const key = (profileId: string) => ['memberDevices', profileId] as const;

type Mode =
  | { kind: 'create' }
  | { kind: 'code'; res: CreateMemberCodeResponse }
  | { kind: 'edit'; device: MemberDevice }
  | { kind: 'remove'; device: MemberDevice };

/**
 * On a member's page, for the admin: connect the member's own phone with a one-time code, choose
 * who else that phone may see, and disconnect it. The server enforces all of it (members.ts): the
 * member's phone never holds the admin's account.
 */
export function MemberPhones({ profile, others }: { profile: Profile; others: Profile[] }) {
  const t = useT();
  const qc = useQueryClient();
  const notify = useNotify();
  const devices = useQuery({
    queryKey: key(profile.id),
    queryFn: () => api.circles.memberDevices(profile.id),
  });
  const [mode, setMode] = useState<Mode>({ kind: 'create' });
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const nameOf = (id: string) => others.find((o) => o.id === id)?.name;
  const show = (m: Mode, pick: string[] = []) => {
    setMode(m);
    setPicked(pick);
    setOpen(true);
  };
  const refresh = () => qc.invalidateQueries({ queryKey: key(profile.id) });

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch (e) {
      notify(errorMessage(e, t), 'error');
    } finally {
      setBusy(false);
    }
  };

  const connected = (devices.data?.devices ?? []).filter((d) => d.status === 'CONNECTED');
  const pending = (devices.data?.devices ?? []).some((d) => d.status === 'PENDING');

  const chips =
    others.length > 0 ? (
      <View style={{ gap: 8 }}>
        <Text variant="titleMedium">{t('member.alsoSeesTitle', { name: profile.name })}</Text>
        <Text variant="caption">{t('member.alsoSeesHint')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {others.map((o) => {
            const on = picked.includes(o.id);
            return (
              <Chip
                key={o.id}
                label={o.name}
                selected={on}
                onPress={() =>
                  setPicked(on ? picked.filter((x) => x !== o.id) : [...picked, o.id])
                }
              />
            );
          })}
        </View>
      </View>
    ) : null;

  return (
    <Card style={{ gap: 10 }}>
      <SectionTitle>{t('member.section')}</SectionTitle>
      <Text variant="caption">{t('member.sectionHint', { name: profile.name })}</Text>

      {connected.map((d) => (
        <View key={d.id} style={styles.row}>
          <IconTile icon="cellphone-check" tint="mint" size={44} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="titleMedium">{t('member.connected')}</Text>
            <Text variant="caption">
              {d.lastSeenAt ? t('member.lastSeen', { when: relativeAgoBn(d.lastSeenAt) }) : ''}
            </Text>
            <Text variant="caption">
              {d.alsoSees.length
                ? t('member.alsoSeesList', {
                    names: d.alsoSees.map(nameOf).filter(Boolean).join(', '),
                  })
                : t('member.onlyOwn')}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
              <Button
                label={t('member.change')}
                variant="secondary"
                fullWidth={false}
                onPress={() => show({ kind: 'edit', device: d }, d.alsoSees)}
              />
              <Button
                label={t('member.disconnect')}
                variant="ghost"
                fullWidth={false}
                onPress={() => show({ kind: 'remove', device: d })}
              />
            </View>
          </View>
        </View>
      ))}
      {pending ? <Text variant="caption">{t('member.pendingNote')}</Text> : null}

      <TourTarget id="profile.phone">
        <Button
          label={connected.length ? t('member.connectAnother') : t('member.getCode')}
          icon="cellphone-link"
          variant="secondary"
          onPress={() => show({ kind: 'create' })}
        />
      </TourTarget>

      <BottomSheet
        visible={open}
        onClose={() => setOpen(false)}
        title={
          mode.kind === 'code'
            ? t('member.codeReadyTitle')
            : mode.kind === 'remove'
              ? t('member.disconnectTitle')
              : mode.kind === 'edit'
                ? t('member.change')
                : t('member.getCode')
        }
      >
        {mode.kind === 'create' ? (
          <>
            <Text variant="bodyLarge">{t('member.createBody', { name: profile.name })}</Text>
            {chips}
            <Button
              label={t('member.makeCode')}
              icon="numeric"
              loading={busy}
              onPress={() =>
                run(async () => {
                  const res = await api.circles.createMemberCode(profile.id, picked);
                  setMode({ kind: 'code', res });
                  void refresh();
                })
              }
            />
          </>
        ) : null}

        {mode.kind === 'code' ? (
          <>
            <Text variant="bodyLarge">{t('member.codeSteps', { name: profile.name })}</Text>
            <View style={styles.codeBox} accessibilityLabel={mode.res.code.split('').join(' ')}>
              <Text variant="numberLarge" style={styles.code}>
                {toBn(mode.res.code.slice(0, 3))} {toBn(mode.res.code.slice(3))}
              </Text>
            </View>
            <Text variant="caption" style={{ textAlign: 'center' }}>
              {t('member.codeExpires', { time: formatTimeBn(mode.res.expiresAt) })}
            </Text>
            <Button label={t('common.ok')} onPress={() => setOpen(false)} />
          </>
        ) : null}

        {mode.kind === 'edit' ? (
          <>
            {chips}
            <Button
              label={t('member.save')}
              loading={busy}
              onPress={() =>
                run(async () => {
                  await api.circles.updateMemberDevice(mode.device.id, picked);
                  await refresh();
                  setOpen(false);
                })
              }
            />
          </>
        ) : null}

        {mode.kind === 'remove' ? (
          <>
            <Text variant="bodyLarge">{t('member.disconnectAdminBody', { name: profile.name })}</Text>
            <Button
              label={t('member.disconnect')}
              icon="link-variant-off"
              variant="danger"
              loading={busy}
              onPress={() =>
                run(async () => {
                  await api.circles.removeMemberDevice(mode.device.id);
                  await refresh();
                  setOpen(false);
                })
              }
            />
          </>
        ) : null}
      </BottomSheet>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 12,
    padding: 10,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  codeBox: {
    alignItems: 'center',
    paddingVertical: 18,
    borderRadius: radius.lg,
    backgroundColor: colors.tintMint,
  },
  code: { letterSpacing: 6, fontSize: 40, lineHeight: 52, color: colors.primary },
});
