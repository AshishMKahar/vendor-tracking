/** Browser: a picked file can't be kept after the page closes, so there is no queue (uploads are still retried). */
import type { QueuedUpload } from './uploadQueue';

export type { QueuedUpload };

export const uploadQueue = {
  supported: false,
  list: async (): Promise<QueuedUpload[]> => [],
  add: async (_item: QueuedUpload): Promise<void> => {},
  remove: async (_id: string): Promise<void> => {},
};
