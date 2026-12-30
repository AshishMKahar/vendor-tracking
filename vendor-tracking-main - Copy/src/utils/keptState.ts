/**
 * Page state that survives leaving and coming back (filter, search text, open rows). Portal pages are taken off the
 * screen when another page opens, so with plain useState "back to the overview" always started from zero.
 * In memory only: gone after a reload, or log out.
 */
import { useState } from 'react';

const kept = new Map<string, unknown>();

export function clearKeptState(): void {
  kept.clear();
}

export function useKeptState<T>(key: string, initial: T): [T, (value: T | ((old: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => (kept.has(key) ? (kept.get(key) as T) : initial));
  const set = (next: T | ((old: T) => T)) => setValue((old) => {
    const result = typeof next === 'function' ? (next as (o: T) => T)(old) : next;
    kept.set(key, result);
    return result;
  });
  return [value, set];
}

/** The last address parameters of the overview (?view, ?vendor), so "← Overview" returns to the same list. */
let overviewParams: { view?: string; vendor?: string } = {};
export function keepOverviewParams(params: { view?: string; vendor?: string }): void {
  overviewParams = params;
}
export function keptOverviewParams(): { view?: string; vendor?: string } {
  return overviewParams;
}
