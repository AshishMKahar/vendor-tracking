/**
 * Proof capture state for V5 / V11: exactly one photo OR one video – a new capture replaces the old one.
 * Screens use this hook; only src/platform talks to the camera.
 */
import { useState } from 'react';
import { MAX_VIDEO_SECONDS, MediaKind, ProofFile } from '@/data';
import { captureProof, CaptureResult } from '@/platform/captureProof';

export function captureMessage(result: CaptureResult): string | null {
  switch (result.status) {
    case 'ok':
    case 'cancelled':
      return null;
    case 'denied':
      return 'Camera access is needed for the proof. Please allow it in your phone settings and try again.';
    case 'too_long':
      return `The video is ${result.seconds} s long – max ${MAX_VIDEO_SECONDS} s. Please record a shorter one.`;
    case 'failed':
      return `The camera could not be opened (${result.message}). Please try again.`;
  }
}

export function useProofCapture(stagePosition?: number) {
  const [proof, setProof] = useState<ProofFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const capture = async (kind: MediaKind) => {
    setBusy(true);
    setError(null);
    const result = await captureProof(kind);
    setBusy(false);
    if (result.status === 'ok') setProof(result.proof);
    else setError(captureMessage(result));
  };

  return {
    proof,
    busy,
    error,
    takePhoto: () => capture('photo'),
    recordVideo: () => capture('video'),
    clear: () => { setProof(null); setError(null); },
  };
}
