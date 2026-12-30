import { useState } from 'react';
import { Platform, View } from 'react-native';
import { dataService, messageFor } from '@/data';
import { pickSpecFile } from '@/platform/pickSpecFile';
import { ErrorText, LinkText } from './components';

/** Add or replace a PO's specification PDF (web portal only, like the upload in "+ Add POs"). */
export function SpecUpload({ jobId, hasFile }: { jobId: string; hasFile: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (Platform.OS !== 'web' || !dataService.setSpecificationFile) return null;

  async function upload() {
    const picked = await pickSpecFile();
    if (picked.status !== 'ok') return;
    setBusy(true);
    setError(null);
    try {
      await dataService.setSpecificationFile!(jobId, picked.file);
    } catch (e) {
      setError(messageFor(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 4 }}>
      <LinkText label={busy ? 'Uploading …' : hasFile ? 'Replace specification PDF' : 'Add specification PDF'}
        onPress={busy ? undefined : () => { void upload(); }} />
      <ErrorText message={error} />
    </View>
  );
}
