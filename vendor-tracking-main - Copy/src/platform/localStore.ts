/**
 * Small settings that stay on this device – native version: kept in memory until the app restarts (the admin portal,
 * the only user so far, is web only). The web version (localStore.web.ts) uses the browser's localStorage.
 */
const memory = new Map<string, string>();

export function readLocal(key: string): string | null {
  return memory.get(key) ?? null;
}

export function writeLocal(key: string, value: string | null): void {
  if (value === null) memory.delete(key);
  else memory.set(key, value);
}
