/** Date helpers working on ISO date strings ("YYYY-MM-DD") in local time. */

const pad = (n: number) => String(n).padStart(2, '0');

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// ---------- "today" (the ONE source of the current date) ----------
let todayOverride: string | null = null;

/**
 * Fix "today" to a given ISO date (tests). Pass `null` to use the real date again.
 * Every rule and every DataService implementation asks `todayISO()` for the date.
 */
export function setTodayOverride(iso: string | null): void {
  if (iso !== null && !isISODate(iso)) throw new Error(`setTodayOverride: not an ISO date: ${iso}`);
  todayOverride = iso;
}

export function todayISO(): string {
  return todayOverride ?? toISODate(new Date());
}

/** Current timestamp (ISO). With a "today" override: that day at the current clock time. */
export function nowISO(): string {
  const now = new Date();
  if (!todayOverride) return now.toISOString();
  const d = parseISODate(todayOverride);
  d.setHours(now.getHours(), now.getMinutes(), now.getSeconds(), now.getMilliseconds());
  return d.toISOString();
}

/** ISO timestamp for a local date + clock time, e.g. timestampAt("2026-12-07", "16:10"). */
export function timestampAt(date: string, time = '08:00'): string {
  const d = parseISODate(date);
  const [h, m] = time.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
}

// ---------- parsing / arithmetic ----------
/** True for a real calendar date in the form "YYYY-MM-DD" (e.g. rejects "2026-02-30"). */
export function isISODate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return toISODate(parseISODate(value)) === value;
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(iso: string, days: number): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: string, b: string): number {
  const ms = parseISODate(b).getTime() - parseISODate(a).getTime();
  return Math.round(ms / 86_400_000);
}

/** The ISO date (local time) of an ISO timestamp, e.g. "2026-12-07T16:10:00Z" → "2026-12-07". */
export function dateOfTimestamp(timestamp: string): string {
  return toISODate(new Date(timestamp));
}

// ---------- formatting ----------
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** "08 Dec 2026" */
export function formatDate(iso?: string): string {
  if (!iso) return '—';
  const d = parseISODate(iso);
  return `${pad(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** "08 Dec" */
export function formatShort(iso?: string): string {
  if (!iso) return '—';
  const d = parseISODate(iso);
  return `${pad(d.getDate())} ${MONTHS[d.getMonth()]}`;
}

/** "Tuesday, 08 Dec" */
export function formatWeekday(iso?: string): string {
  if (!iso) return '—';
  return `${WEEKDAYS[parseISODate(iso).getDay()]}, ${formatShort(iso)}`;
}

/** "08 Dec, 16:10" for timestamps */
export function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${pad(d.getDate())} ${MONTHS[d.getMonth()]}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** V12 alert time: "Today 08:00", "Yesterday", "06 Dec 14:30" (timestamps, local time). */
export function formatAlertTime(timestamp: string, today = todayISO()): string {
  const d = new Date(timestamp);
  const day = toISODate(d);
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (day === today) return `Today ${time}`;
  if (day === addDays(today, -1)) return 'Yesterday';
  return `${formatShort(day)} ${time}`;
}

/** "18 → 21 Dec" (same month) or "30 Nov → 02 Dec" */
export function formatRange(from: string, to: string): string {
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  return `${sameMonth ? pad(parseISODate(from).getDate()) : formatShort(from)} → ${formatShort(to)}`;
}

/** "1 day" / "3 days" */
export function pluralDays(n: number): string {
  return `${n} day${Math.abs(n) === 1 ? '' : 's'}`;
}
