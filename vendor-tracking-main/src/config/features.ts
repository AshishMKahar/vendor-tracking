/**
 * Switches set in `.env` (restart Expo with `npx expo start --clear` after a change).
 *
 * OPTIONAL SCREENS – true | false; not set: off
 *   EXPO_PUBLIC_FEATURE_CALENDAR  -> V10 vendor calendar tab, C3 admin calendar
 *   EXPO_PUBLIC_FEATURE_REPORTS   -> insights page in the portal
 *   EXPO_PUBLIC_FEATURE_CHAT      -> V9 chat tab (placeholder only)
 *
 * Expo only puts EXPO_PUBLIC_* values into the app when they are written out literally like below.
 */
export function flag(value: string | undefined, whenUnset = false): boolean {
  const v = (value ?? '').trim().toLowerCase();
  if (v === 'true') return true;
  if (v === 'false') return false;
  return whenUnset;
}

export const features = {
  chat: flag(process.env.EXPO_PUBLIC_FEATURE_CHAT),
  calendar: flag(process.env.EXPO_PUBLIC_FEATURE_CALENDAR),
  reports: flag(process.env.EXPO_PUBLIC_FEATURE_REPORTS),
} as const;
