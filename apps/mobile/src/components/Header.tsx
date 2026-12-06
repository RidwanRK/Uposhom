import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '../i18n';
import { colors } from '../theme/colors';
import { MIN_TOUCH } from '../theme/spacing';
import { ContourLines, Wave } from './Decor';
import { IconButton } from './IconButton';
import { Text } from './Text';

interface Props {
  title: string;
  right?: ReactNode;
  onBack?: () => void;
  /** Root-level screens (pharmacy tabs, first-run setup): no back button, green title panel. */
  noBack?: boolean;
}

/**
 * Stack screen header on the light background: a rounded back tile, a centred title and an optional
 * right action. Root screens get the green panel with a curved edge instead, like the family top bar.
 */
export function Header({ title, right, onBack, noBack }: Props) {
  const t = useT();
  if (noBack) {
    return (
      <View style={styles.safe}>
        <StatusBar style="light" />
        <View style={styles.green}>
          <ContourLines />
          <SafeAreaView edges={['top']}>
            <View style={styles.rootRow}>
              <Text
                variant="headlineLarge"
                style={{ flex: 1, color: colors.onPrimary }}
                numberOfLines={1}
                accessibilityRole="header"
              >
                {title}
              </Text>
              {right}
            </View>
          </SafeAreaView>
        </View>
        <Wave />
      </View>
    );
  }
  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <StatusBar style="dark" />
      <View style={styles.row}>
        <IconButton
          icon="arrow-left"
          label={t('a11y.back')}
          onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
        />
        <Text
          variant="headlineMedium"
          style={styles.title}
          numberOfLines={1}
          accessibilityRole="header"
        >
          {title}
        </Text>
        {/* Same width as the back button, so the title stays centred. */}
        <View style={styles.side}>{right}</View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { backgroundColor: colors.background },
  green: { backgroundColor: colors.primary, overflow: 'hidden' },
  row: {
    minHeight: MIN_TOUCH + 12,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 4,
  },
  title: { flex: 1, textAlign: 'center', paddingHorizontal: 4 },
  side: { minWidth: MIN_TOUCH, alignItems: 'flex-end' },
  rootRow: {
    minHeight: MIN_TOUCH + 8,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
  },
});
