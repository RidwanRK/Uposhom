import type { ReactNode } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeyboardHeight } from '../hooks/useKeyboardHeight';
import { useT } from '../i18n';
import { colors } from '../theme/colors';
import { MIN_TOUCH } from '../theme/spacing';
import { Icon } from './Icon';
import { Text } from './Text';
import {
  Actionsheet,
  ActionsheetBackdrop,
  ActionsheetContent,
  ActionsheetDragIndicator,
  ActionsheetDragIndicatorWrapper,
  ActionsheetScrollView,
} from './ui/actionsheet';

interface Props {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  /**
   * Buttons pinned to the bottom of the sheet, under the scrolling content: the main action first,
   * then Cancel. They stay in reach of the thumb however long the content is.
   */
  footer?: ReactNode;
  /** Block closing by tapping outside, dragging down or Back (payment in flight). */
  dismissable?: boolean;
}

/**
 * Bottom sheet built on gluestack-ui Actionsheet (src/components/ui/actionsheet): drag down, tap the
 * backdrop or press Back to close. A large close button sits next to the title for people who do not
 * know the drag gesture.
 *
 * The sheet rises above the on-screen keyboard: its window is not resized for it, so without this a
 * code box (delivery code, payment code) was hidden under the keys while being typed. With the
 * keyboard up the sheet also caps its height to the space left, and its content scrolls.
 */
export function BottomSheet({
  visible,
  onClose,
  title,
  children,
  footer,
  dismissable = true,
}: Props) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const { height } = useWindowDimensions();
  const lift = keyboard > 0 ? keyboard + 12 : Math.max(insets.bottom, 12) + 12;
  return (
    <Actionsheet
      isOpen={visible}
      onClose={dismissable ? onClose : undefined}
      closeOnOverlayClick={dismissable}
      isKeyboardDismissable={dismissable}
    >
      <ActionsheetBackdrop accessibilityLabel={t('a11y.close')} />
      <ActionsheetContent
        style={{
          paddingBottom: lift,
          gap: 12,
          ...(keyboard > 0 ? { maxHeight: height - insets.top - 8 } : null),
        }}
      >
        {dismissable ? (
          <ActionsheetDragIndicatorWrapper>
            <ActionsheetDragIndicator />
          </ActionsheetDragIndicatorWrapper>
        ) : (
          <View style={{ height: 12 }} />
        )}
        {title ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text variant="headlineMedium" style={{ flex: 1 }} accessibilityRole="header">
              {title}
            </Text>
            {dismissable ? (
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={t('a11y.close')}
                hitSlop={4}
                style={{
                  width: MIN_TOUCH,
                  height: MIN_TOUCH,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <View
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 16,
                    backgroundColor: colors.surfaceContainer,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon name="close" size={24} />
                </View>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        <ActionsheetScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ gap: 14, paddingBottom: 2 }}
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ActionsheetScrollView>
        {footer ? <View style={{ gap: 8, paddingTop: 4 }}>{footer}</View> : null}
      </ActionsheetContent>
    </Actionsheet>
  );
}
