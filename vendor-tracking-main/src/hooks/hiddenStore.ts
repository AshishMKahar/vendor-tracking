/**
 * "Hide for 1 hour / until tomorrow" lists (29 Dec): only for me, stored on this device (browser localStorage; on the
 * phone in memory until the app restarts), no database. One shared list per key, so a screen and a tab/sidebar count
 * agree.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { nowISO } from '@/data';
import { readLocal, writeLocal } from '@/platform/localStore';

export function createHiddenStore<T extends { until: string }>(prefix: string) {
  const listeners = new Set<() => void>();
  const cache = new Map<string, T[]>();
  const key = (userId: string) => `vendor-tracking.${prefix}.${userId}`;

  function load(userId: string): T[] {
    if (!cache.has(userId)) {
      let list: T[] = [];
      try { list = JSON.parse(readLocal(key(userId)) ?? '[]') as T[]; } catch { list = []; }
      cache.set(userId, Array.isArray(list) ? list : []);
    }
    return cache.get(userId)!;
  }

  function save(userId: string, list: T[]): void {
    const now = nowISO();
    const kept = list.filter((h) => h.until > now); // expired entries are dropped
    cache.set(userId, kept);
    writeLocal(key(userId), kept.length ? JSON.stringify(kept) : null);
    listeners.forEach((l) => l());
  }

  /** The current list of this user (re-renders when it changes). */
  function useList(userId: string): T[] {
    return useSyncExternalStore(
      (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
      () => load(userId),
    );
  }

  return { load, save, useList };
}

/** Re-checks every minute, so a hidden item comes back when its time is over without reloading. */
export function useMinuteTick(): string {
  const [now, setNow] = useState(nowISO());
  useEffect(() => {
    const t = setInterval(() => setNow(nowISO()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}
