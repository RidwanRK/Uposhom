import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '../i18n';
import { useActiveProfile, useAlerts, useMemberPhone } from '../hooks/queries';
import { colors } from '../theme/colors';
import { BORDER_WIDTH, MIN_TOUCH, elevation, radius } from '../theme/spacing';
import { BottomSheet } from './BottomSheet';
import { ContourLines, Wave } from './Decor';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { Avatar } from './Misc';
import { MemberSheet } from './MemberSheet';
import { PressableScale } from './Motion';
import { Text } from './Text';

/**
 * The shared TopBar of the family tabs (design.md, redesign/home_dashboard): an emerald panel with
 * faint contour lines and the drifting wave edge. On the left a white profile pill (whose routine
 * this is, and that it can be switched); on the right frosted mic and bell tiles and a solid white
 * scan tile.
 */
export function TopBar() {
  const t = useT();
  const { profile, profiles, setActive } = useActiveProfile();
  const { data } = useAlerts();
  const { member, memberProfile } = useMemberPhone();
  const [open, setOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const unread = (data?.alerts ?? []).filter((a) => !a.acknowledged).length;
  const canSwitch = profiles.length > 1;

  return (
    <View style={styles.wrap}>
      <StatusBar style="light" />
      <View style={styles.green}>
        <ContourLines />
        <SafeAreaView edges={['top']}>
          <View style={styles.row}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={t('topBar.switcher')}
              accessibilityState={{ disabled: !canSwitch }}
              onPress={() => canSwitch && setOpen(true)}
              style={styles.switcher}
            >
              <Avatar
                emoji={profile?.avatar}
                size={40}
                bg={colors.tintSky}
                border={colors.outlineVariant}
              />
              <View style={{ flexShrink: 1 }}>
                <Text variant="labelLarge" style={{ color: colors.onSurface }} numberOfLines={1}>
                  {profile?.name ?? '…'}
                </Text>
                {canSwitch ? (
                  <Text variant="labelSmall" numberOfLines={1}>
                    {t('topBar.switcher')}
                  </Text>
                ) : null}
              </View>
              {canSwitch ? <Icon name="chevron-down" size={20} color="onSurfaceVariant" /> : null}
            </PressableScale>
            <View style={{ flex: 1 }} />
            {member ? (
              // A member's own phone: no family alerts, scanning or AI, just this phone's menu.
              <IconButton
                tone="glass"
                icon="cog-outline"
                label={t('member.menu')}
                onPress={() => setMenuOpen(true)}
              />
            ) : (
              <>
                <IconButton
                  tone="glass"
                  icon="microphone-outline"
                  label={t('topBar.mic')}
                  onPress={() => router.push('/voice')}
                />
                <IconButton
                  tone="glass"
                  icon="bell-outline"
                  label={t('topBar.bell')}
                  badge={unread}
                  onPress={() => router.push('/alerts')}
                />
                <IconButton
                  tone="solid"
                  icon="line-scan"
                  label={t('topBar.scan')}
                  onPress={() => router.push('/scan')}
                />
              </>
            )}
          </View>
        </SafeAreaView>
      </View>
      <Wave />
      {member ? (
        <MemberSheet
          visible={menuOpen}
          onClose={() => setMenuOpen(false)}
          name={memberProfile?.name ?? ''}
        />
      ) : null}

      <BottomSheet visible={open} onClose={() => setOpen(false)} title={t('topBar.switcherTitle')}>
        {profiles.map((p) => {
          const current = p.id === profile?.id;
          return (
            <PressableScale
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
            </PressableScale>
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
    gap: 4,
    paddingLeft: 20,
    paddingRight: 14,
    paddingTop: 12,
    paddingBottom: 4,
    minHeight: MIN_TOUCH + 8,
  },
  switcher: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: MIN_TOUCH,
    paddingLeft: 6,
    paddingRight: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceContainerLowest,
    flexShrink: 1,
    maxWidth: '58%',
    ...elevation.card,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: MIN_TOUCH + 8,
    padding: 10,
    borderRadius: radius.lg,
    borderWidth: BORDER_WIDTH,
    borderColor: colors.outlineVariant,
  },
  optionOn: { backgroundColor: colors.tintMint, borderColor: colors.primary },
});
