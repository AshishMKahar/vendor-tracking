/**
 * Demo scenarios (docs/spike-plan.md): complete data sets for the mock, chosen with one click on the login page.
 * "Normal day" is the known story of seed.ts. The others are described by short PO lines: when it was ordered, when it is
 * due and when it is REALLY finished – stages, proof, reminders and activity follow from that, so everything fits together.
 * All dates are relative to today (D). All vendors are invented. Pure and repeatable: the same day gives the same data.
 */
import { ActivityType, DateRequest, DateRequestReason, MediaKind, StageName, Vendor } from '../interface/types';
import { vendorUsername } from '../interface/rules';
import { activityText } from '../interface/texts';
import { addDays, timestampAt } from '../../utils/dates';
import { dailyEvents } from './dailyJob';
import { buildStages, createDemoState, demoMediaUrl, MOCK_PASSWORD, MockJob, MockState, MockUpdate, StagePlan } from './seed';

export type ScenarioId = 'normal' | 'crisis' | 'full' | 'import' | 'calm';

export interface DemoScenario {
  id: ScenarioId;
  title: string;
  story: string; // one line on the login card
  /** what to show, in this order (login card + demo bar) */
  steps: string[];
  build: (day: string) => MockState;
}

/** These two users exist in every scenario, so the one-click login always works. */
export const DEMO_LOGINS = {
  admin: { login: 'admin@demo.local', password: MOCK_PASSWORD },
  vendor: { login: 'vendor@demo.local', password: MOCK_PASSWORD },
} as const;

// =====================================================================================
// Builder: short PO lines → complete state
// =====================================================================================
/** Usual share of the lead time per stage (RM … Dispatch). Heat treatment and milling are the long ones. */
const STAGE_WEIGHTS = [2, 1.5, 3, 1, 1.5, 2, 3, 2, 1.5, 2, 2, 1, 0.5];

interface RequestLine {
  day: number; // asked on D + day
  to: number; // requested dispatch date D + to
  from?: number; // dispatch date then (default: the current one)
  reason: DateRequestReason;
  status: DateRequest['status'];
  comment?: string;
  decision?: string;
}
interface PoLine {
  po: string;
  so: string;
  vendor: string; // vendor id
  part: string;
  qty: number;
  ordered: number; // D + ordered
  due: number; // dispatch date D + due
  plannedDue?: number; // original dispatch date when it was changed
  finish: number; // when Dispatch is / will be really completed; ≥ 0 = still in production
  accepted?: boolean; // default true
  slowStage?: number; // position of a stage that takes three times as long
  progress?: string; // comment of a progress photo on the running stage (yesterday afternoon)
  requests?: RequestLine[];
}
interface VendorLine { id: string; name: string; contact: string; email?: string }

/** Real stage dates between order and finish; everything up to yesterday has happened. */
export function stagePlan(orderDate: string, finishDate: string, today: string, spanDays: number, slowStage?: number): StagePlan {
  const weights = STAGE_WEIGHTS.map((w, i) => (i + 1 === slowStage ? w * 3 : w));
  const total = weights.reduce((a, b) => a + b, 0);
  let sum = 0;
  const ends = weights.map((w) => addDays(orderDate, Math.round(((sum += w) / total) * spanDays)));
  ends[ends.length - 1] = finishDate;
  const pairs = ends.map((end, i): [string, string] => [i === 0 ? orderDate : ends[i - 1], end]);
  const completed = pairs.filter(([, end]) => end < today);
  return { completed, runningSince: completed.length < pairs.length ? pairs[completed.length][0] : undefined };
}

function buildState(D: string, vendorLines: VendorLine[], lines: PoLine[]): MockState {
  const base = createDemoState(D);
  const d = (n: number) => addDays(D, n);
  const vendors: Vendor[] = vendorLines.map((v, i) => ({
    id: v.id, name: v.name, contactPerson: v.contact, phone: `+91 00000 0000${i + 1}`,
    email: `${v.name.toLowerCase().replace(/[^a-z]+/g, '.')}@example.com`, address: 'Address (placeholder)',
  }));
  const vendorIds = new Set(vendors.map((v) => v.id));
  const users = base.users.filter((u) => u.role === 'admin' || vendorIds.has(u.vendorId!));
  for (const v of vendors) {
    if (users.some((u) => u.vendorId === v.id)) continue;
    const username = vendorUsername(v.name, users.map((u) => u.username ?? u.email));
    users.push({
      id: `u-${v.id}`, name: v.name, email: username, username, role: 'vendor', vendorId: v.id, password: MOCK_PASSWORD,
      createdAt: timestampAt(d(-80)), passwordSetAt: timestampAt(d(-80)),
    });
  }

  const state: MockState = { users, vendors, salesOrders: [], jobs: [], updates: [], dateRequests: [], activity: [], imports: [] };
  let n = 0;
  const id = (prefix: string) => `${prefix}-${++n}`;
  const log = (job: MockJob, type: ActivityType, createdAt: string, text: string, stageName?: StageName, mediaCount?: number) =>
    state.activity.push({ id: id('a'), type, jobId: job.id, createdAt, text, stageName, mediaCount });

  for (const line of lines) {
    let so = state.salesOrders.find((s) => s.soNumber === line.so);
    if (!so) {
      so = { id: `so-${line.so.replace(/\D/g, '')}`, soNumber: line.so, vendorId: line.vendor };
      state.salesOrders.push(so);
    }
    const accepted = line.accepted !== false;
    const jobId = `po-${line.po.replace(/\D/g, '')}`;
    const plan = accepted
      ? stagePlan(d(line.ordered), d(line.finish), D, line.finish - line.ordered, line.slowStage) : { completed: [] };
    const job: MockJob = {
      id: jobId, poNumber: line.po, salesOrderId: so.id, part: line.part, quantity: line.qty,
      poDate: d(line.ordered), dispatchDate: d(line.due), originalDispatchDate: d(line.plannedDue ?? line.due),
      status: !accepted ? 'new' : line.finish < 0 ? 'completed' : 'in_progress',
      createdAt: timestampAt(d(line.ordered), '09:00'),
      acceptedAt: accepted ? timestampAt(d(line.ordered), '10:00') : undefined,
      reviewedAt: timestampAt(d(-1), '12:00'),
      stages: buildStages(jobId, plan),
    };
    state.jobs.push(job);
    log(job, 'job_created', job.createdAt, activityText.jobCreated({ part: job.part, dispatchDate: job.originalDispatchDate }));
    if (job.acceptedAt) log(job, 'job_accepted', job.acceptedAt, activityText.jobAccepted());

    const addUpdate = (position: number, createdAt: string, isCompletion: boolean, kind: MediaKind, comment?: string) => {
      const update: MockUpdate = {
        id: id('up'), jobId, stageId: job.stages[position - 1].id, createdAt, isCompletion, comment,
        media: [{ id: id('m'), url: demoMediaUrl(position, n, kind), kind, takenAt: createdAt }],
      };
      state.updates.push(update);
      const stage = job.stages[position - 1].name;
      if (isCompletion) log(job, 'stage_completed', createdAt, activityText.stageCompleted(stage, 1, kind), stage, 1);
      else log(job, 'progress_update', createdAt, activityText.progressUpdate(stage, kind), stage, 1);
    };
    for (const s of job.stages) {
      if (s.startDate) log(job, 'stage_started', timestampAt(s.startDate, '15:30'), activityText.stageStarted(s.name, s.startDate), s.name);
      // different clock times, so the lists do not look copied; one stage in seven is documented with a video
      const minute = (Number(line.po.slice(-2)) * 7 + s.position * 11) % 60;
      if (s.endDate) {
        addUpdate(s.position, timestampAt(s.endDate, `${s.endDate === d(-1) ? 11 : 14}:${String(minute).padStart(2, '0')}`), true,
          s.position % 7 === 3 ? 'video' : 'photo');
      }
    }
    const running = job.stages.find((s) => s.status === 'in_progress');
    if (running && line.progress) addUpdate(running.position, timestampAt(d(-1), '16:20'), false, 'photo', line.progress);

    for (const r of line.requests ?? []) {
      const request: DateRequest = {
        id: id('dr'), jobId, currentDate: d(r.from ?? line.due), requestedDate: d(r.to), reason: r.reason, comment: r.comment,
        status: r.status, createdAt: timestampAt(d(r.day), r.day === 0 ? '07:40' : '10:15'),
        decidedAt: r.status === 'pending' ? undefined : timestampAt(d(r.day), '14:30'), decisionComment: r.decision,
      };
      state.dateRequests.push(request);
      log(job, 'date_request_created', request.createdAt, activityText.dateRequestCreated(request));
      if (request.status === 'approved') log(job, 'date_request_approved', request.decidedAt!, activityText.dateRequestApproved(request));
      if (request.status === 'rejected') log(job, 'date_request_rejected', request.decidedAt!, activityText.dateRequestRejected(request));
    }
    for (let i = line.ordered + 1; i <= 0; i++) {
      for (const e of dailyEvents(job, d(i))) log(job, e.type, timestampAt(d(i)), e.text);
    }
  }
  return state;
}

// =====================================================================================
// Vendors and parts (invented)
// =====================================================================================
const VESTAL: VendorLine = { id: 'v-vestal', name: 'Vestal', contact: 'Contact person' };
const PRECISION: VendorLine = { id: 'v-precision', name: 'Precision Tools', contact: 'Contact person' };
const FABWORKS: VendorLine = { id: 'v-fab', name: 'Demo Fabworks', contact: 'Contact person' };
const COILPARTS: VendorLine = { id: 'v-coil', name: 'Demo Coil Parts', contact: 'Contact person' };
const HEAT: VendorLine = { id: 'v-heat', name: 'Demo Heat Treat', contact: 'Contact person' };
const LASER: VendorLine = { id: 'v-laser', name: 'Demo Laser Cut', contact: 'Contact person' };
const GEAR: VendorLine = { id: 'v-gear', name: 'Demo Gear Works', contact: 'Contact person' };
const SHEET: VendorLine = { id: 'v-sheet', name: 'Demo Sheet Metal', contact: 'Contact person' };

const PARTS = [
  '740020 COIL HOLDER', '512330 SHAFT', '330210 SPINDLE', '880115 BRACKET', '511172001300 GUARD;SOCKET', '740031 WINDING MANDREL',
  '220019 COVER PLATE', '512340 PRESSURE ROLLER', '740044 COIL CLAMP', '330225 BEARING HOUSING', '880131 MOUNTING FRAME',
  '512352 GUIDE RAIL', '740052 TENSION ARM', '220034 END PLATE', '330240 DRIVE COUPLING', '880142 SUPPORT ANGLE',
];

// =====================================================================================
// Scenario: Monday crisis
// =====================================================================================
const crisis = (D: string) => buildState(D, [VESTAL, PRECISION, FABWORKS, COILPARTS], [
  // SO with four POs, two of them late – the whole sales order waits for them
  { po: 'PO2627/03601', so: 'SO2526/01601', vendor: 'v-vestal', part: '740031 WINDING MANDREL', qty: 2, ordered: -26, due: -4, finish: 5, slowStage: 7,
    progress: 'Milling machine is running again, first piece done' },
  { po: 'PO2627/03602', so: 'SO2526/01601', vendor: 'v-vestal', part: '740044 COIL CLAMP', qty: 12, ordered: -24, due: -2, finish: 4,
    requests: [{ day: 0, to: 4, reason: 'supplier_material_delay', status: 'pending', comment: 'Steel arrived four days late' }] },
  { po: 'PO2627/03603', so: 'SO2526/01601', vendor: 'v-vestal', part: '512352 GUIDE RAIL', qty: 4, ordered: -18, due: 3, finish: 9 },
  { po: 'PO2627/03604', so: 'SO2526/01601', vendor: 'v-vestal', part: '880131 MOUNTING FRAME', qty: 1, ordered: -27, due: -6, finish: -7 },
  { po: 'PO2627/03611', so: 'SO2526/01608', vendor: 'v-vestal', part: '220034 END PLATE', qty: 6, ordered: -1, due: 17, finish: 17, accepted: false },
  { po: 'PO2627/03606', so: 'SO2526/01604', vendor: 'v-precision', part: '330210 SPINDLE', qty: 6, ordered: -22, due: -1, plannedDue: -5, finish: 6, slowStage: 3,
    requests: [
      { day: -9, from: -5, to: -1, reason: 'machine_breakdown', status: 'approved' },
      { day: 0, to: 6, reason: 'machine_breakdown', status: 'pending', comment: 'Furnace broken again, parts are now at a partner' },
    ] },
  { po: 'PO2627/03607', so: 'SO2526/01604', vendor: 'v-precision', part: '330225 BEARING HOUSING', qty: 3, ordered: -15, due: 4, finish: 8 },
  { po: 'PO2627/03608', so: 'SO2526/01612', vendor: 'v-fab', part: '880142 SUPPORT ANGLE', qty: 20, ordered: -21, due: -3, finish: 3,
    requests: [{ day: -5, to: 1, reason: 'capacity_workload', status: 'rejected', decision: 'Customer visit on that day, please add a shift.' }] },
  { po: 'PO2627/03609', so: 'SO2526/01612', vendor: 'v-fab', part: '512330 SHAFT', qty: 4, ordered: -12, due: 11, finish: 11, progress: 'All blanks cut' },
  { po: 'PO2627/03610', so: 'SO2526/01615', vendor: 'v-coil', part: '740020 COIL HOLDER', qty: 10, ordered: -13, due: 5, finish: 10,
    requests: [{ day: -1, to: 10, reason: 'capacity_workload', status: 'pending', comment: 'Two big orders at the same time' }] },
  { po: 'PO2627/03612', so: 'SO2526/01615', vendor: 'v-coil', part: '740052 TENSION ARM', qty: 5, ordered: -10, due: 15, finish: 14 },
  { po: 'PO2627/03613', so: 'SO2526/01618', vendor: 'v-coil', part: '512340 PRESSURE ROLLER', qty: 8, ordered: -1, due: 21, finish: 21, accepted: false },
  { po: 'PO2627/03590', so: 'SO2526/01590', vendor: 'v-precision', part: '220019 COVER PLATE', qty: 3, ordered: -34, due: -14, finish: -11 },
  { po: 'PO2627/03591', so: 'SO2526/01592', vendor: 'v-fab', part: '880115 BRACKET', qty: 9, ordered: -33, due: -12, finish: -12 },
  { po: 'PO2627/03592', so: 'SO2526/01594', vendor: 'v-coil', part: '330240 DRIVE COUPLING', qty: 2, ordered: -38, due: -16, finish: -12 },
  { po: 'PO2627/03593', so: 'SO2526/01595', vendor: 'v-vestal', part: '512330 SHAFT', qty: 4, ordered: -36, due: -15, finish: -16 },
]);

// =====================================================================================
// Scenario: full company (generated, repeatable)
// =====================================================================================
/** Small repeatable random generator (mulberry32): the demo looks the same every time. */
function seededRandom(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** onTime = chance that a PO is ready in time; slow = stage that takes this vendor long. */
const FULL_VENDORS: { vendor: VendorLine; onTime: number; slow?: number; done: number; active: number }[] = [
  { vendor: VESTAL, onTime: 0.75, slow: 7, done: 7, active: 5 },
  { vendor: PRECISION, onTime: 0.9, done: 6, active: 3 },
  { vendor: FABWORKS, onTime: 0.6, slow: 3, done: 6, active: 3 },
  { vendor: COILPARTS, onTime: 0.95, done: 5, active: 3 },
  { vendor: HEAT, onTime: 0.45, slow: 3, done: 5, active: 2 },
  { vendor: LASER, onTime: 1, done: 5, active: 2 },
  { vendor: GEAR, onTime: 0.7, slow: 8, done: 4, active: 3 },
  { vendor: SHEET, onTime: 0.85, done: 3, active: 2 },
];

function fullLines(): PoLine[] {
  const rnd = seededRandom(2627);
  const int = (min: number, max: number) => min + Math.floor(rnd() * (max - min + 1));
  const lines: PoLine[] = [];
  let poNo = 2801;
  let soNo = 1401;
  const progress = ['Work goes on as planned', 'First pieces ready', 'Half of the pieces done', 'Waiting for the crane, continues tomorrow'];
  for (const { vendor, onTime, slow, done, active } of FULL_VENDORS) {
    let left = 0; // POs still to put into the current sales order
    let so = '';
    const add = (line: Omit<PoLine, 'po' | 'so' | 'vendor' | 'part' | 'qty'>) => {
      if (left === 0) { so = `SO2526/0${soNo++}`; left = int(1, 3); }
      left--;
      const no = poNo++;
      lines.push({ po: `PO2627/0${no}`, so, vendor: vendor.id, part: PARTS[no % PARTS.length], qty: int(1, 12), ...line });
    };
    for (let i = 0; i < done; i++) {
      const finish = Math.round(-86 + (i * 82) / Math.max(1, done - 1)) + int(0, 2);
      const late = rnd() > onTime;
      const delay = late ? int(1, 6) : -int(0, 2);
      const lead = int(18, 30);
      add({ ordered: finish - lead, finish, due: finish - delay, slowStage: late ? slow : undefined });
    }
    left = 0; // open POs get their own sales orders
    for (let i = 0; i < active; i++) {
      const lead = int(18, 30);
      const late = rnd() > onTime;
      const due = Math.round(-1 + (i * 24) / active) + int(0, 4);
      const ordered = Math.min(due - lead, -2);
      const finish = Math.max(0, due + (late ? int(3, 7) : -int(0, 2)));
      add({ ordered, due, finish, slowStage: late ? slow : undefined, progress: rnd() > 0.45 ? progress[int(0, 3)] : undefined });
    }
  }
  // some stories by hand: open requests, an approved one, two new POs
  const open = (vendorId: string, i: number) => lines.filter((l) => l.vendor === vendorId && l.finish >= 0)[i];
  const vestal = open('v-vestal', 1);
  vestal.requests = [{ day: 0, to: vestal.due + 4, reason: 'machine_breakdown', status: 'pending', comment: 'Milling machine under repair until tomorrow' }];
  vestal.finish = vestal.due + 4;
  const heat = open('v-heat', 0);
  heat.requests = [{ day: -1, to: Math.max(heat.due, 0) + 5, reason: 'capacity_workload', status: 'pending' }];
  heat.finish = Math.max(heat.due, 0) + 5;
  const gear = open('v-gear', 1);
  gear.plannedDue = gear.due - 3;
  gear.requests = [{ day: -4, from: gear.due - 3, to: gear.due, reason: 'customer_spec_change', status: 'approved' }];
  lines.push(
    { po: 'PO2627/02901', so: 'SO2526/01490', vendor: 'v-vestal', part: '740031 WINDING MANDREL', qty: 2, ordered: -1, due: 26, finish: 26, accepted: false },
    { po: 'PO2627/02902', so: 'SO2526/01491', vendor: 'v-laser', part: '220034 END PLATE', qty: 14, ordered: -1, due: 19, finish: 19, accepted: false },
  );
  return lines;
}

const full = (D: string) => buildState(D, FULL_VENDORS.map((v) => v.vendor), fullLines());

// =====================================================================================
// Scenario: import day / all on track
// =====================================================================================
const HISTORY: PoLine[] = [
  { po: 'PO2627/03301', so: 'SO2526/01450', vendor: 'v-vestal', part: '740020 COIL HOLDER', qty: 5, ordered: -52, due: -30, finish: -30 },
  { po: 'PO2627/03302', so: 'SO2526/01450', vendor: 'v-vestal', part: '512330 SHAFT', qty: 2, ordered: -44, due: -21, finish: -19 },
  { po: 'PO2627/03303', so: 'SO2526/01455', vendor: 'v-precision', part: '330210 SPINDLE', qty: 6, ordered: -47, due: -25, finish: -26 },
  { po: 'PO2627/03304', so: 'SO2526/01455', vendor: 'v-precision', part: '220019 COVER PLATE', qty: 3, ordered: -35, due: -13, finish: -13 },
];

const importDay = (D: string) => buildState(D, [VESTAL, PRECISION], HISTORY);

const calm = (D: string) => buildState(D, [VESTAL, PRECISION, COILPARTS], [
  ...HISTORY,
  // 6 days before dispatch and Surface Finish far away: "Next day" turns this one amber
  { po: 'PO2627/03701', so: 'SO2526/01701', vendor: 'v-vestal', part: '740031 WINDING MANDREL', qty: 2, ordered: -14, due: 6, finish: 9, progress: 'Second piece on the machine' },
  { po: 'PO2627/03702', so: 'SO2526/01701', vendor: 'v-vestal', part: '740052 TENSION ARM', qty: 4, ordered: -12, due: 13, finish: 13, progress: 'All parts bent' },
  { po: 'PO2627/03703', so: 'SO2526/01704', vendor: 'v-precision', part: '330225 BEARING HOUSING', qty: 3, ordered: -20, due: 2, finish: 1, progress: 'Surface looks good' },
  { po: 'PO2627/03704', so: 'SO2526/01704', vendor: 'v-precision', part: '330240 DRIVE COUPLING', qty: 2, ordered: -9, due: 16, finish: 15, progress: 'Back from heat treatment' },
  { po: 'PO2627/03705', so: 'SO2526/01708', vendor: 'v-coil', part: '740044 COIL CLAMP', qty: 24, ordered: -11, due: 11, finish: 11, progress: '12 of 24 pieces done' },
]);

// =====================================================================================
// The list
// =====================================================================================
export const DEMO_SCENARIOS: readonly DemoScenario[] = [
  {
    id: 'normal', title: 'Normal day', story: 'One job late, one at risk, one date request, one new job.', build: createDemoState,
    steps: ['Portal: approve or reject the date request', 'Vendor app: accept the new job', 'Vendor app: finish a stage with a photo – the portal shows it at once'],
  },
  {
    id: 'crisis', title: 'Monday crisis', story: 'Four jobs late, three open date requests, several vendors.', build: crisis,
    steps: ['Portal: work through “Needs your action”', 'Open a date request: forecast and effect on the sales order', 'Escalate a late job'],
  },
  {
    id: 'full', title: 'Full company', story: '8 vendors, more than 60 POs, three months of history.', build: full,
    steps: ['Portal: Insights – on-time trend and slow stages', 'Calendar: dispatches of the next weeks', 'Search with Cmd/Ctrl + K'],
  },
  {
    id: 'import', title: 'Import day', story: 'Empty order book. Fill it from Excel and follow a PO from the start.', build: importDay,
    steps: ['Portal: + Add POs → Import from Excel → use a demo file', 'Vendor app: accept the new job, start the first stage', 'Portal: see the progress'],
  },
  {
    id: 'calm', title: 'All on track', story: 'Nothing to do today. “Next day” shows how a problem appears.', build: calm,
    steps: ['Portal: a quiet morning', 'Demo bar: Next day – a job becomes at risk', 'Vendor app: the alert for the same job'],
  },
];

export function demoScenario(id: ScenarioId): DemoScenario {
  return DEMO_SCENARIOS.find((s) => s.id === id)!;
}

export function isScenarioId(value: unknown): value is ScenarioId {
  return DEMO_SCENARIOS.some((s) => s.id === value);
}
