import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '../i18n';
import { useAlerts, useMemberPhone } from '../hooks/queries';
import { colors } from '../theme/colors';
import { MIN_TOUCH } from '../theme/spacing';
import { AccountMenu } from './AccountMenu';
import { ContourLines, Wave } from './Decor';
import { IconButton } from './IconButton';
import { MemberSheet } from './MemberSheet';
import { ProfileSwitcher } from './ProfileSwitcher';

/**
 * The shared TopBar of the family tabs (design.md, redesign/home_dashboard): an emerald panel with
 * faint contour lines and the drifting wave edge. On the left the white profile pill: whose routine
 * this is, with a crown for a Premium account, and for the owner a dropdown to switch family member.
 * On the right the frosted bell and the ☰ tile that opens the account panel (profile, settings,
 * Premium). Scanning and asking about medicines live on Home and Vault, not up here.
 */
export function TopBar() {
  const t = useT();
  const { data } = useAlerts();
  const { member, memberProfile } = useMemberPhone();
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const unread = (data?.alerts ?? []).filter((a) => !a.acknowledged).length;

  return (
    <View style={styles.wrap}>
      <StatusBar style="light" />
      <View style={styles.green}>
        <ContourLines />
        <SafeAreaView edges={['top']}>
          <View style={styles.row}>
            <ProfileSwitcher />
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
                  icon="bell-outline"
                  label={t('topBar.bell')}
                  badge={unread}
                  onPress={() => router.push('/alerts')}
                />
                <IconButton
                  tone="glass"
                  icon="menu"
                  label={t('topBar.menu')}
                  onPress={() => setAccountOpen(true)}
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
      ) : (
        <AccountMenu visible={accountOpen} onClose={() => setAccountOpen(false)} />
      )}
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
});
