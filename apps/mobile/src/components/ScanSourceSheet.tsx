import { useT } from '../i18n';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { Text } from './Text';

/** Camera or gallery, for a photo of a stock list. */
export function ScanSourceSheet({
  visible,
  onClose,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (from: 'camera' | 'gallery') => void;
}) {
  const t = useT();
  const pick = (from: 'camera' | 'gallery') => {
    onClose();
    onPick(from);
  };
  return (
    <BottomSheet visible={visible} onClose={onClose} title={t('stockUpload.scan')}>
      <Text variant="bodyMedium">{t('stockUpload.scanHint')}</Text>
      <Button
        label={t('stockUpload.camera')}
        icon="camera-outline"
        onPress={() => pick('camera')}
      />
      <Button
        label={t('stockUpload.gallery')}
        icon="image-outline"
        variant="secondary"
        onPress={() => pick('gallery')}
      />
    </BottomSheet>
  );
}
