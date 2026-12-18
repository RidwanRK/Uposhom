import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '../theme/colors';
import { ActionBar } from './ActionBar';
import { TourScrollView } from './TourTarget';

interface Props {
  children: ReactNode;
  scroll?: boolean;
  /** Edges to pad for the system bars. Tab screens already sit under a top bar. */
  edges?: ('top' | 'bottom' | 'left' | 'right')[];
  contentStyle?: StyleProp<ViewStyle>;
  /**
   * The screen's main action(s), pinned to the bottom in an ActionBar (main action first). It stays
   * visible while the content scrolls and rises above the keyboard.
   */
  footer?: ReactNode;
  keyboard?: boolean;
}

export function Screen({
  children,
  scroll = true,
  edges = ['top', 'bottom'],
  contentStyle,
  footer,
  keyboard = true,
}: Props) {
  // The action bar pads itself for the navigation bar, so the screen does not pad the bottom again.
  const bottomInset = edges.includes('bottom');
  const safeEdges = footer ? edges.filter((e) => e !== 'bottom') : edges;
  const body = scroll ? (
    <TourScrollView
      style={styles.flex}
      contentContainerStyle={[styles.content, footer ? styles.withFooter : null, contentStyle]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </TourScrollView>
  ) : (
    <View style={[styles.content, styles.flex, contentStyle]}>{children}</View>
  );
  return (
    <SafeAreaView style={styles.safe} edges={safeEdges}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : keyboard ? 'height' : undefined}
      >
        {body}
        {footer ? <ActionBar inset={bottomInset}>{footer}</ActionBar> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 12, gap: 20, paddingBottom: 36 },
  withFooter: { paddingBottom: 24 },
});
