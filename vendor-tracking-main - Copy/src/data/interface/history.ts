/**
 * C2 "History" tab: one timeline per PO (feedback 23 Dec, Phase 7b).
 * Built from the PO itself (acceptance, stages, updates with photos, date requests) plus the activity events that the
 * PO doesn't hold (PO created, reminders, late / at risk, escalations). Pure functions – mock and Supabase show the same.
 * Also decides what is "NEW since the last review" (highlights on C2).
 */
import { ActivityEvent, Job, JobDetail, Media, StageName } from './types';
import {
  isJobCompleted, ReminderSlot, RISK_DAYS_BEFORE_DISPATCH, surfaceFinishDeadline, surfaceFinishReached,
} from './rules';
import { requestReasonText } from './texts';
import { addDays, formatRange, formatShort, timestampAt, todayISO, toISODate } from '../../utils/dates';

export type HistoryKind =
  | 'created' | 'accepted' | 'stage_started' | 'stage_completed' | 'photo'
  | 'date_requested' | 'date_withdrawn' | 'date_approved' | 'date_rejected'
  | 'reminder' | 'late' | 'at_risk' | 'escalated';

/** Who did it: the vendor (app), the purchase team (portal) or the system (scheduled checks). */
export type HistoryActor = 'vendor' | 'team' | 'system';

export interface HistoryItem {
  id: string;
  kind: HistoryKind;
  actor: HistoryActor;
  /** Sort key and time (ISO timestamp). For `dateOnly` items it is only an estimate inside that day. */
  at: string;
  /** Set when only the day is known (e.g. a stage SOP from before events were logged) – show the day, no time. */
  dateOnly?: string;
  title: string;
  detail?: string;
  comment?: string; // the vendor's / team's own words, shown in quotes
  stageName?: StageName;
  media?: Media[];
  /** Dispatch date related (date requests, decisions, dispatch date changes) – "Dates" filter chip. */
  dates?: boolean;
  /** Date request this item belongs to (C2 date request card highlight). */
  requestId?: string;
}

/** Filter chips of the History tab. */
export type HistoryFilter = 'all' | 'vendor' | 'dates' | 'team';

export function matchesHistoryFilter(item: HistoryItem, filter: HistoryFilter): boolean {
  switch (filter) {
    case 'all': return true;
    case 'vendor': return item.actor === 'vendor';
    case 'dates': return !!item.dates;
    case 'team': return item.actor !== 'vendor';
  }
}

export function historyCounts(items: HistoryItem[]): Record<HistoryFilter, number> {
  const n = (f: HistoryFilter) => items.filter((i) => matchesHistoryFilter(i, f)).length;
  return { all: items.length, vendor: n('vendor'), dates: n('dates'), team: n('team') };
}

/** Event types taken from the activity log – everything else comes from the PO itself (no duplicates). */
const EVENT_ITEMS: Partial<Record<ActivityEvent['type'], { kind: HistoryKind; actor: HistoryActor; title: string }>> = {
  reminder_sent: { kind: 'reminder', actor: 'system', title: 'Reminder sent to the vendor' },
  became_late: { kind: 'late', actor: 'system', title: 'Became late' },
  became_at_risk: { kind: 'at_risk', actor: 'system', title: 'Became at risk' },
  escalated: { kind: 'escalated', actor: 'team', title: 'Escalated' },
};

const dayStart = (date: string) => timestampAt(date, '00:00');
const plusOneMs = (iso: string) => new Date(Date.parse(iso) + 1).toISOString();

/** The whole history of one PO, newest first. */
export function poHistory(job: JobDetail, events: ActivityEvent[]): HistoryItem[] {
  const items: HistoryItem[] = [];
  const own = events.filter((e) => e.jobId === job.id);

  // PO created
  const created = own.find((e) => e.type === 'job_created');
  items.push({
    id: `created-${job.id}`, kind: 'created', actor: 'team', dates: true,
    at: created?.createdAt ?? dayStart(job.poDate), dateOnly: created ? undefined : job.poDate,
    title: 'PO created', detail: `Qty ${job.quantity} · dispatch date ${formatShort(job.originalDispatchDate)}`,
  });

  if (job.acceptedAt) {
    items.push({ id: `accepted-${job.id}`, kind: 'accepted', actor: 'vendor', at: job.acceptedAt, title: 'Job accepted' });
  }

  // stages: start (time from the stage_started event if logged, else the SOP day), completion via its update
  const completionAt = new Map<string, string>();
  for (const u of job.updates) if (u.isCompletion) completionAt.set(u.stageId, u.createdAt);
  job.stages.forEach((s, i) => {
    if (s.startDate) {
      const ev = own.filter((e) => e.type === 'stage_started' && e.stageName === s.name).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      // without a time: just after the previous stage was completed that day, else the start of the day
      const prev = i > 0 ? completionAt.get(job.stages[i - 1].id) : undefined;
      const fallback = prev && toISODate(new Date(prev)) === s.startDate ? plusOneMs(prev) : dayStart(s.startDate);
      items.push({
        id: `start-${s.id}`, kind: 'stage_started', actor: 'vendor', stageName: s.name,
        at: ev?.createdAt ?? fallback, dateOnly: ev ? undefined : s.startDate,
        title: `Started ${s.name}`, detail: `SOP ${formatShort(s.startDate)}`,
      });
    }
    if (s.status === 'completed' && !completionAt.has(s.id) && s.endDate) {
      items.push({
        id: `done-${s.id}`, kind: 'stage_completed', actor: 'vendor', stageName: s.name,
        at: timestampAt(s.endDate, '12:00'), dateOnly: s.endDate,
        title: s.name === 'Dispatch' ? 'Dispatched' : `Completed ${s.name}`, detail: `EOP ${formatShort(s.endDate)}`,
      });
    }
  });

  // updates (proof): progress photos / videos and stage completions
  const stageById = new Map(job.stages.map((s) => [s.id, s]));
  for (const u of job.updates) {
    const stage = stageById.get(u.stageId);
    const kinds = u.media.map((m) => m.kind);
    const what = kinds.length === 1 ? kinds[0] : kinds.every((k) => k === 'photo') ? `${kinds.length} photos` : `${kinds.length} files`;
    items.push(u.isCompletion
      ? {
        id: `update-${u.id}`, kind: 'stage_completed', actor: 'vendor', stageName: u.stageName, at: u.createdAt,
        title: u.stageName === 'Dispatch' ? 'Dispatched' : `Completed ${u.stageName}`,
        detail: [stage?.endDate ? `EOP ${formatShort(stage.endDate)}` : '', `${what} as proof`].filter(Boolean).join(' · '),
        comment: u.comment, media: u.media,
      }
      : {
        id: `update-${u.id}`, kind: 'photo', actor: 'vendor', stageName: u.stageName, at: u.createdAt,
        title: `Progress ${what} · ${u.stageName}`, comment: u.comment, media: u.media,
      });
  }

  // date requests and their decisions
  for (const r of job.dateRequests) {
    const range = formatRange(r.currentDate, r.requestedDate);
    items.push({
      id: `req-${r.id}`, kind: 'date_requested', actor: 'vendor', dates: true, requestId: r.id, at: r.createdAt,
      title: `Asked to move the dispatch date ${range}`, detail: `Reason: ${requestReasonText(r)}`,
    });
    if (!r.decidedAt) continue;
    if (r.status === 'approved') {
      items.push({
        id: `dec-${r.id}`, kind: 'date_approved', actor: 'team', dates: true, requestId: r.id, at: r.decidedAt,
        title: `Dispatch date changed ${range}`, detail: 'Date request approved', comment: r.decisionComment,
      });
    } else if (r.status === 'rejected') {
      items.push({
        id: `dec-${r.id}`, kind: 'date_rejected', actor: 'team', dates: true, requestId: r.id, at: r.decidedAt,
        title: `Date request rejected · ${formatShort(r.currentDate)} stays`, comment: r.decisionComment,
      });
    } else if (r.status === 'withdrawn') {
      items.push({
        id: `dec-${r.id}`, kind: 'date_withdrawn', actor: 'vendor', dates: true, requestId: r.id, at: r.decidedAt,
        title: `Date request ${range} withdrawn`,
      });
    }
  }

  // from the activity log: reminders, late / at risk, escalations
  for (const e of own) {
    const def = EVENT_ITEMS[e.type];
    if (def) items.push({ id: `event-${e.id}`, ...def, at: e.createdAt, detail: e.text });
  }

  return items.sort((a, b) => b.at.localeCompare(a.at));
}

/**
 * NEW since the last review (C2 highlights): what the vendor did after `reviewedBefore`
 * (the review time before this visit; undefined = nobody has opened the PO yet → everything the vendor did).
 * Items known only by day are never NEW – their time is a guess.
 */
export function isNewSinceReview(item: HistoryItem, reviewedBefore: string | undefined): boolean {
  return item.actor === 'vendor' && !item.dateOnly && (!reviewedBefore || item.at > reviewedBefore);
}

/** "Today 07:55" · "Yesterday 16:10" · "20 Dec 14:30" · day only: "20 Dec". */
export function historyTimeText(item: Pick<HistoryItem, 'at' | 'dateOnly'>, today = todayISO()): string {
  if (item.dateOnly) return formatShort(item.dateOnly);
  const d = new Date(item.at);
  const day = toISODate(d);
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (day === today) return `Today ${time}`;
  if (day === addDays(today, -1)) return `Yesterday ${time}`;
  return `${formatShort(day)} ${time}`;
}

// ---------- "Upcoming" block at the top of the C2 timeline (23 Dec Phase 7b review) ----------
export type SurfaceFinishRuleState = 'reached' | 'open' | 'missed';

/** 5-day rule: Surface Finish reached (Q2: started) / still open / deadline passed without it. */
export function surfaceFinishRuleState(job: Job, today = todayISO()): SurfaceFinishRuleState {
  if (surfaceFinishReached(job)) return 'reached';
  return surfaceFinishDeadline(job) < today ? 'missed' : 'open';
}

export interface UpcomingItem {
  id: string;
  kind: 'reminder' | 'rule' | 'dispatch';
  date: string;
  title: string;
  /** reminder: planned · rule: reached / open / missed · dispatch: due / late */
  state: 'planned' | SurfaceFinishRuleState | 'due' | 'late';
}

/**
 * What is still ahead for an open PO, furthest first (the timeline is newest first): the dispatch date,
 * the 5-day rule (Surface Finish deadline) and planned reminders. Dispatched POs have nothing upcoming.
 * Sent reminders are history (reminder_sent events); a reminder that was not sent is not shown.
 */
export function upcomingItems(job: Job, slots: ReminderSlot[], today = todayISO()): UpcomingItem[] {
  if (isJobCompleted(job)) return [];
  const items: UpcomingItem[] = [
    { id: 'dispatch', kind: 'dispatch', date: job.dispatchDate, title: 'Dispatch date', state: job.dispatchDate < today ? 'late' : 'due' },
    {
      id: 'rule', kind: 'rule', date: surfaceFinishDeadline(job), state: surfaceFinishRuleState(job, today),
      title: `Surface Finish reached (${RISK_DAYS_BEFORE_DISPATCH}-day rule)`,
    },
    ...slots.filter((s) => s.state === 'planned').map((s): UpcomingItem => ({
      id: `reminder-${s.daysBefore}`, kind: 'reminder', date: s.date, state: 'planned',
      title: `Reminder ${s.daysBefore} days before dispatch`,
    })),
  ];
  return items.sort((a, b) => b.date.localeCompare(a.date));
}
