import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { themedStyles } from '../theme/colors';
import { useTheme } from '../theme/useTheme';
import { Glow } from './Decor';

interface Props {
  children: ReactNode;
  scroll?: boolean;
  /** Edges to pad for the system bars. Tab screens already sit under a top bar. */
  edges?: ('top' | 'bottom' | 'left' | 'right')[];
  contentStyle?: StyleProp<ViewStyle>;
  footer?: ReactNode;
  keyboard?: boolean;
  /** Draw the olive glow behind the top edge. Screens with a Header get it from the Header. */
  glow?: boolean;
}

export function Screen({
  children,
  scroll = true,
  edges = ['top', 'bottom'],
  contentStyle,
  footer,
  keyboard = true,
  glow = false,
}: Props) {
  useTheme();
  const body = scroll ? (
    <ScrollView
      contentContainerStyle={[styles.content, contentStyle]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.content, styles.flex, contentStyle]}>{children}</View>
  );
  return (
    <View style={styles.safe}>
      {glow ? <Glow /> : null}
      <SafeAreaView style={styles.flex} edges={edges}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : keyboard ? 'height' : undefined}
        >
          {body}
          {footer}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const styles = themedStyles(() => ({
  // Transparent: the page colour and the glow come from the stack and the Header above.
  safe: { flex: 1 },
  flex: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 8, gap: 16, paddingBottom: 32 },
}));
