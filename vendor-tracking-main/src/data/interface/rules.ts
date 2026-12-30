/**
 * BUSINESS RULES (docs/data-interface.md §4, docs/requirements.md §3)
 * ------------------------------------------------------------------
 * Pure functions, no I/O. Used by
 *   - the UI, to show status/colors and to disable actions that are not allowed,
 *   - every DataService implementation, to enforce the same rules again
 *     (mock: these functions; Supabase: mirrored in SQL functions).
 *
 * "Today" is always the last, optional parameter (default `todayISO()`), so tests can fix it.
 */
import {
  DATE_REQUEST_REASONS, DISPATCH_POSITION, STAGE_COUNT, SURFACE_FINISH_POSITION,
  ActivityEvent, ActivityType, CreatePurchaseOrderInput, CreateVendorInput, DataError, DateRequest, DateRequestInput, DateRequestReason, Health, ImportIssue, ImportIssueField,
  ImportRow, Job, ProofFile, SalesOrderRef, Stage, Tone, Vendor, VendorSummary,
} from './types';
import { addDays, dateOfTimestamp, daysBetween, formatShort, isISODate, pluralDays, todayISO } from '../../utils/dates';

// =====================================================================================
// Constants
// =====================================================================================
export const RISK_DAYS_BEFORE_DISPATCH = 5;
export const REMINDER_DAYS_BEFORE_DISPATCH: readonly number[] = [10, 5];
export const MAX_VIDEO_SECONDS = 10;

// =====================================================================================
// Assumptions for open questions (requirements.md §9) – change ONE line if the answer differs
// =====================================================================================
/** Q1: the vendor may pick an earlier SOP than today (not in the future, not before the previous EOP). */
export const SOP_BACKDATING_ALLOWED: boolean = true;
/** Q2: "Surface Finish reached" for the 5-day rule means stage 11 is 'started' (in progress or completed) – or only 'completed'. */
export const SURFACE_FINISH_REACHED_WHEN = 'started' as 'started' | 'completed';
/** Q4: a progress update needs one photo or video (like a completion). */
export const PROOF_REQUIRED_FOR_PROGRESS_UPDATE: boolean = true;
/** Q5: at most one pending dispatch date request per job. */
export const ONE_OPEN_REQUEST_PER_JOB: boolean = true;
/** Q5: the vendor may withdraw a pending request. */
export const WITHDRAW_ALLOWED: boolean = true;
/** Q6: vendor performance compares the actual dispatch with the 'current' (approved) or the 'original' dispatch date. */
export const PERFORMANCE_COMPARES_TO = 'current' as 'current' | 'original';
/** Q6: vendor performance looks at POs dispatched in the last N days. */
export const PERFORMANCE_PERIOD_DAYS = 90;
/** Q7: "No update for X days" – X. */
export const STALE_AFTER_DAYS = 3;

// =====================================================================================
// Stages
// =====================================================================================
export function stageAt(stages: Stage[], position: number): Stage | undefined {
  return stages.find((s) => s.position === position);
}

/** The stage that is in progress, if any. */
export function runningStage(stages: Stage[]): Stage | undefined {
  return stages.find((s) => s.status === 'in_progress');
}

/** The running stage, else the first stage that is not started (undefined when all are completed). */
export function currentStage(stages: Stage[]): Stage | undefined {
  return runningStage(stages) ?? [...stages].sort(byPosition).find((s) => s.status === 'not_started');
}

export function nextStageAfter(stages: Stage[], stage: Stage): Stage | undefined {
  return stageAt(stages, stage.position + 1);
}

export function previousStage(stages: Stage[], stage: Stage): Stage | undefined {
  return stageAt(stages, stage.position - 1);
}

export function completedCount(stages: Stage[]): number {
  return stages.filter((s) => s.status === 'completed').length;
}

/** A job is completed when Dispatch (stage 13) is completed. */
export function isJobCompleted(job: Job): boolean {
  return job.status === 'completed' || stageAt(job.stages, DISPATCH_POSITION)?.status === 'completed';
}

/** The actual dispatch date (EOP of stage 13), if dispatched. */
export function dispatchedOn(job: Job): string | undefined {
  const dispatch = stageAt(job.stages, DISPATCH_POSITION);
  return dispatch?.status === 'completed' ? dispatch.endDate : undefined;
}

/**
 * The earliest allowed SOP for a stage (also the minimum of the V7 date picker):
 *  - stage 1 (RM): the day the job was accepted (decided 22 Dec),
 *  - later stages: the previous stage's EOP.
 */
export function earliestStartDate(job: Job, stage: Stage): string | undefined {
  const previous = previousStage(job.stages, stage);
  if (previous) return previous.endDate;
  return job.acceptedAt ? dateOfTimestamp(job.acceptedAt) : undefined;
}

/**
 * Checks whether `stage` can be started now (with `startDate`, default today).
 * Throws JOB_NOT_ACCEPTED | STAGE_ALREADY_STARTED | STAGE_OUT_OF_ORDER | INVALID_DATE | NOT_FOUND.
 */
export function assertCanStart(job: Job, stage: Stage, startDate?: string, today = todayISO()): void {
  assertStageOfJob(job, stage);
  if (job.status === 'new') throw new DataError('JOB_NOT_ACCEPTED');
  if (stage.status !== 'not_started') throw new DataError('STAGE_ALREADY_STARTED');
  const blocked = job.stages.some(
    (s) => s.status === 'in_progress' || (s.position < stage.position && s.status !== 'completed'),
  );
  if (blocked) throw new DataError('STAGE_OUT_OF_ORDER');

  const sop = startDate ?? today;
  if (!isISODate(sop)) throw new DataError('INVALID_DATE', 'Start date is not a valid date');
  if (sop > today) throw new DataError('INVALID_DATE', 'Start date cannot be in the future');
  if (!SOP_BACKDATING_ALLOWED && sop !== today) throw new DataError('INVALID_DATE', 'Start date must be today');
  const earliest = earliestStartDate(job, stage);
  if (earliest && sop < earliest) {
    throw new DataError('INVALID_DATE', stage.position === 1
      ? 'Start date cannot be before the job was accepted'
      : 'Start date cannot be before the previous stage ended');
  }
}

/** True if `stage` can be started today (used to show V7 instead of V4, and to enable buttons). */
export function canStart(job: Job, stage: Stage, today = todayISO()): boolean {
  return passes(() => assertCanStart(job, stage, undefined, today));
}

/** Exactly one photo or one video (≤ 10 s). Throws PROOF_MISSING | PROOF_INVALID. */
export function assertValidProof(proof: ProofFile | null | undefined): void {
  if (!proof || !proof.uri) throw new DataError('PROOF_MISSING');
  if (proof.kind !== 'photo' && proof.kind !== 'video') throw new DataError('PROOF_INVALID', 'Unknown proof type');
  const mime = (proof.mimeType ?? '').toLowerCase();
  if (proof.kind === 'photo' && !mime.startsWith('image/')) throw new DataError('PROOF_INVALID', 'A photo must be an image');
  if (proof.kind === 'video' && !mime.startsWith('video/')) throw new DataError('PROOF_INVALID', 'A video must be a video file');
  if (proof.kind === 'video' && proof.durationSec !== undefined && proof.durationSec > MAX_VIDEO_SECONDS) {
    throw new DataError('PROOF_INVALID', `Video is longer than ${MAX_VIDEO_SECONDS} seconds`);
  }
}

/** Only the running stage can be completed, with one valid proof. Throws STAGE_NOT_RUNNING | PROOF_MISSING | PROOF_INVALID. */
export function assertCanComplete(job: Job, stage: Stage, proof: ProofFile | null | undefined): void {
  assertStageOfJob(job, stage);
  if (stage.status !== 'in_progress') throw new DataError('STAGE_NOT_RUNNING');
  assertValidProof(proof);
}

/** Progress updates only on the running stage; proof required (assumption Q4). */
export function assertCanAddProgressUpdate(job: Job, stage: Stage, proof: ProofFile | null | undefined): void {
  assertStageOfJob(job, stage);
  if (stage.status !== 'in_progress') throw new DataError('STAGE_NOT_RUNNING');
  if (PROOF_REQUIRED_FOR_PROGRESS_UPDATE || proof) assertValidProof(proof);
}

// =====================================================================================
// Dispatch date, health, attention
// =====================================================================================
/** Stage 11 reached (assumption Q2: started or completed). */
export function surfaceFinishReached(job: Job): boolean {
  const sf = stageAt(job.stages, SURFACE_FINISH_POSITION);
  if (!sf) return false;
  if (SURFACE_FINISH_REACHED_WHEN === 'completed') return sf.status === 'completed';
  return sf.status !== 'not_started';
}

/** Days from today to the dispatch date (negative = dispatch date has passed). */
export function daysUntilDispatch(job: Job, today = todayISO()): number {
  return daysBetween(today, job.dispatchDate);
}

/** Days after the dispatch date for a job that is not dispatched yet (0 if not late or completed). */
export function daysLate(job: Job, today = todayISO()): number {
  if (isJobCompleted(job)) return 0;
  return Math.max(0, -daysUntilDispatch(job, today));
}

/** The dispatch date a completed job is measured against (assumption Q6). */
export function performanceTargetDate(job: Job): string {
  return PERFORMANCE_COMPARES_TO === 'original' ? job.originalDispatchDate : job.dispatchDate;
}

/** For a completed job: days dispatched after the target date (0 if on time); undefined if not dispatched. */
export function dispatchDelayDays(job: Job): number | undefined {
  const actual = dispatchedOn(job);
  if (!actual) return undefined;
  return Math.max(0, daysBetween(performanceTargetDate(job), actual));
}

/** Push reminder dates: dispatch date − 10 and − 5 days. */
export function reminderDates(job: Job): string[] {
  return REMINDER_DAYS_BEFORE_DISPATCH.map((d) => addDays(job.dispatchDate, -d));
}

export type ReminderState = 'sent' | 'planned' | 'missed' | 'not_needed';
export interface ReminderSlot { daysBefore: number; date: string; state: ReminderState }

/**
 * C2 "Reminders (push to vendor)": one line per reminder rule (10 and 5 days before dispatch).
 *  - sent:       a `reminder_sent` event for this PO exists on that date
 *  - planned:    the date is today or later and the PO is still open
 *  - missed:     the date has passed and no reminder was logged (e.g. the dispatch date was moved later)
 *  - not_needed: the PO is dispatched and no reminder was sent on that date
 */
export function reminderSchedule(job: Job, activity: ActivityEvent[], today = todayISO()): ReminderSlot[] {
  const sentOn = new Set(
    activity.filter((a) => a.jobId === job.id && a.type === 'reminder_sent').map((a) => dateOfTimestamp(a.createdAt)),
  );
  return REMINDER_DAYS_BEFORE_DISPATCH.map((daysBefore) => {
    const date = addDays(job.dispatchDate, -daysBefore);
    const state: ReminderState = sentOn.has(date) ? 'sent'
      : isJobCompleted(job) ? 'not_needed'
      : date >= today ? 'planned' : 'missed';
    return { daysBefore, date, state };
  });
}

/** Surface Finish should be reached by this date (dispatch date − 5). */
export function surfaceFinishDeadline(job: Job): string {
  return addDays(job.dispatchDate, -RISK_DAYS_BEFORE_DISPATCH);
}

/** V7 amber hint: shown when the Surface Finish deadline is this many days away or less (assumption, 22 Dec). */
export const SURFACE_FINISH_HINT_DAYS = 7;

/**
 * V7 "Dispatch 18 Dec · Surface Finish should be reached by 13 Dec" hint: the stage to start is Surface Finish or
 * before it, Surface Finish is not reached yet, and its deadline is near (≤ SURFACE_FINISH_HINT_DAYS) or passed.
 */
export function showSurfaceFinishHint(job: Job, stage: Stage, today = todayISO()): boolean {
  if (isJobCompleted(job) || surfaceFinishReached(job) || stage.position > SURFACE_FINISH_POSITION) return false;
  return daysBetween(today, surfaceFinishDeadline(job)) <= SURFACE_FINISH_HINT_DAYS;
}

/** Status of a PO. Order of checks: done → late → at risk → new → on track (unaccepted POs can be late too). */
export function computeHealth(job: Job, today = todayISO()): Health {
  if (isJobCompleted(job)) return 'done';
  if (today > job.dispatchDate) return 'late';
  if (today >= surfaceFinishDeadline(job) && !surfaceFinishReached(job)) return 'at_risk';
  return job.status === 'new' ? 'new' : 'on_track';
}

const HEALTH_RANK: Record<Health, number> = { late: 0, at_risk: 1, new: 2, on_track: 3, done: 4 };

/** Sort key: late (0) < at risk < new < on track < done (4). */
export function healthRank(health: Health): number {
  return HEALTH_RANK[health];
}

/** Vendor app "Needs attention": late, at risk or new. */
export function needsVendorAttention(job: Job, today = todayISO()): boolean {
  const h = computeHealth(job, today);
  return h === 'late' || h === 'at_risk' || h === 'new';
}

/** Admin portal "Needs your action": late, at risk, or a pending date request. */
export function needsAdminAction(job: Job, today = todayISO()): boolean {
  if (isJobCompleted(job)) return false;
  const h = computeHealth(job, today);
  return h === 'late' || h === 'at_risk' || !!job.pendingDateRequest;
}

/**
 * Tag + one-line "what to do" for an attention PO in the vendor app (V2), or null.
 * e.g. { label: 'LATE · 1 DAY', tone: 'red', todo: 'Dispatch was 07 Dec – update or change date' }
 */
export function attentionLabel(job: Job, today = todayISO()): { label: string; tone: Tone; todo: string } | null {
  switch (computeHealth(job, today)) {
    case 'late': {
      const n = daysLate(job, today);
      return {
        label: `LATE · ${pluralDays(n).toUpperCase()}`,
        tone: 'red',
        todo: `Dispatch was ${formatShort(job.dispatchDate)} – ${job.status === 'new' ? 'accept the job' : 'update or change date'}`,
      };
    }
    case 'at_risk': {
      const overdue = today > surfaceFinishDeadline(job);
      return {
        label: 'AT RISK',
        tone: 'amber',
        todo: job.status === 'new'
          ? `Accept the job – dispatch ${formatShort(job.dispatchDate)}`
          : `Dispatch ${formatShort(job.dispatchDate)} – Surface Finish ${overdue ? 'is overdue' : 'is due today'}`,
      };
    }
    case 'new':
      return { label: 'ACCEPT TODAY', tone: 'blue', todo: `Accept the job – dispatch ${formatShort(job.dispatchDate)}` };
    default:
      return null;
  }
}

/** Date of the vendor's latest activity on a job (update, stage start/end, acceptance). */
export function lastActivityDate(job: Job): string | undefined {
  const dates: string[] = [];
  if (job.lastUpdateAt) dates.push(dateOfTimestamp(job.lastUpdateAt));
  if (job.acceptedAt) dates.push(dateOfTimestamp(job.acceptedAt));
  for (const s of job.stages) {
    if (s.startDate) dates.push(s.startDate);
    if (s.endDate) dates.push(s.endDate);
  }
  return dates.sort().at(-1);
}

/** "No update for X days" (assumption Q7): accepted/running job without vendor activity for STALE_AFTER_DAYS. */
export function isAwaitingUpdate(job: Job, today = todayISO()): boolean {
  if (job.status === 'new' || isJobCompleted(job)) return false;
  const last = lastActivityDate(job) ?? job.poDate;
  return daysBetween(last, today) >= STALE_AFTER_DAYS;
}

// =====================================================================================
// Admin "Needs your action" items (C1, C2, C8)
// =====================================================================================
export type AdminActionKind = 'late' | 'date_request' | 'at_risk';
export interface AdminActionItem {
  job: Job;
  kind: AdminActionKind;
  label: string; // tag text: LATE / DATE REQUEST / AT RISK
  tone: Tone;
  text: string; // one-line description
}

const ACTION_ORDER: Record<AdminActionKind, number> = { late: 0, date_request: 1, at_risk: 2 };

export function dateRequestReasonLabel(reason: DateRequestReason): string {
  return DATE_REQUEST_REASONS.find((r) => r.value === reason)?.label ?? reason;
}

/**
 * The action item for one PO, or null. One item per PO, so the count equals `needsAdminAction`.
 * A pending date request wins over late / at risk, because deciding it is the action
 * (assumption – the docs show the three kinds but not a PO that is late AND has a request).
 */
export function adminActionFor(job: Job, today = todayISO()): AdminActionItem | null {
  if (!needsAdminAction(job, today)) return null;
  const req = job.pendingDateRequest;
  if (req) {
    return {
      job, kind: 'date_request', label: 'DATE REQUEST', tone: 'purple',
      text: `Asks to move dispatch ${formatShort(req.currentDate)} → ${formatShort(req.requestedDate)} · ${dateRequestReasonLabel(req.reason).toLowerCase()}`,
    };
  }
  const stage = currentStage(job.stages);
  if (computeHealth(job, today) === 'late') {
    const where = job.status === 'new' ? ' – not accepted yet' : !stage ? '' : stage.status === 'in_progress'
      ? ` – ${stage.name} (${stage.position}/${STAGE_COUNT}) still running`
      : ` – ${stage.name} (${stage.position}/${STAGE_COUNT}) not started yet`;
    return { job, kind: 'late', label: 'LATE', tone: 'red', text: `Dispatch date ${formatShort(job.dispatchDate)} passed${where}` };
  }
  const n = daysUntilDispatch(job, today);
  return {
    job, kind: 'at_risk', label: 'AT RISK', tone: 'amber',
    text: `${n === 0 ? 'Dispatch today' : `Dispatch in ${pluralDays(n)}`}, Surface Finish not reached yet`,
  };
}

/** All action items, ordered late → date request → at risk, then by dispatch date. */
export function adminActionItems(jobs: Job[], today = todayISO()): AdminActionItem[] {
  return jobs
    .map((j) => adminActionFor(j, today))
    .filter((x): x is AdminActionItem => x !== null)
    .sort((a, b) => ACTION_ORDER[a.kind] - ACTION_ORDER[b.kind] || a.job.dispatchDate.localeCompare(b.job.dispatchDate));
}

// ---------- hiding items of the box for a while (29 Dec – only for me, stored in this browser) ----------
export type HideOption = '1h' | 'tomorrow';
export const HIDE_OPTION_LABELS: Record<HideOption, string> = { '1h': 'Hide 1 h', tomorrow: 'Until tomorrow' };
/** "Until tomorrow" = tomorrow at this hour (local time), the start of the working day. */
export const HIDE_UNTIL_TOMORROW_HOUR = 8;

/** One hidden "Needs your action" item: what it was when hidden, so it comes back when something changes. */
export interface HiddenAction {
  jobId: string;
  kind: AdminActionKind;
  until: string; // timestamp
  lastVendorActivityAt?: string; // the PO's value when hidden
}

/** End of hiding: now + 1 hour, or tomorrow 08:00 local time. */
export function hideUntil(option: HideOption, now: Date = new Date()): string {
  if (option === '1h') return new Date(now.getTime() + 60 * 60 * 1000).toISOString();
  const t = new Date(now);
  t.setDate(t.getDate() + 1);
  t.setHours(HIDE_UNTIL_TOMORROW_HOUR, 0, 0, 0);
  return t.toISOString();
}

/**
 * Is this item hidden right now? Only while the time has not passed AND nothing changed: a different kind (at risk →
 * late, a new date request) or new vendor activity on the PO brings it back at once.
 */
export function isActionHidden(item: AdminActionItem, hidden: HiddenAction[], nowIso: string): boolean {
  const h = hidden.find((x) => x.jobId === item.job.id);
  return !!h && h.until > nowIso && h.kind === item.kind && h.lastVendorActivityAt === item.job.lastVendorActivityAt;
}

/** Split the box: what to show, what is hidden. */
export function splitHiddenActions(items: AdminActionItem[], hidden: HiddenAction[], nowIso: string) {
  const visible: AdminActionItem[] = [];
  const hiddenNow: AdminActionItem[] = [];
  for (const item of items) (isActionHidden(item, hidden, nowIso) ? hiddenNow : visible).push(item);
  return { visible, hidden: hiddenNow };
}

/** A vendor alert hidden for a while (V12, 29 Dec – on this device only). */
export interface HiddenAlert {
  alertId: string; // late-<job>, atrisk-<job>, newjob-<job>: a change (at risk → late) is a new alert, so it shows at once
  until: string; // timestamp
}

/** V12: only "Needs your action" alerts can be hidden; answers and reminders always show. */
export function splitHiddenAlerts<A extends { id: string; needsAction: boolean }>(alerts: A[], hidden: HiddenAlert[], nowIso: string) {
  const visible: A[] = [];
  const hiddenNow: A[] = [];
  for (const a of alerts) {
    const isHidden = a.needsAction && hidden.some((h) => h.alertId === a.id && h.until > nowIso);
    (isHidden ? hiddenNow : visible).push(a);
  }
  return { visible, hidden: hiddenNow };
}

/** An answer alert the vendor has opened (V12, 29 Dec – on this device only); `until` = when the entry is dropped. */
export interface SeenAlert { alertId: string; until: string }

/** How long an opened answer is remembered (it is not shown again in that time). */
export const SEEN_ALERT_KEEP_DAYS = 365;

/** V12 (29 Dec): answers from the purchase team count in the badge until opened; once opened they leave the list. */
export function isOpenedAnswer(alert: { id: string; type: string }, seen: SeenAlert[]): boolean {
  return alert.type === 'date_request_answered' && seen.some((s) => s.alertId === alert.id);
}

/** V12 tab badge: "Needs your action" alerts + answers not opened yet (both without the hidden / opened ones). */
export function alertsBadgeCount(alerts: { needsAction: boolean; type: string }[]): number {
  return alerts.filter((a) => a.needsAction || a.type === 'date_request_answered').length;
}

/**
 * Order of the C1 list (feedback 22 Dec Phase 6, extended 29 Dec): first the POs of the "Needs your action" box, in
 * the box's order (late → date request → at risk, then dispatch date), then POs with a vendor update nobody has
 * reviewed yet (newest update first), then the others by status (new → on track → done) and dispatch date.
 */
export function sortForAdminList(jobs: Job[], today = todayISO()): Job[] {
  const boxOrder = new Map(adminActionItems(jobs, today).map((item, i) => [item.job.id, i]));
  return [...jobs].sort((a, b) => {
    const ia = boxOrder.get(a.id) ?? Infinity;
    const ib = boxOrder.get(b.id) ?? Infinity;
    if (ia !== ib) return ia - ib;
    const ua = hasUnreviewedUpdate(a);
    const ub = hasUnreviewedUpdate(b);
    if (ua !== ub) return ua ? -1 : 1;
    if (ua && ub && a.lastVendorActivityAt !== b.lastVendorActivityAt) {
      return (b.lastVendorActivityAt ?? '').localeCompare(a.lastVendorActivityAt ?? '');
    }
    return HEALTH_RANK[computeHealth(a, today)] - HEALTH_RANK[computeHealth(b, today)] ||
      a.dispatchDate.localeCompare(b.dispatchDate) || a.poNumber.localeCompare(b.poNumber);
  });
}

// =====================================================================================
// Sales orders
// =====================================================================================
/** Worst status of a set of POs: late > at risk > new > on track > done. Empty list → 'done'. */
export function worstHealth(jobs: Job[], today = todayISO()): Health {
  let worst: Health = 'done';
  for (const j of jobs) {
    const h = computeHealth(j, today);
    if (HEALTH_RANK[h] < HEALTH_RANK[worst]) worst = h;
  }
  return worst;
}

export interface SalesOrderGroup {
  salesOrder: SalesOrderRef;
  /** Active POs (not completed): attention first (late, at risk, new), then on track; then by dispatch date. */
  jobs: Job[];
  completedJobs: Job[];
  attentionCount: number; // vendor "needs attention" POs in this SO
  worstHealth: Health; // over all POs of the SO
  progress: { done: number; total: number }; // completed POs / all POs
  stageProgress: { done: number; total: number }; // completed stages / (13 × POs)
  latestDispatchDate: string;
  /** The open PO that holds the SO up most (worst status, then earliest dispatch date). */
  blockingJob?: Job;
  pendingRequestCount: number;
  /** Set by `filterNeedsAttention`: POs of this SO that are hidden by the filter. 0 otherwise. */
  hiddenCount: number;
}

function sortActive(jobs: Job[], today: string): Job[] {
  return [...jobs].sort(
    (a, b) =>
      HEALTH_RANK[computeHealth(a, today)] - HEALTH_RANK[computeHealth(b, today)] ||
      a.dispatchDate.localeCompare(b.dispatchDate) ||
      a.poNumber.localeCompare(b.poNumber),
  );
}

/** Groups POs by sales order (V2, C1b). SOs with the worst status first, then earliest dispatch date. */
export function groupBySalesOrder(jobs: Job[], today = todayISO()): SalesOrderGroup[] {
  const bySo = new Map<string, Job[]>();
  for (const j of jobs) {
    const list = bySo.get(j.salesOrder.soNumber) ?? [];
    list.push(j);
    bySo.set(j.salesOrder.soNumber, list);
  }
  const groups: SalesOrderGroup[] = [];
  for (const list of bySo.values()) {
    const active = sortActive(list.filter((j) => !isJobCompleted(j)), today);
    const completed = list.filter(isJobCompleted).sort((a, b) => b.dispatchDate.localeCompare(a.dispatchDate));
    groups.push({
      salesOrder: list[0].salesOrder,
      jobs: active,
      completedJobs: completed,
      attentionCount: active.filter((j) => needsVendorAttention(j, today)).length,
      worstHealth: worstHealth(list, today),
      progress: { done: completed.length, total: list.length },
      stageProgress: { done: list.reduce((n, j) => n + completedCount(j.stages), 0), total: list.length * STAGE_COUNT },
      latestDispatchDate: list.map((j) => j.dispatchDate).sort().at(-1)!,
      blockingJob: active[0],
      pendingRequestCount: list.filter((j) => j.pendingDateRequest).length,
      hiddenCount: 0,
    });
  }
  return groups.sort((a, b) => {
    const firstDispatch = (g: SalesOrderGroup) => (g.jobs[0] ?? g.completedJobs[0])?.dispatchDate ?? '';
    return (
      HEALTH_RANK[a.worstHealth] - HEALTH_RANK[b.worstHealth] ||
      firstDispatch(a).localeCompare(firstDispatch(b)) ||
      a.salesOrder.soNumber.localeCompare(b.salesOrder.soNumber)
    );
  });
}

/** V2b: keeps only attention POs (still inside their SO) and counts the hidden ones. Drops SOs without attention. */
export function filterNeedsAttention(groups: SalesOrderGroup[], today = todayISO()): SalesOrderGroup[] {
  return groups
    .map((g) => {
      const attention = g.jobs.filter((j) => needsVendorAttention(j, today));
      const total = g.jobs.length + g.completedJobs.length;
      return { ...g, jobs: attention, hiddenCount: total - attention.length };
    })
    .filter((g) => g.jobs.length > 0);
}

// =====================================================================================
// Dispatch date requests
// =====================================================================================
/**
 * Vendor asks for a new dispatch date – only for accepted, not completed jobs (decided 22 Dec).
 * Throws JOB_NOT_ACCEPTED | NOT_ALLOWED | REQUEST_ALREADY_OPEN | INVALID_DATE | MISSING_FIELD.
 */
export function validateDateRequest(job: Job, input: DateRequestInput, today = todayISO()): void {
  if (job.status === 'new') throw new DataError('JOB_NOT_ACCEPTED');
  if (isJobCompleted(job)) throw new DataError('NOT_ALLOWED', 'The job is already completed');
  if (ONE_OPEN_REQUEST_PER_JOB && job.pendingDateRequest) throw new DataError('REQUEST_ALREADY_OPEN');
  if (!isISODate(input.requestedDate)) throw new DataError('INVALID_DATE', 'Requested date is not a valid date');
  if (input.requestedDate < today) throw new DataError('INVALID_DATE', 'Requested date cannot be in the past');
  if (input.requestedDate < job.poDate) throw new DataError('INVALID_DATE', 'Requested date is before the PO date');
  if (input.requestedDate === job.dispatchDate) throw new DataError('INVALID_DATE', 'Requested date is the current dispatch date');
  if (!DATE_REQUEST_REASONS.some((r) => r.value === input.reason)) throw new DataError('MISSING_FIELD', 'Reason is required');
}

/** Days the answer to a date request stays on the vendor's job screen (UI choice, 29 Dec). */
export const DATE_ANSWER_SHOWN_DAYS = 7;

/**
 * V2 / V3 (29 Dec, test feedback: a rejection was only visible in Alerts): the answer to the vendor's LATEST date
 * request (`Job.latestDateRequest`), shown in "My jobs" and on the dispatch row for DATE_ANSWER_SHOWN_DAYS after the
 * decision. Not when a newer request is pending or was withdrawn.
 */
export function recentDateRequestAnswer(latest: DateRequest | undefined, today = todayISO()): DateRequest | undefined {
  if (!latest?.decidedAt || (latest.status !== 'approved' && latest.status !== 'rejected')) return undefined;
  return daysBetween(dateOfTimestamp(latest.decidedAt), today) <= DATE_ANSWER_SHOWN_DAYS ? latest : undefined;
}

export function canRequestDateChange(job: Job): boolean {
  return job.status !== 'new' && !isJobCompleted(job) && !(ONE_OPEN_REQUEST_PER_JOB && job.pendingDateRequest);
}

/** Throws NOT_ALLOWED (withdraw disabled) | REQUEST_NOT_PENDING. */
export function assertCanWithdraw(request: DateRequest): void {
  if (!WITHDRAW_ALLOWED) throw new DataError('NOT_ALLOWED', 'Withdrawing requests is not allowed');
  if (request.status !== 'pending') throw new DataError('REQUEST_NOT_PENDING');
}

/** Purchase team decides. Throws REQUEST_NOT_PENDING | COMMENT_REQUIRED (reject without comment). */
export function assertCanDecide(
  request: DateRequest, decision: 'approve' | 'reject', comment?: string, job?: Job, today = todayISO(),
): void {
  if (request.status !== 'pending') throw new DataError('REQUEST_NOT_PENDING');
  if (decision === 'approve' && job) {
    if (isJobCompleted(job)) throw new DataError('NOT_ALLOWED', 'The job is already completed');
    if (request.requestedDate < today) throw new DataError('INVALID_DATE', 'The requested date has passed – reject the request');
    if (request.requestedDate < job.poDate) throw new DataError('INVALID_DATE', 'Dispatch date is before the PO date');
  }
  if (decision === 'reject' && !comment?.trim()) throw new DataError('COMMENT_REQUIRED');
}

// =====================================================================================
// Escalation (C1 / C2 / C8)
// =====================================================================================
/** A second escalation of the same PO within this time is a double click: it is ignored (decided 29 Dec, 2–4 s → 3 s). */
export const ESCALATION_REPEAT_WINDOW_MS = 24 * 3_600_000;

/**
 * true when the PO was already escalated less than ESCALATION_REPEAT_WINDOW_MS before `nowIso`.
 * escalateJob then returns without logging again and without an error (colleague's bug report #2).
 */
export function isRepeatedEscalation(
  activity: Pick<ActivityEvent, 'type' | 'jobId' | 'createdAt'>[], jobId: string, nowIso: string,
): boolean {
  const now = Date.parse(nowIso);
  return activity.some((a) => a.type === 'escalated' && a.jobId === jobId
    && now - Date.parse(a.createdAt) >= 0 && now - Date.parse(a.createdAt) < ESCALATION_REPEAT_WINDOW_MS);
}

// =====================================================================================
// Vendors and their logins (C5, decided 29 Dec)
//  - only the purchase team creates vendors: "+ Add vendor" or the Excel import (unknown supplier name)
//  - a vendor starts without login; the admin creates one: generated username + password, shown once
//  - one login per vendor for now; forgotten password → admin "Set new password" (shown once)
// =====================================================================================
/** Trimmed input; throws MISSING_FIELD (no name) or DUPLICATE_VENDOR (name exists, case and spaces ignored). */
export function validateCreateVendor(input: CreateVendorInput, existingNames: string[]): CreateVendorInput {
  const name = input.name?.trim() ?? '';
  if (!name) throw new DataError('MISSING_FIELD', 'Missing: vendor name');
  if (existingNames.some((n) => sameKey(n, name))) throw new DataError('DUPLICATE_VENDOR');
  const opt = (s?: string) => s?.trim() || undefined;
  return { name, contactPerson: opt(input.contactPerson), phone: opt(input.phone), email: opt(input.email), address: opt(input.address) };
}

/** Longest base of a generated username (before a number that makes it unique). */
export const USERNAME_MAX_BASE = 12;

/**
 * Username from the vendor name: lowercase letters and digits only, at most 12 characters; "vendor" when nothing is
 * left. Taken (case ignored, compared with ALL logins incl. emails) → "…2", "…3", …
 * "Sample Fab Works" → "samplefabwor", "Vestal" → "vestal" (or "vestal2").
 */
export function vendorUsername(vendorName: string, takenLogins: string[]): string {
  const base = vendorName.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, USERNAME_MAX_BASE) || 'vendor';
  const taken = new Set(takenLogins.map((l) => l.trim().toLowerCase()));
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base}${i}`)) return `${base}${i}`;
}

/** Characters of generated passwords: no look-alikes (0/O, 1/l/I), so it can be read out on the phone. */
export const PASSWORD_ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const PASSWORD_LENGTH = 10;

/**
 * A new random password (10 characters from PASSWORD_ALPHABET, at least one digit). Uses the platform's secure random
 * numbers when available. The real backend generates it on the server (Edge Function), never in the app.
 */
export function generatePassword(randomInt: (max: number) => number = secureRandomInt): string {
  const digits = '23456789';
  for (;;) {
    let pw = '';
    for (let i = 0; i < PASSWORD_LENGTH; i++) pw += PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)];
    if ([...pw].some((c) => digits.includes(c))) return pw;
  }
}

function secureRandomInt(max: number): number {
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint32Array) => Uint32Array } }).crypto;
  if (c?.getRandomValues) return c.getRandomValues(new Uint32Array(1))[0] % max;
  return Math.floor(Math.random() * max);
}

/** C5 summary line: "5 vendors · 2 without login". */
export function vendorLoginCounts(vendors: Pick<Vendor, 'login'>[]): { total: number; withoutLogin: number } {
  return { total: vendors.length, withoutLogin: vendors.filter((v) => !v.login).length };
}

// =====================================================================================
// New PO (C7) and Excel import (C4)
// =====================================================================================
/** Compare PO / SO numbers and vendor names without case, surrounding spaces and doubled spaces. */
export function sameKey(a: string | undefined, b: string | undefined): boolean {
  const key = (v?: string) => (v ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
  return key(a) === key(b);
}

function isPositiveInteger(n: unknown): boolean {
  return typeof n === 'number' && Number.isInteger(n) && n > 0;
}

/**
 * Plausibility check for dispatch dates (decided 29 Dec): a dispatch date more than 2 years after today is almost
 * certainly a typo (e.g. 99999 in an Excel date cell = 13 Oct 2173) → New PO form and Excel import reject it.
 */
export const MAX_DISPATCH_YEARS_AHEAD = 2;
export const DISPATCH_TOO_FAR_TEXT = `Dispatch date is more than ${MAX_DISPATCH_YEARS_AHEAD} years away – check the date`;

/** Latest allowed dispatch date: today + 2 years (same day; text compare of ISO dates). */
export function latestAllowedDispatchDate(today = todayISO()): string {
  return `${Number(today.slice(0, 4)) + MAX_DISPATCH_YEARS_AHEAD}${today.slice(4)}`;
}

export function isDispatchDateTooFar(dispatchDate: string, today = todayISO()): boolean {
  return dispatchDate > latestAllowedDispatchDate(today);
}

/** Required fields of the New PO form (C7). `vendorId` is only required for a new sales order. */
export type PurchaseOrderField = 'poNumber' | 'soNumber' | 'vendorId' | 'part' | 'quantity' | 'poDate' | 'dispatchDate';

export const PURCHASE_ORDER_FIELD_LABELS: Record<PurchaseOrderField, string> = {
  poNumber: 'PO number', soNumber: 'sales order', vendorId: 'vendor', part: 'part', quantity: 'quantity',
  poDate: 'PO date', dispatchDate: 'dispatch date',
};

/**
 * C7: the required fields that are empty or invalid (quantity must be a whole number > 0), in form order.
 * The vendor counts only when the sales order is new (an existing SO brings its vendor).
 */
export function missingPurchaseOrderFields(
  input: Partial<CreatePurchaseOrderInput>,
  existingSalesOrders: SalesOrderRef[],
): PurchaseOrderField[] {
  const missing: PurchaseOrderField[] = [];
  if (!input.poNumber?.trim()) missing.push('poNumber');
  if (!input.soNumber?.trim()) missing.push('soNumber');
  const newSo = !!input.soNumber?.trim() && !existingSalesOrders.some((s) => sameKey(s.soNumber, input.soNumber));
  if (newSo && !input.vendorId) missing.push('vendorId');
  if (!input.part?.trim()) missing.push('part');
  if (!isPositiveInteger(input.quantity)) missing.push('quantity');
  if (!input.poDate) missing.push('poDate');
  if (!input.dispatchDate) missing.push('dispatchDate');
  return missing;
}

/**
 * Validates the New PO form. Returns the vendor and, if the SO exists, that SO.
 * Throws MISSING_FIELD | INVALID_DATE | DUPLICATE_PO | SO_VENDOR_MISMATCH.
 */
export function validateCreatePurchaseOrder(
  input: CreatePurchaseOrderInput,
  existingSalesOrders: SalesOrderRef[],
  existingPoNumbers: string[],
  today = todayISO(),
): { vendorId: string; existingSalesOrder?: SalesOrderRef } {
  // the vendor of a new SO is checked last (below), after duplicates and the SO/vendor rule
  const missing = missingPurchaseOrderFields(input, existingSalesOrders).filter((f) => f !== 'vendorId');
  if (missing.length) throw new DataError('MISSING_FIELD', `Missing: ${missing.map((f) => PURCHASE_ORDER_FIELD_LABELS[f]).join(', ')}`);

  if (!isISODate(input.poDate) || !isISODate(input.dispatchDate)) throw new DataError('INVALID_DATE');
  if (input.dispatchDate < input.poDate) throw new DataError('INVALID_DATE', 'Dispatch date is before the PO date');
  if (isDispatchDateTooFar(input.dispatchDate, today)) throw new DataError('INVALID_DATE', DISPATCH_TOO_FAR_TEXT);
  if (existingPoNumbers.some((p) => sameKey(p, input.poNumber))) throw new DataError('DUPLICATE_PO');

  const so = existingSalesOrders.find((s) => sameKey(s.soNumber, input.soNumber));
  if (so) {
    if (input.vendorId && input.vendorId !== so.vendorId) throw new DataError('SO_VENDOR_MISMATCH');
    return { vendorId: so.vendorId, existingSalesOrder: so };
  }
  if (!input.vendorId) throw new DataError('MISSING_FIELD', 'A new sales order needs a vendor');
  return { vendorId: input.vendorId };
}

/**
 * Checks mapped Excel rows before import. Every issue means the row is skipped (one issue per row).
 *  - missing / invalid required fields (PO number, PO date, SO, supplier, part, quantity)
 *  - an EXISTING PO under another SO than in the app → NOT_ALLOWED, skipped (a PO cannot move to another SO – decided
 *    29 Dec; before, the file's SO was silently ignored). Needs `existingPoSalesOrders` (PO number → SO number).
 *  - a NEW PO with a dispatch date more than 2 years away (typo check, decided 29 Dec) – also while `deferDispatchDate`
 *  - a NEW PO without a valid dispatch date (the company format has no dispatch column: the admin enters it in the
 *    import preview, decided 23 Dec). `deferDispatchDate: true` leaves this check out – the C4 preview uses it while
 *    the dates are still being entered; the data layer always checks.
 *  - the same PO twice in the file → DUPLICATE_PO (the later row)
 *  - an SO with a different supplier than the existing SO / than its first row in the file → SO_VENDOR_MISMATCH
 * Not issues:
 *  - a PO number that already exists in the app → the import updates that PO; it keeps its dispatch date
 *    (date changes go through date requests, decided 23 Dec – Q27);
 *  - a supplier that is not a vendor yet → the import creates the vendor (decided 22 Dec; see `newVendorsInImport`).
 */
export function validateImportRows(
  rows: ImportRow[],
  existingSalesOrders: SalesOrderRef[],
  existingPoNumbers: string[],
  options: { deferDispatchDate?: boolean; today?: string; existingPoSalesOrders?: Record<string, string>; existingPoDispatchDates?: Record<string, string>; completedPoNumbers?: string[] } = {},
): ImportIssue[] {
  const today = options.today ?? todayISO();
  const issues: ImportIssue[] = [];
  const skip = (r: ImportRow, code: ImportIssue['code'], what: string, field: ImportIssueField) =>
    issues.push({ rowNumber: r.rowNumber, code, field, message: `Row ${r.rowNumber}: ${what} – row will be skipped.` });

  // The supplier each SO must have: from the app, else from its first row in the file.
  const soSupplier = new Map<string, string>();
  for (const so of existingSalesOrders) soSupplier.set(so.soNumber.trim().toUpperCase(), so.vendorName);
  for (const r of rows) {
    const key = r.soNumber?.trim().toUpperCase();
    if (key && r.supplier?.trim() && !soSupplier.has(key)) soSupplier.set(key, r.supplier.trim());
  }

  const seenPo = new Set<string>();
  for (const r of rows) {
    if (!r.poNumber?.trim()) { skip(r, 'MISSING_FIELD', 'PO number missing', 'poNumber'); continue; }
    const poKey = r.poNumber.trim().toUpperCase();
    if (seenPo.has(poKey)) { skip(r, 'DUPLICATE_PO', `${r.poNumber.trim()} appears more than once in the file`, 'poNumber'); continue; }
    seenPo.add(poKey);
    if (!r.poDate) { skip(r, 'MISSING_FIELD', 'PO date missing', 'poDate'); continue; }
    if (!isISODate(r.poDate)) { skip(r, 'INVALID_DATE', 'PO date is not a valid date', 'poDate'); continue; }
    if (!r.soNumber?.trim()) { skip(r, 'MISSING_FIELD', 'SO missing', 'soNumber'); continue; }
    if (!r.supplier?.trim()) { skip(r, 'MISSING_FIELD', 'supplier missing', 'supplier'); continue; }
    if (!r.part?.trim()) { skip(r, 'MISSING_FIELD', 'part missing', 'part'); continue; }
    if (!isPositiveInteger(r.quantity)) { skip(r, 'MISSING_FIELD', 'quantity missing or not a whole number', 'quantity'); continue; }
    const isNew = !existingPoNumbers.some((p) => sameKey(p, r.poNumber));
    const appSo = options.existingPoSalesOrders?.[poKey];
    if (!isNew && options.completedPoNumbers?.some((p) => sameKey(p, r.poNumber))) {
      skip(r, 'NOT_ALLOWED', `${r.poNumber.trim()} is completed and is not changed`, 'poNumber'); continue;
    }
    const appVendor = appSo ? existingSalesOrders.find((s) => sameKey(s.soNumber, appSo))?.vendorName : undefined;
    if (!isNew && appVendor && sameKey(appSo, r.soNumber) && !sameKey(appVendor, r.supplier)) {
      skip(r, 'NOT_ALLOWED', `${r.poNumber.trim()} is with ${appVendor} in the app, not ${r.supplier.trim()} (a PO cannot move to another vendor)`, 'supplier');
      continue;
    }
    if (!isNew && appSo && !sameKey(appSo, r.soNumber)) {
      skip(r, 'NOT_ALLOWED', `${r.poNumber.trim()} belongs to ${appSo} in the app, not ${r.soNumber.trim()} (a PO cannot move to another sales order)`, 'soNumber');
      continue;
    }
    const appDispatch = options.existingPoDispatchDates?.[poKey];
    if (!isNew && appDispatch && r.poDate > appDispatch) {
      skip(r, 'INVALID_DATE', 'PO date is after the dispatch date in the app', 'poDate'); continue;
    }
    if (isNew && r.dispatchDate && isISODate(r.dispatchDate) && r.dispatchDate < r.poDate) {
      skip(r, 'INVALID_DATE', 'dispatch date is before the PO date', 'dispatchDate'); continue;
    }
    if (isNew && !options.deferDispatchDate) {
      if (!r.dispatchDate) { skip(r, 'MISSING_FIELD', 'dispatch date missing', 'dispatchDate'); continue; }
      if (!isISODate(r.dispatchDate)) { skip(r, 'INVALID_DATE', 'dispatch date is not a valid date', 'dispatchDate'); continue; }
    }
    if (isNew && r.dispatchDate && isISODate(r.dispatchDate) && isDispatchDateTooFar(r.dispatchDate, today)) {
      skip(r, 'INVALID_DATE', `dispatch date is more than ${MAX_DISPATCH_YEARS_AHEAD} years away (check the date)`, 'dispatchDate'); continue;
    }
    const expected = soSupplier.get(r.soNumber.trim().toUpperCase());
    if (expected && !sameKey(expected, r.supplier)) {
      issues.push({
        rowNumber: r.rowNumber, code: 'SO_VENDOR_MISMATCH', field: 'supplier',
        message: `Row ${r.rowNumber}: ${r.soNumber.trim()} lists two different suppliers – all POs of one SO must go to the same vendor.`,
      });
    }
  }
  return issues;
}

/**
 * Suppliers of importable rows (rows without issues) that are not vendors yet; the import creates them.
 * Names as first written in the file, each once (case and spaces ignored).
 */
export function newVendorsInImport(rows: ImportRow[], issues: ImportIssue[], knownVendorNames: string[]): string[] {
  const bad = new Set(issues.map((i) => i.rowNumber));
  const names: string[] = [];
  for (const r of rows) {
    const name = r.supplier?.trim();
    if (!name || bad.has(r.rowNumber)) continue;
    if (knownVendorNames.some((v) => sameKey(v, name)) || names.some((n) => sameKey(n, name))) continue;
    names.push(name);
  }
  return names;
}

/** Counts for the C4 preview chips. */
export function summarizeImport(rows: ImportRow[], issues: ImportIssue[], existingPoNumbers: string[], knownVendorNames: string[]) {
  const bad = new Set(issues.map((i) => i.rowNumber));
  const ok = rows.filter((r) => !bad.has(r.rowNumber));
  const updated = ok.filter((r) => existingPoNumbers.some((p) => sameKey(p, r.poNumber))).length;
  return {
    newPos: ok.length - updated,
    updated,
    withErrors: bad.size,
    newVendors: newVendorsInImport(rows, issues, knownVendorNames),
  };
}

// =====================================================================================
// Vendor performance (C5) and overview counts (C1)
// =====================================================================================
/**
 * Vendor KPIs from that vendor's jobs (requirements.md §6).
 * On-time = dispatched POs (in the period) with actual dispatch ≤ target date ÷ dispatched POs.
 * Average delay = mean of max(0, actual − target) in days. `dateRequests`: the vendor's request history (optional).
 */
export function computeVendorPerformance(
  jobs: Job[],
  today = todayISO(),
  dateRequests?: DateRequest[],
): Omit<VendorSummary, 'vendor'> {
  const since = addDays(today, -PERFORMANCE_PERIOD_DAYS);
  const dispatched = jobs.filter((j) => {
    const d = dispatchedOn(j);
    return d !== undefined && d >= since;
  });
  const delays = dispatched.map((j) => dispatchDelayDays(j) ?? 0);
  const requests = dateRequests ?? jobs.flatMap((j) => (j.pendingDateRequest ? [j.pendingDateRequest] : []));
  const count = (s: DateRequest['status']) => requests.filter((r) => r.status === s).length;
  return {
    activeJobs: jobs.filter((j) => !isJobCompleted(j)).length,
    completedJobs: dispatched.length,
    onTimeRate: dispatched.length ? delays.filter((d) => d === 0).length / dispatched.length : null,
    avgDelayDays: dispatched.length ? delays.reduce((a, b) => a + b, 0) / dispatched.length : null,
    lateNow: jobs.filter((j) => computeHealth(j, today) === 'late').length,
    dateRequests: {
      total: count('pending') + count('approved') + count('rejected'),
      pending: count('pending'),
      approved: count('approved'),
      rejected: count('rejected'),
    },
  };
}

/**
 * C5 colors for "bad" performance (assumption Q23 – the PNG shows amber at 75% / 1.6 d and red at 57% / 3.1 d):
 * on-time below 80% amber, below 60% red; average delay above 1 day amber, above 2 days red.
 */
export const ON_TIME_AMBER_BELOW = 0.8;
export const ON_TIME_RED_BELOW = 0.6;
export const AVG_DELAY_AMBER_ABOVE = 1;
export const AVG_DELAY_RED_ABOVE = 2;

export function onTimeTone(rate: number | null): Tone | null {
  if (rate === null) return null;
  return rate < ON_TIME_RED_BELOW ? 'red' : rate < ON_TIME_AMBER_BELOW ? 'amber' : null;
}

export function avgDelayTone(days: number | null): Tone | null {
  if (days === null) return null;
  return days > AVG_DELAY_RED_ABOVE ? 'red' : days > AVG_DELAY_AMBER_ABOVE ? 'amber' : null;
}

// ---------- C6 activity log ----------
/** Filter groups of the C6 chips. Every type has a group. */
export type ActivityCategory =
  | 'late' | 'at_risk' | 'date_request' | 'reminder' | 'upload' | 'new_po' | 'accepted' | 'stage_started' | 'escalated' | 'po_change';

export function activityCategory(type: ActivityType): ActivityCategory {
  switch (type) {
    case 'became_late': return 'late';
    case 'became_at_risk': return 'at_risk';
    case 'reminder_sent': return 'reminder';
    case 'stage_completed': case 'progress_update': return 'upload';
    case 'date_request_created': case 'date_request_approved': case 'date_request_rejected': case 'date_request_withdrawn':
      return 'date_request';
    case 'job_created': return 'new_po';
    case 'job_accepted': return 'accepted';
    case 'stage_started': return 'stage_started';
    case 'escalated': return 'escalated';
    case 'po_edited': case 'po_cancelled': return 'po_change';
  }
}

/**
 * C6 "State": ids of events that are still open (shown as "open → Overview"). Only the newest event of its kind per PO
 * can be open, and only while the situation lasts: became_late while the PO is late, became_at_risk while it is at risk,
 * date_request_created while the PO has a pending request. Everything else is "done".
 */
export function openActivityIds(events: ActivityEvent[], jobs: Job[], today = todayISO()): Set<string> {
  const jobById = new Map(jobs.map((j) => [j.id, j]));
  const stillOpen = (type: ActivityType, job: Job) => {
    if (type === 'became_late') return computeHealth(job, today) === 'late';
    if (type === 'became_at_risk') return computeHealth(job, today) === 'at_risk';
    if (type === 'date_request_created') return !!job.pendingDateRequest;
    return false;
  };
  const newest = new Map<string, ActivityEvent>(); // key: jobId + type
  for (const e of events) {
    if (e.type !== 'became_late' && e.type !== 'became_at_risk' && e.type !== 'date_request_created') continue;
    const key = `${e.jobId}|${e.type}`;
    const seen = newest.get(key);
    if (!seen || e.createdAt > seen.createdAt) newest.set(key, e);
  }
  const open = new Set<string>();
  for (const e of newest.values()) {
    const job = jobById.get(e.jobId);
    if (job && stillOpen(e.type, job)) open.add(e.id);
  }
  return open;
}

// ---------- C1 "Last update" column + "Not reviewed" filter (feedback 23 Dec Phase 7) ----------
/** Activity types done by the vendor (in the app). Reminders, status changes and admin decisions are not vendor updates. */
export const VENDOR_ACTIVITY_TYPES: readonly ActivityType[] = [
  'job_accepted', 'stage_started', 'stage_completed', 'progress_update', 'date_request_created', 'date_request_withdrawn',
];

export interface LastVendorUpdate { at: string; text: string }

/**
 * The vendor's latest update on a PO for the "Last update" column: the newest vendor activity event
 * (time + "Progress photo · Bending" …). Falls back to `lastUpdateAt` ("Progress update") / `acceptedAt`
 * ("Job accepted by the vendor") when no event is logged for them. null = the vendor has done nothing yet.
 */
export function lastVendorUpdate(job: Job, events: ActivityEvent[]): LastVendorUpdate | null {
  let best: LastVendorUpdate | null = null;
  for (const e of events) {
    if (e.jobId !== job.id || !VENDOR_ACTIVITY_TYPES.includes(e.type)) continue;
    if (!best || e.createdAt > best.at) best = { at: e.createdAt, text: e.text };
  }
  if (job.lastUpdateAt && (!best || job.lastUpdateAt > best.at)) best = { at: job.lastUpdateAt, text: 'Progress update' };
  if (job.acceptedAt && (!best || job.acceptedAt > best.at)) best = { at: job.acceptedAt, text: 'Job accepted by the vendor' };
  return best;
}

/**
 * "Not reviewed": the vendor did something on the PO after the purchase team last opened it (C2 → `markJobReviewed`,
 * team-wide – decided 23 Dec). Drives the blue NEW marker and the "Not reviewed" filter chip on C1.
 */
export function hasUnreviewedUpdate(job: Job): boolean {
  return !!job.lastVendorActivityAt && (!job.reviewedAt || job.lastVendorActivityAt > job.reviewedAt);
}

/**
 * When was this PO last escalated? From the activity log ('escalated' events) – no extra field (29 Dec).
 * Shown as "↑ Escalated today 10:12" next to the buttons, so the team sees it was already done.
 */
export function lastEscalationAt(jobId: string, events: ActivityEvent[]): string | undefined {
  let at: string | undefined;
  for (const e of events) if (e.jobId === jobId && e.type === 'escalated' && (!at || e.createdAt > at)) at = e.createdAt;
  return at;
}

export interface LatestUpdateItem { job: Job; update: LastVendorUpdate }

/**
 * C1 "Latest updates" box (29 Dec): POs with a vendor update nobody on the team has reviewed yet, newest first.
 * POs that are already in "Needs your action" (`excludeJobIds`) are left out, so nothing shows twice.
 */
export function latestVendorUpdates(jobs: Job[], events: ActivityEvent[], excludeJobIds: ReadonlySet<string> = new Set()): LatestUpdateItem[] {
  const items: LatestUpdateItem[] = [];
  for (const job of jobs) {
    if (excludeJobIds.has(job.id) || !hasUnreviewedUpdate(job)) continue;
    const update = lastVendorUpdate(job, events) ?? { at: job.lastVendorActivityAt!, text: 'Vendor update' };
    items.push({ job, update });
  }
  return items.sort((a, b) => b.update.at.localeCompare(a.update.at) || a.job.poNumber.localeCompare(b.job.poNumber));
}

/** Filter chips of the C1 purchase order list. Counts and the list use the same function. */
export type OverviewFilter =
  | 'all' | 'unreviewed' | 'late' | 'at_risk' | 'date_request' | 'new' | 'on_track' | 'awaiting_update' | 'done';

export function matchesOverviewFilter(job: Job, filter: OverviewFilter, today = todayISO()): boolean {
  switch (filter) {
    case 'all': return true;
    case 'unreviewed': return hasUnreviewedUpdate(job);
    case 'date_request': return !!job.pendingDateRequest;
    case 'awaiting_update': return isAwaitingUpdate(job, today);
    case 'new': return job.status === 'new'; // "Not accepted", also when it is already late
    default: return computeHealth(job, today) === filter;
  }
}

/** Counts for the C1 chips and subtitle. `all` = every job given; `active` = not completed. */
export function overviewCounts(jobs: Job[], today = todayISO()) {
  const n = (f: OverviewFilter) => jobs.filter((j) => matchesOverviewFilter(j, f, today)).length;
  return {
    all: jobs.length,
    active: jobs.filter((j) => !isJobCompleted(j)).length,
    unreviewed: n('unreviewed'),
    late: n('late'),
    atRisk: n('at_risk'),
    dateRequest: n('date_request'),
    new: n('new'),
    onTrack: n('on_track'),
    awaitingUpdate: n('awaiting_update'),
    done: n('done'),
  };
}

/** C1 search: every word of the text is found in PO, SO, part or vendor (case ignored; part + vendor since the 29 Dec spike). */
export function matchesSearch(job: Job, query: string): boolean {
  const words = query.trim().toUpperCase().split(/\s+/).filter(Boolean);
  const text = [job.poNumber, job.salesOrder.soNumber, job.part, job.vendorName].join('\n').toUpperCase();
  return words.every((w) => text.includes(w));
}

// =====================================================================================
// helpers
// =====================================================================================
function byPosition(a: Stage, b: Stage): number {
  return a.position - b.position;
}

function assertStageOfJob(job: Job, stage: Stage): void {
  if (!job.stages.some((s) => s.id === stage.id)) throw new DataError('NOT_FOUND', 'Stage does not belong to this job');
}

function passes(check: () => void): boolean {
  try {
    check();
    return true;
  } catch {
    return false;
  }
}
