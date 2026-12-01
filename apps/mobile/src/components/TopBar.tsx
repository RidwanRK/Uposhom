import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '../i18n';
import { useActiveProfile, useAlerts } from '../hooks/queries';
import { colors, themedStyles } from '../theme/colors';
import { MIN_TOUCH, radius } from '../theme/spacing';
import { useTheme } from '../theme/useTheme';
import { BottomSheet } from './BottomSheet';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { Avatar } from './Misc';
import { Text } from './Text';
import { ThemedStatusBar } from './ThemedStatusBar';

/**
 * UPOSHOM top app bar (design.md section 5): dependent switcher, mic, bell with count, scan camera.
 * It has no panel of its own: it sits on the screen's glow.
 */
export function TopBar() {
  useTheme();
  const t = useT();
  const { profile, profiles, setActive } = useActiveProfile();
  const { data } = useAlerts();
  const [open, setOpen] = useState(false);
  const unread = (data?.alerts ?? []).filter((a) => !a.acknowledged).length;
  const canSwitch = profiles.length > 1;

  return (
    <View>
      <ThemedStatusBar />
      <SafeAreaView edges={['top']}>
        <View style={styles.row}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('topBar.switcher')}
            accessibilityState={{ disabled: !canSwitch }}
            onPress={() => canSwitch && setOpen(true)}
            style={styles.switcher}
          >
            <Avatar name={profile?.name} size={42} />
            <Text variant="titleMedium" style={{ flexShrink: 1 }} numberOfLines={1}>
              {profile?.name ?? '…'}
            </Text>
            {canSwitch ? <Icon name="chevron-down" size={20} color="onSurfaceVariant" /> : null}
          </Pressable>
          <View style={{ flex: 1 }} />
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
            tone="glass"
            icon="camera-outline"
            label={t('topBar.scan')}
            onPress={() => router.push('/scan')}
          />
        </View>
      </SafeAreaView>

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
              <Avatar name={p.name} />
              <Text variant="titleMedium" style={{ flex: 1 }}>
                {p.name}
              </Text>
              {current ? <Icon name="check-circle" size={26} color="accent" /> : null}
            </Pressable>
          );
        })}
      </BottomSheet>
    </View>
  );
}

const styles = themedStyles(() => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 20,
    paddingRight: 8,
    paddingTop: 4,
    minHeight: MIN_TOUCH + 8,
  },
  switcher: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: MIN_TOUCH,
    flexShrink: 1,
    maxWidth: '52%',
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
  optionOn: { backgroundColor: colors.mintTint, borderColor: colors.accent },
}));
