/**
 * Calendar (V10 vendor app, C3 portal) as pure functions. Everything comes from data the app already has: stage dates,
 * dispatch dates, date requests and the reminder rule – no new interface method.
 */
import { DISPATCH_POSITION, Health, Job, Tone } from './types';
import {
  computeHealth, dispatchedOn, isJobCompleted, REMINDER_DAYS_BEFORE_DISPATCH, RISK_DAYS_BEFORE_DISPATCH, runningStage, surfaceFinishReached,
} from './rules';
import { dispatchRelativeText, partDescription } from './texts';
import { addDays, daysBetween, formatShort, parseISODate, pluralDays, todayISO, toISODate } from '../../utils/dates';

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** First day of the month of a date: "2026-12-08" → "2026-12-01". */
export const monthOf = (iso: string): string => `${iso.slice(0, 7)}-01`;
export function addMonths(month: string, n: number): string {
  const d = parseISODate(month);
  return toISODate(new Date(d.getFullYear(), d.getMonth() + n, 1));
}
/** "December 2026" */
export function monthTitle(iso: string): string {
  const d = parseISODate(iso);
  return `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
}
/** Monday of the week of a date. */
export function weekStart(iso: string): string {
  return addDays(iso, -((parseISODate(iso).getDay() + 6) % 7));
}
/** The seven days Mo–Su of the week. */
export function weekDays(iso: string): string[] {
  const start = weekStart(iso);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}
/** Full weeks (Mo–Su) that cover the month, incl. days of the neighbour months. */
export function monthWeeks(iso: string): string[][] {
  const first = monthOf(iso);
  const next = addMonths(first, 1);
  const weeks: string[][] = [];
  for (let day = weekStart(first); day < next; day = addDays(day, 7)) weeks.push(weekDays(day));
  return weeks;
}
/** ISO week number (week 1 = the week with the first Thursday). */
export function weekNumber(iso: string): number {
  const thursday = addDays(weekStart(iso), 3);
  return Math.floor(daysBetween(`${thursday.slice(0, 4)}-01-01`, thursday) / 7) + 1;
}

// =====================================================================================
// Vendor (V10): what happens on which day
// =====================================================================================
export type CalendarKind = 'late' | 'dispatch' | 'running' | 'reminder' | 'stage_completed' | 'dispatched';
export interface CalendarEvent {
  id: string;
  date: string;
  kind: CalendarKind;
  jobId: string;
  title: string; // "Dispatch: GUARD;SOCKET"
  detail: string; // "PO2627/03437 · SO2526/01543"
  label: string; // "in 10 days"
}

/** Legend and colors of V10 (green done, blue running, dark reminder, amber dispatch, red late). */
export const CALENDAR_KINDS: Record<CalendarKind, { tone: Tone; legend: string }> = {
  late: { tone: 'red', legend: 'Late' },
  dispatch: { tone: 'amber', legend: 'Dispatch date' },
  running: { tone: 'blue', legend: 'Stage running' },
  reminder: { tone: 'grey', legend: 'Reminder' },
  stage_completed: { tone: 'green', legend: 'Stage completed' },
  dispatched: { tone: 'green', legend: 'Dispatched' },
};
const KIND_ORDER = Object.keys(CALENDAR_KINDS) as CalendarKind[];

/** All calendar entries of the vendor's jobs, by day; within a day the most important first. */
export function vendorCalendar(jobs: Job[], today = todayISO()): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  for (const job of jobs) {
    const part = partDescription(job.part);
    const add = (date: string, kind: CalendarKind, title: string, label: string, key: string = kind) =>
      events.push({ id: `${job.id}-${key}-${date}`, date, kind, jobId: job.id, title, label, detail: `${job.poNumber} · ${job.salesOrder.soNumber}` });

    for (const s of job.stages) {
      if (!s.endDate) continue;
      if (s.position === DISPATCH_POSITION) add(s.endDate, 'dispatched', `Dispatched: ${part}`, 'done');
      else add(s.endDate, 'stage_completed', `${s.name} completed`, part, `stage${s.position}`);
    }
    if (isJobCompleted(job)) continue;

    const late = computeHealth(job, today) === 'late' || job.dispatchDate < today;
    add(job.dispatchDate, late ? 'late' : 'dispatch', `Dispatch: ${part}`, dispatchRelativeText(job, today));
    const running = runningStage(job.stages);
    if (running) add(today, 'running', `${running.name} running`, `since ${formatShort(running.startDate)}`);
    if (!late) {
      for (const n of REMINDER_DAYS_BEFORE_DISPATCH) {
        const day = addDays(job.dispatchDate, -n);
        if (day < job.poDate || (n === RISK_DAYS_BEFORE_DISPATCH && surfaceFinishReached(job))) continue;
        add(day, 'reminder', n === RISK_DAYS_BEFORE_DISPATCH ? `Reach Surface Finish: ${part}` : `Reminder: ${part}`,
          `${pluralDays(n)} to dispatch`, `reminder${n}`);
      }
    }
  }
  return events.sort((a, b) => a.date.localeCompare(b.date) || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.detail.localeCompare(b.detail));
}

export function groupByDate<T extends { date: string }>(items: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) map.set(item.date, [...(map.get(item.date) ?? []), item]);
  return map;
}

// =====================================================================================
// Portal (C3): dispatches of all vendors
// =====================================================================================
export interface DispatchEntry {
  date: string;
  job: Job;
  health: Health;
  /** true = the date a vendor asks for (not decided yet); the current date has its own entry */
  requested: boolean;
}

/** One entry per PO on its dispatch date (dispatched POs on the day they really left), plus open date requests. */
export function dispatchCalendar(jobs: Job[], today = todayISO()): DispatchEntry[] {
  const rank: Record<Health, number> = { late: 0, at_risk: 1, new: 2, on_track: 3, done: 4 };
  return jobs.flatMap((job) => {
    const health = computeHealth(job, today);
    const entry: DispatchEntry = { date: dispatchedOn(job) ?? job.dispatchDate, job, health, requested: false };
    return job.pendingDateRequest ? [entry, { date: job.pendingDateRequest.requestedDate, job, health, requested: true }] : [entry];
  }).sort((a, b) => a.date.localeCompare(b.date) || rank[a.health] - rank[b.health] || a.job.poNumber.localeCompare(b.job.poNumber));
}

export interface WeekLoad { start: string; week: number; open: number; late: number; atRisk: number }

/** Open dispatches per week from the week of `today`; everything that is already late counts in the first week. */
export function weeklyLoad(jobs: Job[], weeks: number, today = todayISO()): WeekLoad[] {
  const first = weekStart(today);
  const open = jobs.filter((j) => !isJobCompleted(j));
  return Array.from({ length: weeks }, (_, i) => {
    const start = addDays(first, i * 7);
    const end = addDays(start, 6);
    const list = open.filter((j) => j.dispatchDate <= end && (j.dispatchDate >= start || i === 0));
    const n = (h: Health) => list.filter((j) => computeHealth(j, today) === h).length;
    return { start, week: weekNumber(start), open: list.length, late: n('late'), atRisk: n('at_risk') };
  });
}
