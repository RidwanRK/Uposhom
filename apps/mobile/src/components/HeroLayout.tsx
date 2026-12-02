import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '../theme/colors';
import { ActionBar } from './ActionBar';
import { ContourLines, Wave } from './Decor';

/**
 * Welcome-style screen: a green hero panel with contour lines and a curved edge, then the content on
 * the light background. Scrolls as one piece so small phones and the keyboard never hide a field.
 * `footer` holds the main action in an ActionBar pinned to the bottom, above the keyboard.
 */
export function HeroLayout({
  hero,
  children,
  footer,
}: {
  hero: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.green}>
            <ContourLines />
            <SafeAreaView edges={['top']} style={styles.hero}>
              {hero}
            </SafeAreaView>
          </View>
          <Wave height={34} />
          <SafeAreaView edges={footer ? [] : ['bottom']} style={styles.body}>
            {children}
          </SafeAreaView>
        </ScrollView>
        {footer ? <ActionBar>{footer}</ActionBar> : null}
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, paddingBottom: 24 },
  green: { backgroundColor: colors.primary, overflow: 'hidden' },
  hero: { paddingHorizontal: 20, paddingTop: 12, gap: 14, alignItems: 'center' },
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 16 },
});
