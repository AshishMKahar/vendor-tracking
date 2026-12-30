/**
 * C7 specification file (PDF): pick, keep, clear. Wraps src/platform/pickSpecFile so screens don't touch platform code.
 */
import { useState } from 'react';
import { pickSpecFile, SpecFile } from '@/platform/pickSpecFile';

export function useSpecFile() {
  const [file, setFile] = useState<SpecFile | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function pick() {
    setMessage(null);
    const result = await pickSpecFile();
    if (result.status === 'ok') setFile(result.file);
    else if (result.status === 'unsupported') setMessage('Uploading files works in the web portal only.');
  }

  return { file, message, pick, clear: () => setFile(null) };
}
