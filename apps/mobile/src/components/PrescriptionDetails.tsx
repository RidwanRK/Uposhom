import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Modal, StyleSheet, View, useWindowDimensions } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { usePrescription } from '../hooks/queries';
import { useT } from '../i18n';
import { colors } from '../theme/colors';
import { radius } from '../theme/spacing';
import { toBn } from '../utils/bangla';
import { formatShortDateBn } from '../utils/dates';
import { takenWhen } from '../utils/doseTimes';
import { findPhoto } from '../utils/prescriptionPhotos';
import { BottomSheet } from './BottomSheet';
import { Header } from './Header';
import { Icon } from './Icon';
import { Banner, ErrorState, Loading } from './Misc';
import { PressableScale } from './Motion';
import { Text } from './Text';
import { ZoomableImage } from './ZoomableImage';

/**
 * One prescription in a sheet: the scanned photo when this phone has it (tap to zoom), who wrote it,
 * and every medicine with how it is taken. `scanned` says a photo is expected, so a missing one is
 * explained instead of silently left out.
 */
export function PrescriptionDetails({
  id,
  title,
  scanned,
}: {
  id: string;
  title?: string;
  scanned?: boolean;
}) {
  const t = useT();
  const { height } = useWindowDimensions();
  const { data, isLoading, isError, error, refetch } = usePrescription(id);
  const notes = data?.clinicalNotes;
  // undefined while looking for it.
  const [photo, setPhoto] = useState<string | null | undefined>(undefined);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    let current = true;
    setPhoto(undefined);
    void findPhoto(id).then((uri) => {
      if (current) setPhoto(uri);
    });
    return () => {
      current = false;
    };
  }, [id]);

  return (
    <View style={{ gap: 12 }}>
      {photo ? (
        <PressableScale
          accessibilityRole="imagebutton"
          accessibilityLabel={`${t('a11y.prescriptionImage')}. ${t('rx.zoomPhoto')}`}
          onPress={() => setZoomed(true)}
          style={[styles.photo, { height: Math.round(height * 0.42) }]}
        >
          <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} contentFit="contain" />
          <View style={styles.zoom}>
            <Icon name="magnify-plus-outline" size={18} color="surface" />
            <Text variant="labelSmall" style={{ color: colors.surface }}>
              {t('rx.zoomPhoto')}
            </Text>
          </View>
        </PressableScale>
      ) : photo === null && scanned ? (
        <Banner icon="image-off-outline" tone="info" text={t('rx.photoMissing')} />
      ) : null}

      <View style={{ gap: 2 }}>
        <Text variant="titleMedium">
          {title ?? (data ? formatShortDateBn(data.confirmedAt) : '')}
        </Text>
        {notes?.doctorName ? (
          <Text variant="bodyMedium">
            {[notes.doctorName, notes.specialty].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
        {notes?.diagnosis ? (
          <Text variant="caption">
            {t('rx.summaryDiagnosis')}: {notes.diagnosis}
          </Text>
        ) : null}
      </View>
      {isLoading ? <Loading label={t('common.loading')} /> : null}
      {isError ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
      {data?.items.map((m, i) => (
        <View key={i} style={styles.medicine}>
          <Text variant="bodyLarge" color="onSurface">
            {[m.brandName, m.strength].filter(Boolean).join(' ')}
          </Text>
          <Text variant="caption">
            {[takenWhen(t, m), m.durationDays ? t('rx.days', { n: toBn(m.durationDays) }) : null]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
      ))}

      <Modal
        visible={zoomed && !!photo}
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setZoomed(false)}
      >
        {/* A Modal is its own window: pinch and pan need a gesture root inside it on Android. */}
        <GestureHandlerRootView style={styles.viewer}>
          <Header title={t('insights.kindRx')} onBack={() => setZoomed(false)} />
          <SafeAreaView edges={['bottom']} style={{ flex: 1, padding: 10 }}>
            {photo ? <ZoomableImage uri={photo} /> : null}
          </SafeAreaView>
        </GestureHandlerRootView>
      </Modal>
    </View>
  );
}

/** "View prescription": the scanned prescription in a pop-up. Open while `id` is set. */
export function PrescriptionSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const t = useT();
  // Kept while the sheet slides away, so it does not empty on the way out.
  const [shown, setShown] = useState(id);
  useEffect(() => {
    if (id) setShown(id);
  }, [id]);
  return (
    <BottomSheet visible={!!id} onClose={onClose} title={t('insights.kindRx')}>
      {shown ? <PrescriptionDetails id={shown} scanned /> : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  photo: {
    width: '100%',
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.surfaceContainer,
  },
  zoom: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  medicine: {
    gap: 2,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceContainerLow,
  },
  viewer: { flex: 1, backgroundColor: colors.background },
});
