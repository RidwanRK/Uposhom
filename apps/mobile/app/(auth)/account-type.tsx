import { useState } from 'react';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Button } from '../../src/components/Button';
import { LogoMark } from '../../src/components/Decor';
import { HeroLayout } from '../../src/components/HeroLayout';
import { Icon, type IconName } from '../../src/components/Icon';
import { Text } from '../../src/components/Text';
import { useT } from '../../src/i18n';
import { useSession } from '../../src/store/session';
import { colors, themedStyles } from '../../src/theme/colors';
import { MIN_TOUCH, radius } from '../../src/theme/spacing';
import { useTheme } from '../../src/theme/useTheme';

/**
 * Sign-up step 1: account type (one account per number, family OR pharmacy). One question per
 * screen. Decides 4 tabs or the pharmacy 3 tabs.
 */
export default function AccountType() {
  useTheme();
  const t = useT();
  const setType = useSession((s) => s.setPendingAccountType);
  const choose = (type: 'INDIVIDUAL' | 'PHARMACY') => {
    setType(type);
    router.push('/(auth)/signup');
  };
  return (
    <HeroLayout
      hero={
        <>
          <LogoMark size={60} />
          <Text variant="display" color="accent" accessibilityRole="header">
            {t('common.appName')}
          </Text>
          <Text variant="headlineSmall">{t('common.tagline')}</Text>
        </>
      }
    >
      <Text variant="bodyLarge" color="onSurfaceVariant">
        {t('auth.accountType.title')}
      </Text>
      <TypeCard
        featured
        icon="account-heart-outline"
        title={t('auth.accountType.family')}
        sub={t('auth.accountType.familySub')}
        onPress={() => choose('INDIVIDUAL')}
      />
      <TypeCard
        icon="storefront-outline"
        title={t('auth.accountType.pharmacy')}
        sub={t('auth.accountType.pharmacySub')}
        onPress={() => choose('PHARMACY')}
      />
      <Button
        label={t('auth.signIn.haveAccount')}
        variant="ghost"
        onPress={() => router.push('/(auth)/sign-in')}
      />
    </HeroLayout>
  );
}

function TypeCard({
  icon,
  title,
  sub,
  onPress,
  featured,
}: {
  icon: IconName;
  title: string;
  sub: string;
  onPress: () => void;
  featured?: boolean;
}) {
  useTheme();
  const [pressed, setPressed] = useState(false);
  const ink = featured ? colors.onPrimary : colors.onSurface;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      // A plain style array: NativeWind's Pressable wrapper can drop a style function.
      style={[
        styles.card,
        featured ? styles.cardLime : styles.cardSurface,
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.iconWrap, featured ? styles.iconOnLime : styles.iconOnSurface]}>
        <Icon name={icon} size={28} color={featured ? colors.onPrimary : colors.accent} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="titleMedium" style={{ color: ink }}>
          {title}
        </Text>
        <Text
          variant="bodyMedium"
          style={{ color: featured ? colors.onPrimary : undefined, opacity: featured ? 0.78 : 1 }}
        >
          {sub}
        </Text>
      </View>
      <View style={[styles.go, featured ? styles.goOnLime : styles.goOnSurface]}>
        <Icon name="arrow-right" size={22} color={featured ? colors.primary : colors.onPrimary} />
      </View>
    </Pressable>
  );
}

const styles = themedStyles(() => ({
  card: {
    minHeight: MIN_TOUCH * 1.8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: radius.xl,
  },
  cardLime: { backgroundColor: colors.primary },
  cardSurface: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.outlineSoft },
  pressed: { opacity: 0.88, transform: [{ scale: 0.985 }] },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconOnLime: { backgroundColor: 'rgba(20,26,10,0.12)' },
  iconOnSurface: { backgroundColor: colors.surfaceVariant },
  go: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goOnLime: { backgroundColor: colors.onPrimary },
  goOnSurface: { backgroundColor: colors.primary },
}));
