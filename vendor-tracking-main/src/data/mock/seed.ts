/**
 * Demo data story (docs/design.md §5) for the mock – the SAME story is seeded into Supabase (Phase 10).
 * All dates are relative to "today" (D), so the demo always looks like the Figma screens (D = 08 Dec 2026).
 * Password for all users: demo1234.
 */
import {
  ActivityType, DateRequest, DateRequestReason, ImportRecord, JobStatus, Media, MediaKind, STAGE_NAMES, StageName, StageStatus,
  User, Vendor,
} from '../interface/types';
import { activityText } from '../interface/texts';
import { addDays, daysBetween, formatShort, timestampAt } from '../../utils/dates';

export const MOCK_PASSWORD = 'demo1234';

// ---------- stored shapes (normalized; the service derives the interface types from them) ----------
export interface MockUser extends User {
  password: string;
  /** vendor logins created in C5: the generated username (demo vendors log in with their email instead) */
  username?: string;
  /** vendor logins: when created / when the password was last generated (C5 "Login account" card) */
  createdAt?: string;
  passwordSetAt?: string;
}
export interface MockSalesOrder { id: string; soNumber: string; vendorId: string }
export interface MockStage {
  id: string;
  name: StageName;
  position: number;
  status: StageStatus;
  startDate?: string;
  endDate?: string;
}
export interface MockJob {
  id: string;
  poNumber: string;
  salesOrderId: string;
  part: string;
  quantity: number;
  poDate: string;
  dispatchDate: string;
  originalDispatchDate: string;
  status: JobStatus;
  acceptedAt?: string;
  createdAt: string;
  /** last time the purchase team opened the PO in the portal (team-wide) */
  reviewedAt?: string;
  specifications?: { fileUrl?: string; fileName?: string; text?: string };
  stages: MockStage[];
}
export interface MockUpdate {
  id: string;
  jobId: string;
  stageId: string;
  createdAt: string;
  comment?: string;
  isCompletion: boolean;
  media: Media[];
}
export interface MockActivity {
  id: string;
  type: ActivityType;
  jobId: string;
  text: string;
  createdAt: string;
  mediaCount?: number;
  stageName?: StageName;
}
export interface MockState {
  users: MockUser[];
  vendors: Vendor[];
  salesOrders: MockSalesOrder[];
  jobs: MockJob[];
  updates: MockUpdate[];
  dateRequests: DateRequest[];
  activity: MockActivity[];
  imports: ImportRecord[]; // C4 "Recent imports" – none in the demo data
}

// ---------- builder helpers ----------
/** Consecutive [start, end] pairs for n stages between `from` and `to` (a stage may start the day the previous ended). */
export function spread(from: string, to: string, n: number): [string, string][] {
  const span = daysBetween(from, to);
  const at = (i: number) => addDays(from, Math.round((i * span) / n));
  return Array.from({ length: n }, (_, i) => [at(i), at(i + 1)]);
}

export interface StagePlan {
  completed: [string, string][]; // [SOP, EOP] of stages 1..n
  runningSince?: string; // SOP of stage n+1
}

export function buildStages(jobId: string, plan: StagePlan): MockStage[] {
  return STAGE_NAMES.map((name, i) => {
    const position = i + 1;
    const stage: MockStage = { id: `${jobId}-s${String(position).padStart(2, '0')}`, name, position, status: 'not_started' };
    const done = plan.completed[i];
    if (done) return { ...stage, status: 'completed', startDate: done[0], endDate: done[1] };
    if (plan.runningSince && position === plan.completed.length + 1) return { ...stage, status: 'in_progress', startDate: plan.runningSince };
    return stage;
  });
}

/** Fake address of a demo photo / video. It contains the stage position, so the UI can draw a picture that fits (DemoPhoto). */
export function demoMediaUrl(position: number, id: number | string, kind: MediaKind): string {
  return `mock://proof/${position}/${id}.${kind === 'photo' ? 'jpg' : 'mp4'}`;
}

/**
 * Creates the demo state for day D (default: today). Building it again resets the demo.
 */
export function createDemoState(D: string): MockState {
  const d = (n: number) => addDays(D, n);
  const t = (n: number, time = '08:00') => timestampAt(d(n), time);
  let mediaId = 0;
  const media = (kind: MediaKind, takenAt: string, position: number): Media => ({
    id: `m-${++mediaId}`, url: demoMediaUrl(position, mediaId, kind), kind, takenAt,
  });

  // ---------- users & vendors ----------
  const vendors: Vendor[] = [
    {
      id: 'v-vestal', name: 'Vestal', contactPerson: 'Contact person', phone: '+91 00000 00001',
      email: 'vestal@example.com', address: 'Address (placeholder)',
    },
    {
      id: 'v-precision', name: 'Precision Tools', contactPerson: 'Contact person', phone: '+91 00000 00002',
      email: 'precision@example.com', address: 'Address (placeholder)',
    },
  ];
  // the demo vendors already have their login (username = their email); new vendors start without one
  const loginSince = t(-90);
  const users: MockUser[] = [
    { id: 'u-vendor', name: 'Vestal (shop floor)', email: 'vendor@demo.local', role: 'vendor', vendorId: 'v-vestal', password: MOCK_PASSWORD,
      createdAt: loginSince, passwordSetAt: loginSince },
    { id: 'u-vendor2', name: 'Precision Tools (shop floor)', email: 'vendor2@demo.local', role: 'vendor', vendorId: 'v-precision', password: MOCK_PASSWORD,
      createdAt: loginSince, passwordSetAt: loginSince },
    { id: 'u-admin', name: 'Purchase team', email: 'admin@demo.local', role: 'admin', password: MOCK_PASSWORD },
  ];

  const salesOrders: MockSalesOrder[] = [
    { id: 'so-01543', soNumber: 'SO2526/01543', vendorId: 'v-vestal' },
    { id: 'so-01555', soNumber: 'SO2526/01555', vendorId: 'v-vestal' },
    { id: 'so-01571', soNumber: 'SO2526/01571', vendorId: 'v-vestal' },
    { id: 'so-01520', soNumber: 'SO2526/01520', vendorId: 'v-precision' },
    { id: 'so-01502', soNumber: 'SO2526/01502', vendorId: 'v-precision' },
  ];

  // ---------- purchase orders ----------
  type JobSpec = Omit<MockJob, 'stages' | 'createdAt' | 'originalDispatchDate' | 'acceptedAt'> & {
    originalDispatchDate?: string;
    plan: StagePlan;
  };
  const specs: JobSpec[] = [
    {
      id: 'po-03437', poNumber: 'PO2627/03437', salesOrderId: 'so-01543', part: '511172001300 GUARD;SOCKET', quantity: 2,
      poDate: d(-10), dispatchDate: d(10), status: 'in_progress',
      specifications: { fileName: 'Drawing rev B (PDF)', text: 'See drawing rev B.' },
      plan: { completed: [[d(-10), d(-9)], [d(-8), d(-7)], [d(-6), d(-4)], [d(-3), d(-2)]], runningSince: d(-1) },
    },
    {
      id: 'po-03512', poNumber: 'PO2627/03512', salesOrderId: 'so-01543', part: '740020 COIL HOLDER', quantity: 10,
      poDate: d(-12), dispatchDate: d(3), status: 'in_progress',
      plan: { completed: spread(d(-12), d(-6), 2), runningSince: d(-5) },
    },
    {
      id: 'po-03409', poNumber: 'PO2627/03409', salesOrderId: 'so-01543', part: '511172001290 HOUSING', quantity: 4,
      poDate: d(-25), dispatchDate: d(-8), status: 'completed',
      plan: { completed: spread(d(-25), d(-8), 13) },
    },
    {
      id: 'po-03498', poNumber: 'PO2627/03498', salesOrderId: 'so-01555', part: '512330 SHAFT', quantity: 4,
      poDate: d(-14), dispatchDate: d(-1), status: 'in_progress',
      plan: { completed: spread(d(-14), d(-5), 7), runningSince: d(-5) },
    },
    {
      id: 'po-03420', poNumber: 'PO2627/03420', salesOrderId: 'so-01555', part: '512331 SHAFT SLEEVE', quantity: 6,
      poDate: d(-20), dispatchDate: d(-4), status: 'completed',
      plan: { completed: spread(d(-20), d(-2), 13) }, // dispatched 2 days late
    },
    {
      id: 'po-03415', poNumber: 'PO2627/03415', salesOrderId: 'so-01555', part: '512332 SHAFT COLLAR', quantity: 8,
      poDate: d(-22), dispatchDate: d(-8), status: 'completed',
      plan: { completed: spread(d(-22), d(-9), 13) }, // dispatched 1 day early
    },
    {
      id: 'po-03530', poNumber: 'PO2627/03530', salesOrderId: 'so-01571', part: '880115 BRACKET', quantity: 1,
      poDate: d(-1), dispatchDate: d(14), status: 'new',
      plan: { completed: [] },
    },
    {
      id: 'po-03401', poNumber: 'PO2627/03401', salesOrderId: 'so-01520', part: '330210 SPINDLE', quantity: 6,
      poDate: d(-14), dispatchDate: d(0), originalDispatchDate: d(-2), status: 'in_progress',
      plan: { completed: spread(d(-14), d(-1), 11), runningSince: d(-1) },
    },
    {
      id: 'po-03388', poNumber: 'PO2627/03388', salesOrderId: 'so-01502', part: '220019 COVER PLATE', quantity: 3,
      poDate: d(-18), dispatchDate: d(-4), status: 'completed',
      plan: { completed: spread(d(-18), d(-4), 13) },
    },
    {
      id: 'po-03389', poNumber: 'PO2627/03389', salesOrderId: 'so-01502', part: '220020 COVER GASKET', quantity: 3,
      poDate: d(-18), dispatchDate: d(-4), status: 'completed',
      plan: { completed: spread(d(-18), d(-4), 13) },
    },
  ];

  const jobs: MockJob[] = specs.map(({ plan, originalDispatchDate, ...s }) => ({
    ...s,
    originalDispatchDate: originalDispatchDate ?? s.dispatchDate,
    createdAt: timestampAt(s.poDate, '09:00'),
    acceptedAt: s.status === 'new' ? undefined : timestampAt(s.poDate, '10:00'),
    // the purchase team last looked at every PO on D−1 12:00 → later vendor updates are "not reviewed"
    // (demo: 03437 progress photo D−1 16:10, 03401 date request D 07:55)
    reviewedAt: t(-1, '12:00'),
    stages: buildStages(s.id, plan),
  }));
  const job = (id: string) => jobs.find((j) => j.id === id)!;
  const stageOf = (jobId: string, position: number) => job(jobId).stages[position - 1];

  // ---------- updates (proof) ----------
  const updates: MockUpdate[] = [];
  let updateId = 0;
  const addUpdate = (jobId: string, position: number, createdAt: string, isCompletion: boolean, kinds: MediaKind[], comment?: string) =>
    updates.push({
      id: `up-${++updateId}`, jobId, stageId: stageOf(jobId, position).id, createdAt, comment, isCompletion,
      media: kinds.map((k) => media(k, createdAt, position)),
    });

  // One completion update (1 photo) per completed stage, at 15:00 on its EOP …
  for (const j of jobs) {
    for (const s of j.stages) if (s.status === 'completed') addUpdate(j.id, s.position, timestampAt(s.endDate!, '15:00'), true, ['photo']);
  }
  // … with the exact proof of the story for PO 03437:
  updates.find((u) => u.stageId === stageOf('po-03437', 2).id)!.media = [media('video', t(-7, '15:00'), 2)]; // Pre Machining: 1 video
  const lc = updates.find((u) => u.stageId === stageOf('po-03437', 4).id)!; // Laser Cutting: 2 photos at D−2 15:20
  lc.createdAt = t(-2, '15:20');
  lc.media = [media('photo', lc.createdAt, 4), media('photo', lc.createdAt, 4)];
  addUpdate('po-03437', 5, t(-1, '16:10'), false, ['photo'], 'First piece bent, second in progress');
  addUpdate('po-03498', 8, t(-4, '15:20'), false, ['photo'], 'Turning started, 1 of 4 pieces done');

  // ---------- date requests ----------
  const request = (
    id: string, jobId: string, currentDate: string, requestedDate: string, reason: DateRequestReason,
    status: DateRequest['status'], createdAt: string, decidedAt?: string, decisionComment?: string,
  ): DateRequest => ({ id, jobId, currentDate, requestedDate, reason, status, createdAt, decidedAt, decisionComment });
  const dateRequests: DateRequest[] = [
    request('dr-03498-1', 'po-03498', d(-1), d(2), 'machine_breakdown', 'rejected', t(-2, '10:00'), t(-2, '14:30'), 'Please call us.'),
    request('dr-03401-1', 'po-03401', d(-2), d(0), 'capacity_workload', 'approved', t(-3, '09:30'), t(-2, '11:20')),
    // open sample request, so the admin portal shows a DATE REQUEST right after login (22 Dec Phase 6 review).
    // PO 03437 stays without a request – the vendor creates one there live in the demo.
    {
      ...request('dr-03401-2', 'po-03401', d(0), d(3), 'machine_breakdown', 'pending', t(0, '07:55')),
      comment: 'Measuring machine under repair – inspection takes 3 days longer',
    },
  ];
  const req = (id: string) => dateRequests.find((r) => r.id === id)!;

  // ---------- activity (newest first in the docs; stored in any order) ----------
  let activityId = 0;
  const act = (type: ActivityType, jobId: string, createdAt: string, text: string, mediaCount?: number, stageName?: StageName): MockActivity =>
    ({ id: `a-${++activityId}`, type, jobId, createdAt, text, mediaCount, stageName });
  const activity: MockActivity[] = [
    act('reminder_sent', 'po-03498', t(-6), activityText.reminderSent(5, d(-1))),
    // docs list D−5; 5 days before the dispatch date valid then (D−2) is D−7 – used so the text is correct
    act('reminder_sent', 'po-03401', t(-7), activityText.reminderSent(5, d(-2))),
    act('reminder_sent', 'po-03512', t(-2), activityText.reminderSent(5, d(3))),
    act('became_at_risk', 'po-03512', t(-2), '5 days to dispatch, Surface Finish not reached'),
    act('date_request_created', 'po-03498', t(-2, '10:00'), activityText.dateRequestCreated(req('dr-03498-1'))),
    act('date_request_approved', 'po-03401', t(-2, '11:20'), activityText.dateRequestApproved(req('dr-03401-1'))),
    act('date_request_rejected', 'po-03498', t(-2, '14:30'), activityText.dateRequestRejected(req('dr-03498-1'))),
    act('stage_completed', 'po-03437', t(-2, '15:20'), activityText.stageCompleted('Laser Cutting', 2, 'photo'), 2, 'Laser Cutting'),
    act('job_created', 'po-03530', t(-1, '11:00'), activityText.jobCreated(job('po-03530'))),
    act('progress_update', 'po-03437', t(-1, '16:10'), activityText.progressUpdate('Bending', 'photo'), 1, 'Bending'),
    act('date_request_created', 'po-03401', t(0, '07:55'), activityText.dateRequestCreated(req('dr-03401-2'))),
    act('reminder_sent', 'po-03437', t(0), activityText.reminderSent(10, d(10))),
    act('became_late', 'po-03498', t(0), `Dispatch date ${formatShort(d(-1))} passed, Turning still running`),
  ];

  return { users, vendors, salesOrders, jobs, updates, dateRequests, activity, imports: [] };
}
