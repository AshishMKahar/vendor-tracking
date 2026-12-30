/**
 * C7 "Upload drawing / spec (PDF)" – native version. The admin portal is web only, so the phone has no file picker
 * (no extra package needed). The web version is pickSpecFile.web.ts.
 */
export interface SpecFile { uri: string; name: string; mimeType: string; base64?: string }

export type PickSpecResult = { status: 'ok'; file: SpecFile } | { status: 'cancelled' } | { status: 'unsupported' };

export async function pickSpecFile(): Promise<PickSpecResult> {
  return { status: 'unsupported' };
}
