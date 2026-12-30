/**
 * Texts and alerts that every DataService implementation produces the same way.
 *  - `activityText`: the "What happened" line of activity events (C6, C8)
 *  - `buildVendorAlerts`: the vendor's alerts (V12) – computed from jobs, date requests and activity,
 *    so the mock and Supabase (Phase 10) show identical alerts.
 * Pure functions, no I/O.
 */
import {
  ActivityEvent, Alert, DateRequest, Job, MediaKind, ProofFile, Stage, STAGE_COUNT, StageName, SURFACE_FINISH_POSITION,
  Update,
} from './types';
import {
  adminActionFor, canRequestDateChange, computeHealth, currentStage, daysLate, daysUntilDispatch,
  dateRequestReasonLabel, dispatchDelayDays, dispatchedOn, isJobCompleted, RISK_DAYS_BEFORE_DISPATCH, runningStage,
} from './rules';
import {
  addDays, dateOfTimestamp, daysBetween, formatDateTime, formatRange, formatShort, pluralDays, timestampAt, todayISO,
} from '../../utils/dates';

// ---------- small helpers ----------
/** "511172001300 GUARD;SOCKET" → "GUARD;SOCKET" (drops a leading numeric part ID). */
export function partDescription(part: string): string {
  const [first, ...rest] = part.trim().split(/\s+/);
  return rest.length && /^\d+$/.test(first) ? rest.join(' ') : part.trim();
}

/** "1 photo", "2 photos", "1 video" */
export function mediaLabel(count: number, kind: MediaKind = 'photo'): string {
  return `${count} ${kind}${count === 1 ? '' : 's'}`;
}

/** Proof of one stage from its updates: "1 photo", "2 photos · 1 video", "" when none (V3c, V6). */
export function proofSummary(updates: Update[], stageId: string): string {
  let photos = 0;
  let videos = 0;
  for (const u of updates) {
    if (u.stageId !== stageId) continue;
    for (const m of u.media) m.kind === 'video' ? videos++ : photos++;
  }
  return [photos ? mediaLabel(photos, 'photo') : '', videos ? mediaLabel(videos, 'video') : ''].filter(Boolean).join(' · ');
}

/** Dispatch date relative to today: "in 10 days", "tomorrow", "today", "1 day late" (V3 DispatchRow, C1). */
export function dispatchRelativeText(job: Job, today = todayISO()): string {
  const n = daysUntilDispatch(job, today);
  if (n < 0) return `${pluralDays(-n)} late`;
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  return `in ${n} days`;
}

/**
 * Explanation line of the LATE / AT RISK box on the job screen (V3, added 22 Dec Phase 4 review), or null:
 *  late:    "The dispatch date has passed and the job is not dispatched yet. Finish the remaining stages, or …"
 *  at risk: "Surface Finish (stage 11) should have been reached by 06 Dec, 5 days before dispatch. Speed up, or …"
 */
export function attentionExplanation(job: Job, today = todayISO()): string | null {
  const health = computeHealth(job, today);
  if (health !== 'late' && health !== 'at_risk') return null;
  const pending = job.pendingDateRequest ? 'Your request for a new dispatch date is waiting for the purchase team.' : null;
  const canAsk = canRequestDateChange(job);

  if (job.status === 'new') {
    return health === 'late'
      ? 'The dispatch date has passed and the job is not accepted yet. Accept it first.'
      : 'The dispatch date is close and the job is not accepted yet. Accept it first.';
  }

  if (health === 'late') {
    const action = pending ?? (canAsk ? 'Finish the remaining stages, or ask for a new dispatch date.' : 'Finish the remaining stages.');
    return `The dispatch date has passed and the job is not dispatched yet. ${action}`;
  }
  const deadline = addDays(job.dispatchDate, -RISK_DAYS_BEFORE_DISPATCH);
  const when = today > deadline ? `should have been reached by ${formatShort(deadline)}` : `should be reached today (${formatShort(deadline)})`;
  const action = pending ?? (canAsk ? 'Speed up, or ask for a new dispatch date.' : 'Speed up to keep the dispatch date.');
  return `Surface Finish (stage ${SURFACE_FINISH_POSITION}) ${when}, ${RISK_DAYS_BEFORE_DISPATCH} days before dispatch. ${action}`;
}

/** V5 / V11 confirmation: "1 photo taken · 08 Dec, 11:42 · location stamped", "1 video (7 s) taken · … · no location". */
export function proofCapturedText(proof: ProofFile): string {
  const what = proof.kind === 'video' ? `1 video${proof.durationSec ? ` (${Math.round(proof.durationSec)} s)` : ''}` : '1 photo';
  return `${what} taken · ${formatDateTime(proof.takenAt)} · ${proof.location ? 'location stamped' : 'no location'}`;
}

/** V7 green note: "Previous stage Bending completed 08 Dec – Fitting can now be started." / stage 1: "Job accepted on …". */
export function readyToStartText(job: Job, stage: Stage): string {
  const name = shortStageName(stage.name);
  if (stage.position === 1) {
    return job.acceptedAt ? `Job accepted on ${formatShort(dateOfTimestamp(job.acceptedAt))} – ${name} can now be started.` : `${name} can now be started.`;
  }
  const prev = job.stages.find((s) => s.position === stage.position - 1);
  return `Previous stage ${prev ? shortStageName(prev.name) : ''} completed ${formatShort(prev?.endDate)} – ${name} can now be started.`;
}

/**
 * V8 line under the form: "Earlier requests: none" or the last decided/withdrawn request:
 * 'Earlier request: asked for 10 Dec on 06 Dec – rejected ("Please call us").'
 */
/**
 * V2 row line for a recent answer (29 Dec): "Date request for 01 Jan rejected – 28 Dec stays" /
 * "Date request approved – new dispatch date 01 Jan".
 */
export function dateAnswerText(request: DateRequest): string {
  return request.status === 'approved'
    ? `Date request approved – new dispatch date ${formatShort(request.requestedDate)}`
    : `Date request for ${formatShort(request.requestedDate)} rejected – ${formatShort(request.currentDate)} stays`;
}

/** V8 / V8b history line: "Asked for 01 Jan on 26 Dec · Machine breakdown". */
export function dateRequestHistoryText(request: DateRequest): string {
  return `Asked for ${formatShort(request.requestedDate)} on ${formatShort(dateOfTimestamp(request.createdAt))} · ${dateRequestReasonLabel(request.reason)}`;
}

/** "RM (raw material)" → "RM"; other names stay (V3f "first stage: RM (1 of 13)", "Start RM now"). */
export function shortStageName(name: StageName | string): string {
  return name.replace(/\s*\(.*\)$/, '');
}

/** V4 info text: why `stage` cannot be started yet. */
export function lockedStageReason(job: Job, stage: Stage): string {
  if (job.status === 'new') return `Accept the job first. Stages are done in order, starting with ${job.stages[0]?.name ?? 'RM'} (1 of ${STAGE_COUNT}).`;
  const cur = currentStage(job.stages);
  if (!cur) return 'All stages are completed.';
  const curText = `${cur.name} (${cur.position} of ${STAGE_COUNT})`;
  if (cur.position === stage.position - 1) return `Stages are done in order. ${stage.name} can be started once the current stage, ${curText}, is completed.`;
  return `Stages are done in order. ${stage.name} can be started once all stages before it are completed – current stage: ${curText}.`;
}

/** Stage part of a list row: "Turning (8/13)", "RM (raw material) not started", "Dispatched" (V2, C1). */
export function stageProgressText(job: Job): string {
  if (isJobCompleted(job)) return 'Dispatched';
  const running = runningStage(job.stages);
  if (running) return `${running.name} (${running.position}/${STAGE_COUNT})`;
  const next = currentStage(job.stages);
  return next ? `${next.name} not started` : 'Dispatched';
}

// ---------- admin portal texts (C1, C1b, C2, C8) ----------
/** Stage caption under the mini stages: "Bending · 5/13", "Fitting · not started · 6/13", "Not accepted yet", "Dispatched". */
export function adminStageText(job: Job): string {
  if (isJobCompleted(job)) return 'Dispatched';
  if (job.status === 'new') return 'Not accepted yet';
  const running = runningStage(job.stages);
  if (running) return `${shortStageName(running.name)} · ${running.position}/${STAGE_COUNT}`;
  const next = currentStage(job.stages);
  return next ? `${shortStageName(next.name)} · not started · ${next.position}/${STAGE_COUNT}` : 'Dispatched';
}

/** Delay of a dispatched PO: "on time" / "2 days late" ("" when not dispatched). */
export function dispatchDelayText(job: Job): string {
  const delay = dispatchDelayDays(job);
  if (delay === undefined) return '';
  return delay === 0 ? 'on time' : `${pluralDays(delay)} late`;
}

/** C1b expanded PO row: "Dispatched 06 Dec (2 days late)", "Dispatched 29 Nov"; open POs: `adminStageText`. */
export function poProgressLine(job: Job): string {
  const on = dispatchedOn(job);
  if (!isJobCompleted(job) || !on) return adminStageText(job);
  const delay = dispatchDelayDays(job) ?? 0;
  return `Dispatched ${formatShort(on)}${delay > 0 ? ` (${pluralDays(delay)} late)` : ''}`;
}

/**
 * C8 "Holding up this SO": "PO2627/03512 – Dispatch in 3 days, Surface Finish not reached yet".
 * The reason is the admin action text when there is one, else stage + dispatch. null when nothing is open.
 */
export function holdingUpText(job: Job | undefined, today = todayISO()): string | null {
  if (!job) return null;
  const action = adminActionFor(job, today);
  const reason = action && action.kind !== 'date_request'
    ? action.text
    : `${adminStageText(job)}, dispatch ${dispatchRelativeText(job, today)}`;
  return `${job.poNumber} – ${reason}`;
}

/** C2 request reason: 'supplier / material delay – "Coating supplier delivers 3 days late"'. */
export function requestReasonText(r: DateRequest): string {
  return `${dateRequestReasonLabel(r.reason).toLowerCase()}${r.comment?.trim() ? ` – "${r.comment.trim()}"` : ''}`;
}

/** C2 proof caption: "Laser Cutting · 06 Dec, 15:20 · live camera · geo-tagged". Proof is camera-only, so always "live camera". */
export function proofCaption(stageName: string, media: { takenAt: string; location?: unknown }): string {
  return `${stageName} · ${formatDateTime(media.takenAt)} · live camera · ${media.location ? 'geo-tagged' : 'no location'}`;
}

/**
 * C2 date request card "History": how the dispatch date came about.
 * "18 Dec set from PO (28 Nov) · no earlier changes" or
 * "10 Dec set from PO (28 Nov) · 14 Dec approved (05 Dec) · 20 Dec rejected (07 Dec)".
 */
export function dispatchHistoryText(job: Job, requests: DateRequest[]): string {
  const earlier = requests
    .filter((r) => r.status !== 'pending')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((r) => `${formatShort(r.requestedDate)} ${r.status} (${formatShort(dateOfTimestamp(r.decidedAt ?? r.createdAt))})`);
  const start = `${formatShort(job.originalDispatchDate)} set from PO (${formatShort(job.poDate)})`;
  return [start, ...(earlier.length ? earlier : ['no earlier changes'])].join(' · ');
}

// ---------- C5 vendors & performance ----------
/** "90%" (rounded), "–" when there are no dispatched jobs yet. */
export function percentText(rate: number | null): string {
  return rate === null ? '–' : `${Math.round(rate * 100)}%`;
}

/** Average delay: "0.2 d" (table) / "0.2 days" (cards), "–" when there are no dispatched jobs yet. */
export function avgDelayText(days: number | null, long = false): string {
  if (days === null) return '–';
  const n = Number.isInteger(days) ? String(days) : days.toFixed(1);
  return long ? `${n} day${n === '1' ? '' : 's'}` : `${n} d`;
}

/** "2 (1 rejected, 1 pending)", "0". */
export function dateRequestSummaryText(r: { total: number; pending: number; approved: number; rejected: number }): string {
  const parts = [
    r.approved ? `${r.approved} approved` : '', r.rejected ? `${r.rejected} rejected` : '', r.pending ? `${r.pending} pending` : '',
  ].filter(Boolean);
  return parts.length ? `${r.total} (${parts.join(', ')})` : String(r.total);
}

/** "Contact person · +91 00000 00001" (C5 table, C7 vendor contact), "—" when nothing is saved. */
export function vendorContactText(v: { contactPerson?: string; phone?: string }): string {
  return [v.contactPerson, v.phone].filter(Boolean).join(' · ') || '—';
}

/** The dispatch date that was valid at `timestamp` (approved requests decided later are rolled back). */
export function dispatchDateAt(job: Job, dateRequests: DateRequest[], timestamp: string): string {
  const laterApproval = dateRequests
    .filter((r) => r.jobId === job.id && r.status === 'approved' && r.decidedAt && r.decidedAt > timestamp)
    .sort((a, b) => a.decidedAt!.localeCompare(b.decidedAt!))[0];
  return laterApproval ? laterApproval.currentDate : job.dispatchDate;
}

// ---------- activity texts (C6 "What happened") ----------
export const activityText = {
  jobCreated: (job: Pick<Job, 'part' | 'dispatchDate'>) => `New PO · ${job.part} · dispatch ${formatShort(job.dispatchDate)}`,
  jobAccepted: () => 'Job accepted by the vendor',
  stageStarted: (stage: StageName, sop: string) => `${stage} started · SOP ${formatShort(sop)}`,
  stageCompleted: (stage: StageName, count: number, kind: MediaKind) => `${stage} completed · ${mediaLabel(count, kind)}`,
  progressUpdate: (stage: StageName, kind: MediaKind) => `Progress ${kind} · ${stage}`,
  dateRequestCreated: (r: DateRequest) =>
    `Requests ${formatRange(r.currentDate, r.requestedDate)} · ${dateRequestReasonLabel(r.reason).toLowerCase()}`,
  dateRequestApproved: (r: DateRequest) =>
    `Requested ${formatRange(r.currentDate, r.requestedDate)} · approved, new dispatch date ${formatShort(r.requestedDate)}`,
  dateRequestRejected: (r: DateRequest) =>
    `Requested ${formatRange(r.currentDate, r.requestedDate)} · rejected, ${formatShort(r.currentDate)} stays`,
  dateRequestWithdrawn: (r: DateRequest) => `Request ${formatRange(r.currentDate, r.requestedDate)} withdrawn by the vendor`,
  reminderSent: (daysBefore: number, dispatchDate: string) => `${daysBefore} days before dispatch (${formatShort(dispatchDate)})`,
  becameLate: (job: Job) => {
    const stage = currentStage(job.stages);
    return `Dispatch date ${formatShort(job.dispatchDate)} passed${stage?.status === 'in_progress' ? `, ${stage.name} still running` : ''}`;
  },
  becameAtRisk: (job: Job, today: string) => `${pluralDays(daysUntilDispatch(job, today))} to dispatch, Surface Finish not reached`,
  escalated: (note?: string) => `Escalated to the Purchase/Materials Manager${note?.trim() ? ` · ${note.trim()}` : ''}`,
};

// ---------- vendor alerts (V12) ----------
/**
 * All alerts for the given (vendor's) jobs, newest first:
 *  - LATE / AT RISK: from the current status (time = the became_late / became_at_risk event, else the day it happened 08:00)
 *  - NEW JOB: while the PO is not accepted (time = job_created event, else PO date 08:00)
 *  - DATE REQUEST approved / rejected: from decided requests
 *  - REMINDER: latest reminder_sent per PO, only while the PO is on track (a late / at-risk alert replaces it)
 *    and only if the dispatch date has not changed since (otherwise the reminder is outdated)
 */
export function buildVendorAlerts(
  jobs: Job[],
  activity: ActivityEvent[],
  dateRequests: DateRequest[],
  today = todayISO(),
): Alert[] {
  const alerts: Alert[] = [];
  const latestEvent = (jobId: string, type: ActivityEvent['type'], notBefore?: string) =>
    activity
      .filter((e) => e.jobId === jobId && e.type === type && (!notBefore || dateOfTimestamp(e.createdAt) >= notBefore))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

  for (const job of jobs) {
    const base = { jobId: job.id, poNumber: job.poNumber, soNumber: job.salesOrder.soNumber };
    const so = job.salesOrder.soNumber;
    const health = computeHealth(job, today);

    if (health === 'late') {
      const lateSince = addDays(job.dispatchDate, 1);
      const n = daysLate(job, today);
      alerts.push({
        ...base, id: `late-${job.id}`, type: 'late', needsAction: true,
        title: `${job.poNumber} · ${pluralDays(n)} late`,
        body: `${so} · Dispatch date ${formatShort(job.dispatchDate)} has passed. ${job.status === 'new' ? 'Accept the job first.' : 'Update your stages or ask for a new dispatch date.'}`,
        createdAt: latestEvent(job.id, 'became_late', lateSince)?.createdAt ?? timestampAt(lateSince),
      });
    } else if (health === 'at_risk') {
      const since = addDays(job.dispatchDate, -RISK_DAYS_BEFORE_DISPATCH);
      const n = daysUntilDispatch(job, today);
      alerts.push({
        ...base, id: `atrisk-${job.id}`, type: 'at_risk', needsAction: true,
        title: `${job.poNumber} · Surface Finish not reached`,
        body: `${so} · Dispatch ${formatShort(job.dispatchDate)} (${n === 0 ? 'today' : `in ${pluralDays(n)}`}) and Surface Finish is not reached yet.${job.status === 'new' ? ' Accept the job first.' : ''}`,
        createdAt: latestEvent(job.id, 'became_at_risk', since)?.createdAt ?? timestampAt(since),
      });
    } else if (health === 'new') {
      alerts.push({
        ...base, id: `newjob-${job.id}`, type: 'new_job', needsAction: true,
        title: `${job.poNumber} · please accept`,
        body: `${so} · ${job.quantity} × ${partDescription(job.part)} · dispatch ${formatShort(job.dispatchDate)}. Accept it today.`,
        createdAt: latestEvent(job.id, 'job_created')?.createdAt ?? timestampAt(job.poDate),
      });
    }

    for (const r of dateRequests) {
      if (r.jobId !== job.id || (r.status !== 'approved' && r.status !== 'rejected') || !r.decidedAt) continue;
      const approved = r.status === 'approved';
      alerts.push({
        ...base, id: `answer-${r.id}`, type: 'date_request_answered', needsAction: false, dateRequestStatus: r.status,
        title: `${job.poNumber} · ${approved ? 'approved' : 'rejected'}`,
        body: approved
          ? `${so} · New dispatch date ${formatShort(r.requestedDate)} (was ${formatShort(r.currentDate)}).`
          : `${so} · ${formatShort(r.currentDate)} stays.${r.decisionComment ? ` Comment: "${r.decisionComment}"` : ''}`,
        createdAt: r.decidedAt,
      });
    }

    const reminder = latestEvent(job.id, 'reminder_sent');
    const dispatchThen = reminder ? dispatchDateAt(job, dateRequests, reminder.createdAt) : undefined;
    // hidden when outdated: the dispatch date changed since the reminder was sent
    if (reminder && dispatchThen === job.dispatchDate && health === 'on_track' && !isJobCompleted(job)) {
      const daysBefore = daysBetween(dateOfTimestamp(reminder.createdAt), dispatchThen);
      alerts.push({
        ...base, id: `reminder-${reminder.id}`, type: 'reminder', needsAction: false,
        title: `${job.poNumber} · dispatch in ${pluralDays(daysBefore)}`,
        body: `${so} · Dispatch ${formatShort(dispatchThen)}. Surface Finish should be reached by ${formatShort(addDays(dispatchThen, -RISK_DAYS_BEFORE_DISPATCH))}.`,
        createdAt: reminder.createdAt,
      });
    }
  }
  return alerts.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
