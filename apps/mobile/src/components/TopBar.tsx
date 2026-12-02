import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '../i18n';
import { useActiveProfile, useAlerts, useDeviceLock } from '../hooks/queries';
import { colors } from '../theme/colors';
import { MIN_TOUCH, radius } from '../theme/spacing';
import { BottomSheet } from './BottomSheet';
import { ContourLines, Wave } from './Decor';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { Avatar } from './Misc';
import { Text } from './Text';
import { UnlockSheet } from './UnlockSheet';

/**
 * UPOSHOM top app bar (design.md section 5): dependent switcher, mic, bell with count, scan camera.
 * A green panel with sand contour lines and a curved lower edge.
 */
export function TopBar() {
  const t = useT();
  const { profile, profiles, setActive } = useActiveProfile();
  const { data } = useAlerts();
  const { locked } = useDeviceLock();
  const [open, setOpen] = useState(false);
  const [unlockOpen, setUnlockOpen] = useState(false);
  const unread = (data?.alerts ?? []).filter((a) => !a.acknowledged).length;
  const canSwitch = profiles.length > 1;

  return (
    <View style={styles.wrap}>
      <StatusBar style="light" />
      <View style={styles.green}>
        <ContourLines opacity={0.22} />
        <SafeAreaView edges={['top']}>
          <View style={styles.row}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('topBar.switcher')}
              accessibilityState={{ disabled: !canSwitch }}
              onPress={() => canSwitch && setOpen(true)}
              style={styles.switcher}
            >
              <Avatar emoji={profile?.avatar} size={44} ring />
              <Text
                variant="titleMedium"
                style={{ color: colors.onPrimary, flexShrink: 1 }}
                numberOfLines={1}
              >
                {profile?.name ?? '…'}
              </Text>
              {canSwitch ? <Icon name="chevron-down" size={22} color="onPrimary" /> : null}
            </Pressable>
            <View style={{ flex: 1 }} />
            <IconButton
              tone="glass"
              icon="microphone-outline"
              label={t('topBar.mic')}
              onPress={() => router.push('/voice')}
            />
            {locked ? (
              // A phone kept for one member: no family alerts or scanning, only a way back out.
              <IconButton
                tone="glass"
                icon="lock-outline"
                label={t('deviceLock.unlock')}
                onPress={() => setUnlockOpen(true)}
              />
            ) : (
              <>
                <IconButton
                  tone="glass"
                  icon="bell-outline"
                  label={t('topBar.bell')}
                  badge={unread}
                  onPress={() => router.push('/alerts')}
                />
                <IconButton
                  tone="glass"
                  icon="camera-outline"
                  label={t('topBar.scan')}
                  onPress={() => router.push('/scan')}
                />
              </>
            )}
          </View>
        </SafeAreaView>
      </View>
      <Wave />
      <UnlockSheet visible={unlockOpen} onClose={() => setUnlockOpen(false)} />

      <BottomSheet visible={open} onClose={() => setOpen(false)} title={t('topBar.switcherTitle')}>
        {profiles.map((p) => {
          const current = p.id === profile?.id;
          return (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              accessibilityState={{ selected: current }}
              onPress={() => {
                setActive(p.id);
                setOpen(false);
              }}
              style={[styles.option, current && styles.optionOn]}
            >
              <Avatar emoji={p.avatar} />
              <Text variant="titleMedium" style={{ flex: 1 }}>
                {p.name}
              </Text>
              {current ? <Icon name="check-circle" size={26} color="primary" /> : null}
            </Pressable>
          );
        })}
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.background },
  green: { backgroundColor: colors.primary, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    paddingRight: 8,
    paddingTop: 6,
    minHeight: MIN_TOUCH + 8,
  },
  switcher: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: MIN_TOUCH,
    flexShrink: 1,
    maxWidth: '55%',
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: MIN_TOUCH + 8,
    padding: 10,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.outlineSoft,
  },
  optionOn: { backgroundColor: colors.mintTint, borderColor: colors.primary },
});
