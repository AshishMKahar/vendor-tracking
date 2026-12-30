/**
 * Proof uploads that could not be sent (phone only; uploadQueue.web.ts is the browser stand-in).
 * The photo or video is copied out of the camera's cache, so it is still there after a restart.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface QueuedUpload {
  /** also sent to the server, so the same upload is never saved twice */
  id: string;
  userId: string;
  action: 'progress' | 'complete';
  data: { stageId: string; comment?: string; takenAt?: string; lat?: number; lng?: number };
  file: { uri: string; name: string; type: string };
}

const KEY = 'vt_upload_queue';
const fs = () => require('expo-file-system') as typeof import('expo-file-system');

let chain: Promise<unknown> = Promise.resolve();
/** one change of the list at a time */
function locked<T>(job: () => Promise<T>): Promise<T> {
  const next = chain.then(job, job);
  chain = next.catch(() => {});
  return next;
}

async function read(): Promise<QueuedUpload[]> {
  try {
    return JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]');
  } catch {
    return [];
  }
}
const write = (list: QueuedUpload[]) => AsyncStorage.setItem(KEY, JSON.stringify(list));

function deleteFile(uri: string): void {
  try {
    const file = new (fs().File)(uri);
    if (file.exists) file.delete();
  } catch { /* a left-over copy does no harm */ }
}

export const uploadQueue = {
  supported: true,

  list: (): Promise<QueuedUpload[]> => locked(read),

  add: (item: QueuedUpload): Promise<void> => locked(async () => {
    const list = await read();
    if (list.some((q) => q.id === item.id)) return;
    const { Directory, File, Paths } = fs();
    const folder = new Directory(Paths.document, 'uploads');
    folder.create({ intermediates: true, idempotent: true });
    const copy = new File(folder, `${item.id}-${item.file.name}`);
    await new File(item.file.uri).copy(copy);
    // a newer completion of the same stage replaces the waiting one
    const replaced = (q: QueuedUpload) =>
      item.action === 'complete' && q.action === 'complete' && q.userId === item.userId && q.data.stageId === item.data.stageId;
    list.filter(replaced).forEach((q) => deleteFile(q.file.uri));
    await write([...list.filter((q) => !replaced(q)), { ...item, file: { ...item.file, uri: copy.uri } }]);
  }),

  remove: (id: string): Promise<void> => locked(async () => {
    const list = await read();
    const found = list.find((q) => q.id === id);
    if (!found) return;
    await write(list.filter((q) => q.id !== id));
    deleteFile(found.file.uri);
  }),
};
