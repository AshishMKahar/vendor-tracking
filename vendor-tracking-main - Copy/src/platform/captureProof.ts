/**
 * Platform adapter: capture ONE proof photo or video with the camera (V5, V11).
 *  - Camera only – the gallery is never offered (requirements: live capture).
 *  - Video max MAX_VIDEO_SECONDS (the camera stops at the limit; longer clips are refused anyway).
 *  - Date/time stamped; location added when the vendor allows it (optional, never blocks).
 * On web (dev only, plan.md Phase 5) expo-image-picker opens a file input with `capture`,
 * which uses the camera on phones and a file dialog on laptops. It must open right after the click, so on web
 * there is no permission step before it, and location is only added when the browser already allows it.
 */
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { MAX_VIDEO_SECONDS, MediaKind, nowISO, ProofFile } from '@/data';

export type CaptureResult =
  | { status: 'ok'; proof: ProofFile }
  | { status: 'cancelled' }
  | { status: 'denied' } // camera permission refused
  | { status: 'too_long'; seconds: number } // video longer than MAX_VIDEO_SECONDS
  | { status: 'failed'; message: string };

const LOCATION_TIMEOUT_MS = 4000;

/** Asks for location permission (once; later calls return the stored answer). Never throws. */
async function locationAllowed(): Promise<boolean> {
  try {
    return (await Location.requestForegroundPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/** Best effort: the current position, or undefined (no fix within 4 s, web without GPS …). */
async function tryLocation(): Promise<ProofFile['location']> {
  try {
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), LOCATION_TIMEOUT_MS));
    const pos = await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), timeout]);
    const fix = pos ?? (await Location.getLastKnownPositionAsync());
    return fix ? { lat: fix.coords.latitude, lng: fix.coords.longitude } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Web: location only if the browser already allows it – no prompt, so nothing waits before the file chooser.
 * Never throws.
 */
async function webLocationIfAllowed(): Promise<ProofFile['location']> {
  try {
    return (await Location.getForegroundPermissionsAsync()).granted ? await tryLocation() : undefined;
  } catch {
    return undefined;
  }
}

export async function captureProof(kind: MediaKind): Promise<CaptureResult> {
  try {
    const web = Platform.OS === 'web';
    let location: Promise<ProofFile['location']> = Promise.resolve(undefined);
    if (!web) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return { status: 'denied' };
      // Permission dialogs one after the other (never on top of the camera); the position is then fetched
      // in the background while the camera is open.
      location = (await locationAllowed()) ? tryLocation() : Promise.resolve(undefined);
    }
    // Web (feedback 23 Dec): the browser opens a file chooser only DIRECTLY after the click. Any wait before it
    // (e.g. the location prompt) makes the browser silently block it – so on web the chooser opens first, with no
    // permission step before it (camera permission is always "granted" on web anyway).
    const pending = ImagePicker.launchCameraAsync({
      mediaTypes: kind === 'photo' ? ['images'] : ['videos'],
      quality: 0.5, // smaller files (free storage tier)
      videoMaxDuration: MAX_VIDEO_SECONDS,
      base64: kind === 'photo' && !web,
    });
    const result = await pending;
    if (web) location = webLocationIfAllowed();
    if (result.canceled || !result.assets?.length) return { status: 'cancelled' };

    const asset = result.assets[0];
    const durationSec = asset.duration ? Math.round((asset.duration / 1000) * 10) / 10 : undefined; // ms → s
    if (kind === 'video' && durationSec !== undefined && durationSec > MAX_VIDEO_SECONDS + 0.5) {
      return { status: 'too_long', seconds: Math.round(durationSec) };
    }
    return {
      status: 'ok',
      proof: {
        uri: asset.uri,
        kind,
        mimeType: asset.mimeType ?? (kind === 'photo' ? 'image/jpeg' : 'video/mp4'),
        base64: asset.base64 ?? undefined,
        // rounding can give 10.2 s for a clip the camera stopped at 10 s
        durationSec: kind === 'video' && durationSec !== undefined ? Math.min(durationSec, MAX_VIDEO_SECONDS) : undefined,
        takenAt: nowISO(),
        location: await location,
      },
    };
  } catch (e) {
    return { status: 'failed', message: e instanceof Error ? e.message : String(e) };
  }
}
