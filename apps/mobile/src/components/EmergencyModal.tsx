import * as Haptics from 'expo-haptics';
import { useEffect } from 'react';
import { Linking, Modal, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLang, useT } from '../i18n';
import { colors, themedStyles } from '../theme/colors';
import { Button } from './Button';
import { Icon } from './Icon';
import { Text } from './Text';
import { useTheme } from '../theme/useTheme';

interface Props {
  visible: boolean;
  message?: string;
  dial?: string;
  onDismiss: () => void;
}

/**
 * 999 Emergency Interruption (design.md 6.7): full screen, solid crimson header, one big call button.
 * Triggered by the deterministic keyword guard, before any AI call.
 */
export function EmergencyModal({ visible, message, dial = 'tel:999', onDismiss }: Props) {
  useTheme();
  const t = useT();
  const lang = useLang();
  // The server's alert text is Bangla; in English the same warning comes from the dictionary.
  const text = lang === 'en' ? t('emergency.message') : message || t('emergency.message');

  useEffect(() => {
    if (visible)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
  }, [visible]);

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onDismiss} statusBarTranslucent>
      <View style={styles.root}>
        <SafeAreaView edges={['top']} style={styles.header}>
          <View style={styles.headerRow}>
            <Icon name="alert" size={44} color="onError" />
            <Text
              variant="headlineMedium"
              style={{ color: colors.onError }}
              accessibilityRole="header"
            >
              {t('emergency.title')}
            </Text>
          </View>
        </SafeAreaView>
        <ScrollView contentContainerStyle={styles.body}>
          <Text
            variant="headlineSmall"
            style={{ textAlign: 'center' }}
            accessibilityLiveRegion="assertive"
          >
            {text}
          </Text>
          <Button
            label={t('emergency.call')}
            icon="phone"
            variant="danger"
            onPress={() => void Linking.openURL(dial)}
            style={styles.call}
          />
          <Button label={t('emergency.dismiss')} variant="ghost" onPress={onDismiss} />
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = themedStyles(() => ({
  root: { flex: 1, backgroundColor: colors.surface },
  header: { backgroundColor: colors.emergency },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 20 },
  body: { padding: 24, gap: 24, justifyContent: 'center', flexGrow: 1 },
  call: { minHeight: 72 },
}));
