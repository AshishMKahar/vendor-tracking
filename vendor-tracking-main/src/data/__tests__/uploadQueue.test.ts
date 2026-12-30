import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from 'react-native';
import { uploadQueue } from '../../platform/uploadQueue';
import { PocketBaseDataService } from '../pocketbase/PocketBaseDataService';

jest.mock('expo-file-system', () => {
  class File {
    uri: string; exists = true;
    constructor(a: any, b?: string) { this.uri = b ? `${a.uri}/${b}` : a; }
    async copy() {} delete() {}
  }
  class Directory { uri = 'file:///doc/uploads'; create() {} }
  return { File, Directory, Paths: { document: 'file:///doc' } };
});

const input = { stageId: 's1', proof: { uri: 'file:///cache/a.mp4', kind: 'video' as const, mimeType: 'video/mp4', takenAt: '2026-12-30T00:00:00Z' } };

function service(send: jest.Mock) {
  const s: any = new PocketBaseDataService('http://x');
  s.pb = { authStore: { isValid: true, record: { id: 'u1', role: 'vendor', email: 'v@x', name: 'v' } }, send };
  s.copy = async () => ({ completeStage: async () => {}, addProgressUpdate: async () => {} });
  return s;
}
const offline = () => Promise.reject({ status: 0 });

beforeEach(async () => { await AsyncStorage.clear(); jest.useFakeTimers(); });
afterEach(() => { jest.clearAllTimers(); jest.useRealTimers(); });

async function sendOffline(s: any) {
  const result = s.completeStage(input).catch((e: any) => e);
  await jest.advanceTimersByTimeAsync(8000);
  return result;
}

test('offline: three tries, then queued with one id, and sent later', async () => {
  const send = jest.fn(offline);
  const s = service(send);
  const error = await sendOffline(s);
  expect(send).toHaveBeenCalledTimes(3);
  expect(error.message).toMatch(/saved on this phone/);
  await sendOffline(s); // pressing again does not queue a second copy
  const queued = await uploadQueue.list();
  expect(queued).toHaveLength(1);

  send.mockImplementation(async () => ({}));
  await jest.advanceTimersByTimeAsync(31_000);
  const [url, options] = send.mock.calls[send.mock.calls.length - 1] as any;
  expect(url).toBe('/api/vt-upload/complete');
  expect(JSON.parse(options.body.getAll ? options.body.getAll('data')[0] : options.body._parts[0][1]).clientId).toBe(queued[0].id);
  expect(await uploadQueue.list()).toHaveLength(0);
});

test('a server without the new route keeps the upload; a refusal drops it and says so', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const send = jest.fn(offline);
  const s = service(send);
  await sendOffline(s);

  send.mockImplementation(() => Promise.reject({ status: 404 }));
  await jest.advanceTimersByTimeAsync(31_000);
  expect(await uploadQueue.list()).toHaveLength(1);

  send.mockImplementation(() => Promise.reject({ status: 400, response: { message: 'Stage is not running' } }));
  await jest.advanceTimersByTimeAsync(31_000);
  expect(await uploadQueue.list()).toHaveLength(0);
  expect(alert).toHaveBeenCalled();
});
