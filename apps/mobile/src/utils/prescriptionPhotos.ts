import { Platform } from 'react-native';
import { useSession } from '../store/session';

/**
 * Photos of scanned prescriptions, kept on this phone only: the server reads a photo and does not
 * store it. They sit in the app's private storage in a folder per account, so another account on the
 * same phone never sees them. They outlive signing out (there is no other copy) and go when the
 * account is deleted.
 */
const ROOT = 'prescription-photos';

// The browser preview has no file system: the photo lasts as long as the page.
const memory = new Map<string, string>();

const account = () => useSession.getState().user?.id ?? null;

/** Keeps the scanned photo for this prescription. Never throws: the medicines are already saved. */
export async function savePhoto(prescriptionId: string, uri: string): Promise<void> {
  const user = account();
  if (!user) return;
  if (Platform.OS === 'web') return void memory.set(`${user}/${prescriptionId}`, uri);
  try {
    const { Directory, File, Paths } = await import('expo-file-system');
    const dir = new Directory(Paths.document, ROOT, user);
    dir.create({ intermediates: true, idempotent: true });
    const photo = new File(dir, `${prescriptionId}.webp`);
    if (photo.exists) photo.delete();
    await new File(uri).copy(photo);
  } catch {
    // No room or no access: the prescription opens without its photo.
  }
}

/** The photo scanned for this prescription, or null when this phone does not have it. */
export async function findPhoto(prescriptionId: string): Promise<string | null> {
  const user = account();
  if (!user) return null;
  if (Platform.OS === 'web') return memory.get(`${user}/${prescriptionId}`) ?? null;
  try {
    const { File, Paths } = await import('expo-file-system');
    const photo = new File(Paths.document, ROOT, user, `${prescriptionId}.webp`);
    return photo.exists ? photo.uri : null;
  } catch {
    return null;
  }
}

/** Removes every photo of the signed-in account. Call it before the session is cleared. */
export async function deletePhotos(): Promise<void> {
  const user = account();
  if (!user) return;
  if (Platform.OS === 'web') return memory.clear();
  try {
    const { Directory, Paths } = await import('expo-file-system');
    const dir = new Directory(Paths.document, ROOT, user);
    if (dir.exists) dir.delete();
  } catch {
    // Nothing to remove.
  }
}
