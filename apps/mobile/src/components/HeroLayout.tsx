import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSettings } from '../store/settings';
import { colors } from '../theme/colors';
import { useTheme } from '../theme/useTheme';
import { Glow } from './Decor';
import { Segmented } from './Segmented';
import { ThemeToggle } from './ThemeToggle';
import { ThemedStatusBar } from './ThemedStatusBar';

/**
 * Welcome-style screen: the olive glow, language and theme controls at the top, then a large
 * left-aligned headline block (`hero`) sitting low on the screen, then the form or choices
 * (`children`). Scrolls as one piece so small phones and the keyboard never hide a field.
 */
export function HeroLayout({ hero, children }: { hero: ReactNode; children: ReactNode }) {
  useTheme();
  const language = useSettings((s) => s.language);
  const setLanguage = useSettings((s) => s.setLanguage);
  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ThemedStatusBar />
      <Glow height={560} />
      <SafeAreaView edges={['top', 'bottom']} style={styles.flex}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <ScrollView
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Language first, so someone who cannot read Bangla can switch before signing up. */}
            <View style={styles.controls}>
              <View style={{ flex: 1 }}>
                <Segmented
                  options={[
                    { value: 'bn', label: 'বাংলা' },
                    { value: 'en', label: 'English' },
                  ]}
                  value={language}
                  onChange={setLanguage}
                />
              </View>
              <ThemeToggle />
            </View>
            <View style={styles.spacer} />
            <View style={styles.hero}>{hero}</View>
            <View style={styles.body}>{children}</View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 24 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  spacer: { flex: 1, minHeight: 28 },
  hero: { gap: 14, paddingBottom: 22 },
  body: { gap: 14 },
});
