/**
 * C7 "Upload drawing / spec (PDF)" – web version: opens the browser's file chooser (PDF only) and reads the file.
 * `uri` is a local blob address (shown/opened in this browser session); `base64` is kept for the Supabase upload (Phase 10).
 */
import type { PickSpecResult } from './pickSpecFile';

export type { PickSpecResult, SpecFile } from './pickSpecFile';

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function pickSpecFile(): Promise<PickSpecResult> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/pdf,.pdf';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return resolve({ status: 'cancelled' });
      const base64 = await readBase64(file).catch(() => undefined);
      resolve({
        status: 'ok',
        file: { uri: URL.createObjectURL(file), name: file.name, mimeType: file.type || 'application/pdf', base64 },
      });
    };
    // the browser fires "cancel" when the chooser is closed without a file (older browsers: the promise just stays open)
    input.addEventListener('cancel', () => resolve({ status: 'cancelled' }));
    input.click();
  });
}
