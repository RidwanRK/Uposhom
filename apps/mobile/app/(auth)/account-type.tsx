import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Button } from '../../src/components/Button';
import { LogoBadge } from '../../src/components/Decor';
import { HeroLayout } from '../../src/components/HeroLayout';
import { Icon, type IconName } from '../../src/components/Icon';
import { PressableScale } from '../../src/components/Motion';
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
          <LogoBadge />
          <Text variant="displayLarge" style={styles.appName}>
            {t('common.appName')}
          </Text>
          <Text variant="bodyLarge" style={styles.tagline}>
            {t('common.tagline')}
          </Text>
        </>
      }
    >
      <Text variant="headlineMedium" accessibilityRole="header">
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
  const c = tints[tint];
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={[styles.card, { backgroundColor: c.bg }]}
    >
      <View style={styles.iconWrap}>
        <Icon name={icon} size={30} color={c.fg} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="titleLarge">{title}</Text>
        <Text variant="bodyMedium" style={{ color: c.fg }}>
          {sub}
        </Text>
      </View>
      <View style={styles.go}>
        <Icon name="arrow-right" size={22} color={colors.onPrimary} />
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  appName: { color: colors.onPrimary, textAlign: 'center', marginTop: 4 },
  tagline: { color: colors.onPrimaryContainer, textAlign: 'center', marginTop: -10, marginBottom: 8 },
  card: {
    minHeight: MIN_TOUCH * 1.6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: radius.md,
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
