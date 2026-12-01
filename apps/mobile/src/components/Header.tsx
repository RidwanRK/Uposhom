import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '../i18n';

import { MIN_TOUCH } from '../theme/spacing';
import { useTheme } from '../theme/useTheme';
import { Glow } from './Decor';
import { IconButton } from './IconButton';
import { Text } from './Text';
import { ThemedStatusBar } from './ThemedStatusBar';

interface Props {
  title: string;
  right?: ReactNode;
  onBack?: () => void;
  /** Root-level screens (pharmacy tabs, first-run setup): no back button, a large left title. */
  noBack?: boolean;
}

/**
 * Stack screen header on the page background: a round back button, a centred title and an optional
 * right action. Root screens get a large left-aligned title instead.
 */
export function Header({ title, right, onBack, noBack }: Props) {
  useTheme();
  const t = useT();
  if (noBack) {
    return (
      <View style={styles.safe}>
        <ThemedStatusBar />
        <Glow />
        <SafeAreaView edges={['top']}>
          <View style={styles.rootRow}>
            <Text
              variant="headlineLarge"
              style={{ flex: 1 }}
              numberOfLines={1}
              accessibilityRole="header"
            >
              {title}
            </Text>
            {right}
          </View>
        </SafeAreaView>
      </View>
    );
  }
  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <ThemedStatusBar />
      <Glow />
      <View style={styles.row}>
        <IconButton
          icon="arrow-left"
          label={t('a11y.back')}
          onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
        />
        <Text
          variant="titleLarge"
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
  safe: { backgroundColor: 'transparent' },
  row: {
    minHeight: MIN_TOUCH + 12,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  title: { flex: 1, textAlign: 'center', paddingHorizontal: 4 },
  side: { minWidth: MIN_TOUCH, alignItems: 'flex-end' },
  rootRow: {
    minHeight: MIN_TOUCH + 12,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 6,
  },
});
