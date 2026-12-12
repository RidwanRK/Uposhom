import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import type { StockMatchResponse } from '@uposhom/shared';
import { api } from '../api/endpoints';
import { useT } from '../i18n';
import { errorMessage } from '../utils/errors';
import { prepareImage } from '../utils/image';

const SPREADSHEETS = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel', // Android calls many CSV files this
  'text/csv',
  'text/comma-separated-values',
  'text/plain',
];

/**
 * Sends a stock file or a photo of a list to be checked against the medicine catalogue. `onMatches`
 * gets the result to review; nothing is saved here.
 */
export function useStockUpload(onMatches: (res: StockMatchResponse) => void) {
  const t = useT();
  const [busy, setBusy] = useState<'file' | 'scan' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (kind: 'file' | 'scan', work: () => Promise<StockMatchResponse | null>) => {
    if (busy) return;
    setBusy(kind);
    setError(null);
    try {
      const res = await work();
      if (!res) return; // closed the picker without choosing
      if (res.matches.length) onMatches(res);
      else setError(t('stockUpload.nothingRead'));
    } catch (e) {
      setError(errorMessage(e, t));
    } finally {
      setBusy(null);
    }
  };

  const pickFile = () =>
    run('file', async () => {
      const r = await DocumentPicker.getDocumentAsync({
        type: SPREADSHEETS,
        copyToCacheDirectory: true,
      });
      const file = r.canceled ? null : r.assets[0];
      if (!file) return null;
      return api.pharmacies.importStock({
        uri: file.uri,
        name: file.name,
        type: file.mimeType ?? 'application/octet-stream',
      });
    });

  const scan = (from: 'camera' | 'gallery') =>
    run('scan', async () => {
      if (from === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
        setError(t('stockUpload.cameraBlocked'));
        return null;
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
      const r = await (from === 'camera'
        ? ImagePicker.launchCameraAsync(options)
        : ImagePicker.launchImageLibraryAsync(options));
      const photo = r.canceled ? null : r.assets[0];
      if (!photo) return null;
      return api.pharmacies.scanStock(await prepareImage(photo.uri, photo.width, photo.height));
    });

  return { busy, error, pickFile, scan };
}
