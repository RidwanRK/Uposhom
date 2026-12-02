import { useState } from 'react';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button } from '../../src/components/Button';
import { HeroArt } from '../../src/components/Decor';
import { HeroLayout } from '../../src/components/HeroLayout';
import { Icon, type IconName } from '../../src/components/Icon';
import { Segmented } from '../../src/components/Segmented';
import { Text } from '../../src/components/Text';
import { useT } from '../../src/i18n';
import { useSession } from '../../src/store/session';
import { useSettings } from '../../src/store/settings';
import { colors, tints, type TintName } from '../../src/theme/colors';
import { MIN_TOUCH, radius } from '../../src/theme/spacing';

/**
 * Sign-up step 1: account type (one account per number, family OR pharmacy). One question per
 * screen. Decides 4 tabs or the pharmacy 3 tabs.
 */
export default function AccountType() {
  const t = useT();
  const setType = useSession((s) => s.setPendingAccountType);
  const language = useSettings((s) => s.language);
  const setLanguage = useSettings((s) => s.setLanguage);
  const choose = (type: 'INDIVIDUAL' | 'PHARMACY') => {
    setType(type);
    router.push('/(auth)/signup');
  };
  return (
    <HeroLayout
      hero={
        <>
          {/* Language first, so someone who cannot read Bangla can switch before signing up. */}
          <View style={{ alignSelf: 'stretch' }}>
            <Segmented
              tone="onDark"
              options={[
                { value: 'bn', label: 'বাংলা' },
                { value: 'en', label: 'English' },
              ]}
              value={language}
              onChange={setLanguage}
            />
          </View>
          <HeroArt width={210} />
          <Text variant="headlineLarge" style={styles.appName}>
            {t('common.appName')}
          </Text>
          <Text variant="bodyLarge" style={styles.tagline}>
            {t('common.tagline')}
          </Text>
        </>
      }
    >
      <Text variant="headlineSmall" style={{ textAlign: 'center' }} accessibilityRole="header">
        {t('auth.accountType.title')}
      </Text>
      <TypeCard
        icon="account-heart-outline"
        tint="mint"
        title={t('auth.accountType.family')}
        sub={t('auth.accountType.familySub')}
        onPress={() => choose('INDIVIDUAL')}
      />
      <TypeCard
        icon="storefront-outline"
        tint="peach"
        title={t('auth.accountType.pharmacy')}
        sub={t('auth.accountType.pharmacySub')}
        onPress={() => choose('PHARMACY')}
      />
      {/* A family member whose medicines someone else manages: no account, just the admin's code. */}
      <TypeCard
        icon="cellphone-key"
        tint="sky"
        title={t('member.startTitle')}
        sub={t('member.startSub')}
        onPress={() => router.push('/(auth)/member-code')}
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
  tint,
  title,
  sub,
  onPress,
}: {
  icon: IconName;
  tint: TintName;
  title: string;
  sub: string;
  onPress: () => void;
}) {
  const [pressed, setPressed] = useState(false);
  const c = tints[tint];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      // A plain style array: NativeWind's Pressable wrapper can drop a style function.
      style={[styles.card, { backgroundColor: c.bg }, pressed && styles.pressed]}
    >
      <View style={styles.iconWrap}>
        <Icon name={icon} size={32} color={c.fg} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="titleMedium">{title}</Text>
        <Text variant="bodyMedium">{sub}</Text>
      </View>
      <View style={styles.go}>
        <Icon name="arrow-right" size={22} color={colors.onPrimary} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  appName: { color: colors.onPrimary, fontSize: 34, lineHeight: 46, textAlign: 'center' },
  tagline: { color: colors.onPrimary, textAlign: 'center', marginTop: -6, marginBottom: 4 },
  card: {
    minHeight: MIN_TOUCH * 1.8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: radius.lg,
  },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  iconWrap: {
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  go: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
