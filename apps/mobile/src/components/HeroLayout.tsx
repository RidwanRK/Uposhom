import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '../theme/colors';
import { ActionBar } from './ActionBar';

/**
 * Welcome-style screen: a calm hero (brand mark, title, tagline) on the ivory page, then the content
 * below it. Scrolls as one piece so small phones and the keyboard never hide a field.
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
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <SafeAreaView edges={['top']} style={styles.hero}>
            {hero}
          </SafeAreaView>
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
  hero: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 28, gap: 16, alignItems: 'center' },
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 16 },
});
