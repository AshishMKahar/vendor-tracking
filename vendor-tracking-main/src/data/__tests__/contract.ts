/**
 * CONTRACT TEST SUITE – checks that a DataService implementation behaves as docs/data-interface.md says.
 * ----------------------------------------------------------------------------------------------------
 * Not a test file itself: implementations call `runContractTests(name, getEnv)` from a *.test.ts file.
 *   - contract.test.ts            → MockDataService (Phase 2)
 *   - contract.supabase.test.ts   → SupabaseDataService against local Supabase (Phase 10)
 *
 * Requirements for an implementation:
 *   - fresh demo data (docs/design.md §5) at the start of the suite (Supabase: `npx supabase db reset`),
 *   - `connect()` returns a NEW logged-out session on the same data (like a second device).
 * The "demo data on day D" tests only read and run first. Every test that changes data creates its own PO,
 * so the tests do not depend on each other.
 */
import {
  DataError, DataErrorCode, DataService, DISPATCH_POSITION, Job, ProofFile, STAGE_NAMES, User,
} from '../interface/types';
import {
  adminActionItems, attentionLabel, computeHealth, dispatchedOn, filterNeedsAttention, groupBySalesOrder, isJobCompleted,
  hasUnreviewedUpdate, needsAdminAction, needsVendorAttention, overviewCounts,
} from '../interface/rules';
import { isNewSinceReview, poHistory } from '../interface/history';
import { addDays, nowISO, todayISO } from '../../utils/dates';

export interface ContractEnv {
  /** A new, logged-out session on the same data. */
  connect: () => DataService;
}

export const DEMO = {
  password: 'demo1234',
  vendor: 'vendor@demo.local', // Vestal
  vendor2: 'vendor2@demo.local', // Precision Tools
  admin: 'admin@demo.local',
};

/** A real 1×1 PNG, so implementations that upload files (Supabase) can store it. */
const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
export const testPhoto = (): ProofFile => ({
  uri: `data:image/png;base64,${PNG_1PX}`, kind: 'photo', mimeType: 'image/png', base64: PNG_1PX, takenAt: nowISO(),
});
export const testVideo = (durationSec: number): ProofFile => ({
  uri: 'file:///test.mp4', kind: 'video', mimeType: 'video/mp4', durationSec, takenAt: nowISO(),
});

async function expectCode(promise: Promise<unknown>, code: DataErrorCode): Promise<void> {
  let thrown: unknown;
  try {
    await promise;
  } catch (e) {
    thrown = e;
  }
  if (!(thrown instanceof DataError)) {
    throw new Error(`Expected DataError ${code}, but ${thrown === undefined ? 'the call succeeded' : `got ${String(thrown)}`}`);
  }
  expect(thrown.code).toBe(code);
}

const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();
const byPo = (jobs: Job[], poNumber: string) => {
  const job = jobs.find((j) => j.poNumber === poNumber);
  if (!job) throw new Error(`PO ${poNumber} not found`);
  return job;
};
const sortedPos = (jobs: Job[]) => jobs.map((j) => j.poNumber).sort();

async function waitFor(check: () => boolean, timeoutMs = 5000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error('waitFor: timed out');
    await new Promise((r) => setTimeout(r, 20));
  }
}

export function runContractTests(name: string, getEnv: () => ContractEnv): void {
  describe(`DataService contract – ${name}`, () => {
    let env: ContractEnv;
    const D = () => todayISO();
    const d = (n: number) => addDays(todayISO(), n);

    beforeEach(() => {
      env = getEnv();
    });

    async function login(email: string): Promise<{ s: DataService; user: User }> {
      const s = env.connect();
      const user = await s.signIn(email, DEMO.password);
      return { s, user };
    }

    /** Admin creates a new PO (new SO) for Vestal; optionally the vendor accepts it. */
    async function freshJob(opts: { accept?: boolean; dispatchIn?: number } = {}) {
      const admin = await login(DEMO.admin);
      const vendor = await login(DEMO.vendor);
      const id = uid();
      const created = await admin.s.createPurchaseOrder({
        poNumber: `PO-T/${id}`, soNumber: `SO-T/${id}`, vendorId: vendor.user.vendorId, part: '990001 TEST PART',
        quantity: 2, poDate: D(), dispatchDate: d(opts.dispatchIn ?? 20),
      });
      if (opts.accept) await vendor.s.acceptJob(created.id);
      const job = await vendor.s.getJob(created.id);
      return { admin: admin.s, vendor: vendor.s, job, stage: (p: number) => job.stages[p - 1] };
    }

    // =================================================================================
    describe('session', () => {
      it('every demo user can sign in with the right role', async () => {
        const v = await login(DEMO.vendor);
        expect(v.user).toMatchObject({ email: DEMO.vendor, role: 'vendor' });
        expect(v.user.vendorId).toBeTruthy();
        const v2 = await login(DEMO.vendor2);
        expect(v2.user.role).toBe('vendor');
        expect(v2.user.vendorId).not.toBe(v.user.vendorId);
        const a = await login(DEMO.admin);
        expect(a.user.role).toBe('admin');
        expect(a.user.vendorId).toBeUndefined();
      });

      it('email is not case-sensitive', async () => {
        const s = env.connect();
        await expect(s.signIn('Vendor@Demo.Local', DEMO.password)).resolves.toMatchObject({ role: 'vendor' });
      });

      it('wrong password or unknown email → INVALID_LOGIN', async () => {
        const s = env.connect();
        await expectCode(s.signIn(DEMO.vendor, 'wrong'), 'INVALID_LOGIN');
        await expectCode(s.signIn('nobody@demo.local', DEMO.password), 'INVALID_LOGIN');
      });

      it('getCurrentUser, onAuthChange and signOut', async () => {
        const s = env.connect();
        expect(await s.getCurrentUser()).toBeNull();
        const seen: (User | null)[] = [];
        const off = s.onAuthChange((u) => seen.push(u));
        await s.signIn(DEMO.vendor, DEMO.password);
        expect(await s.getCurrentUser()).toMatchObject({ email: DEMO.vendor });
        await s.signOut();
        expect(await s.getCurrentUser()).toBeNull();
        await waitFor(() => seen.some((u) => u?.email === DEMO.vendor) && seen.at(-1) === null);
        off();
      });

      it('not logged in → NOT_ALLOWED', async () => {
        const s = env.connect();
        await expectCode(s.listMyJobs(), 'NOT_ALLOWED');
        await expectCode(s.listAllJobs(), 'NOT_ALLOWED');
      });
    });

    // =================================================================================
    describe('demo data on day D (read-only)', () => {
      it('vendor (Vestal) My jobs: active 4, needs attention 3, completed 3, grouped by SO', async () => {
        const { s } = await login(DEMO.vendor);
        const jobs = await s.listMyJobs();
        const active = jobs.filter((j) => !isJobCompleted(j));
        expect(sortedPos(active)).toEqual(['PO2627/03437', 'PO2627/03498', 'PO2627/03512', 'PO2627/03530']);
        expect(sortedPos(active.filter((j) => needsVendorAttention(j)))).toEqual(['PO2627/03498', 'PO2627/03512', 'PO2627/03530']);
        expect(sortedPos(jobs.filter(isJobCompleted))).toEqual(['PO2627/03409', 'PO2627/03415', 'PO2627/03420']);
        const groups = groupBySalesOrder(jobs);
        expect(groups.map((g) => g.salesOrder.soNumber)).toEqual(['SO2526/01555', 'SO2526/01543', 'SO2526/01571']);
        expect(filterNeedsAttention(groups).map((g) => g.hiddenCount)).toEqual([2, 2, 0]);
      });

      it('every PO has all 13 stages in order', async () => {
        const { s } = await login(DEMO.admin);
        for (const job of await s.listAllJobs()) {
          expect(job.stages.map((st) => st.name)).toEqual([...STAGE_NAMES]);
          expect(job.stages.map((st) => st.position)).toEqual(STAGE_NAMES.map((_, i) => i + 1));
        }
      });

      it('PO 03437: Bending running since D−1, on track, last update, proof counts', async () => {
        const { s } = await login(DEMO.vendor);
        const job = byPo(await s.listMyJobs(), 'PO2627/03437');
        expect(job.salesOrder.soNumber).toBe('SO2526/01543');
        expect(job.dispatchDate).toBe(d(10));
        expect(computeHealth(job)).toBe('on_track');
        expect(job.pendingDateRequest).toBeUndefined();
        expect(job.stages.slice(0, 4).map((st) => st.status)).toEqual(['completed', 'completed', 'completed', 'completed']);
        expect(job.stages.slice(0, 4).map((st) => st.proofCount)).toEqual([1, 1, 1, 2]);
        expect(job.stages[0]).toMatchObject({ startDate: d(-10), endDate: d(-9) });
        expect(job.stages[4]).toMatchObject({ name: 'Bending', status: 'in_progress', startDate: d(-1), proofCount: 1 });
        const detail = await s.getJob(job.id);
        expect(detail.updates[0]).toMatchObject({ stageName: 'Bending', isCompletion: false, comment: 'First piece bent, second in progress' });
        expect(detail.updates[0].media).toHaveLength(1);
        expect(detail.vendor.name).toBe('Vestal');
        expect(detail.dateRequests).toEqual([]);
      });

      it('PO 03498: late 1 day, Turning running, rejected date request', async () => {
        const { s } = await login(DEMO.vendor);
        const job = byPo(await s.listMyJobs(), 'PO2627/03498');
        expect(job.latestDateRequest).toMatchObject({ status: 'rejected', decisionComment: 'Please call us.' }); // newest request, any status
        expect(computeHealth(job)).toBe('late');
        expect(job.dispatchDate).toBe(d(-1));
        expect(job.stages[7]).toMatchObject({ name: 'Turning', status: 'in_progress', startDate: d(-5) });
        const detail = await s.getJob(job.id);
        expect(detail.updates[0].comment).toBe('Turning started, 1 of 4 pieces done');
        expect(detail.dateRequests).toHaveLength(1);
        expect(detail.dateRequests[0]).toMatchObject({
          status: 'rejected', currentDate: d(-1), requestedDate: d(2), reason: 'machine_breakdown', decisionComment: 'Please call us.',
        });
      });

      it('PO 03512 at risk, PO 03530 new', async () => {
        const { s } = await login(DEMO.vendor);
        const jobs = await s.listMyJobs();
        expect(computeHealth(byPo(jobs, 'PO2627/03512'))).toBe('at_risk');
        const fresh = byPo(jobs, 'PO2627/03530');
        expect(fresh.status).toBe('new');
        expect(fresh.acceptedAt).toBeUndefined();
        expect(computeHealth(fresh)).toBe('new');
      });

      it('completed POs: dispatch dates (03420 two days late, 03415 one day early)', async () => {
        const { s } = await login(DEMO.vendor);
        const jobs = await s.listMyJobs();
        expect(dispatchedOn(byPo(jobs, 'PO2627/03420'))).toBe(d(-2));
        expect(byPo(jobs, 'PO2627/03420').dispatchDate).toBe(d(-4));
        expect(dispatchedOn(byPo(jobs, 'PO2627/03415'))).toBe(d(-9));
        expect(byPo(jobs, 'PO2627/03409').status).toBe('completed');
      });

      it('admin overview: 10 POs, 5 active, needs your action 3 (late 03498, date request 03401, at risk 03512)', async () => {
        const { s } = await login(DEMO.admin);
        const jobs = await s.listAllJobs();
        expect(jobs).toHaveLength(10);
        expect(overviewCounts(jobs)).toMatchObject({ all: 10, active: 5, late: 1, atRisk: 1, new: 1, dateRequest: 1 });
        expect(adminActionItems(jobs).map((i) => [i.kind, i.job.poNumber])).toEqual([
          ['late', 'PO2627/03498'], ['date_request', 'PO2627/03401'], ['at_risk', 'PO2627/03512'],
        ]);
        const p3401 = byPo(jobs, 'PO2627/03401');
        expect(p3401).toMatchObject({ dispatchDate: d(0), originalDispatchDate: d(-2), vendorName: 'Precision Tools' });
        expect(p3401.stages[11]).toMatchObject({ name: 'Inspection', status: 'in_progress' });
        expect(computeHealth(p3401)).toBe('on_track');
      });

      it('sample open request on 03401 (22 Dec Phase 6 review); 03437 stays free for the live demo', async () => {
        const { s } = await login(DEMO.admin);
        const jobs = await s.listAllJobs();
        expect(byPo(jobs, 'PO2627/03401').pendingDateRequest).toMatchObject({
          currentDate: d(0), requestedDate: d(3), reason: 'machine_breakdown', status: 'pending',
        });
        expect(byPo(jobs, 'PO2627/03437').pendingDateRequest).toBeUndefined();
      });

      it('listAllJobs filters: vendor, SO numbers, without completed', async () => {
        const { s } = await login(DEMO.admin);
        const vendor2 = await login(DEMO.vendor2);
        expect(sortedPos(await s.listAllJobs({ vendorId: vendor2.user.vendorId }))).toEqual(['PO2627/03388', 'PO2627/03389', 'PO2627/03401']);
        expect(sortedPos(await s.listAllJobs({ soNumbers: ['SO2526/01555'] }))).toEqual(['PO2627/03415', 'PO2627/03420', 'PO2627/03498']);
        expect(await s.listAllJobs({ includeCompleted: false })).toHaveLength(5);
      });

      it('vendor alerts (V12): late, at risk, new job, rejected request, 10-day reminder', async () => {
        const { s } = await login(DEMO.vendor);
        const alerts = await s.listMyAlerts();
        expect(alerts.map((a) => `${a.type} ${a.poNumber}`).sort()).toEqual([
          'at_risk PO2627/03512', 'date_request_answered PO2627/03498', 'late PO2627/03498',
          'new_job PO2627/03530', 'reminder PO2627/03437',
        ]);
        expect(alerts.filter((a) => a.needsAction)).toHaveLength(3);
        const late = alerts.find((a) => a.type === 'late')!;
        expect(late).toMatchObject({ title: 'PO2627/03498 · 1 day late', soNumber: 'SO2526/01555' });
        expect(alerts.find((a) => a.type === 'date_request_answered')).toMatchObject({ dateRequestStatus: 'rejected' });
        expect(alerts.find((a) => a.type === 'date_request_answered')!.body).toContain('"Please call us."');
        expect(alerts.find((a) => a.type === 'reminder')!.title).toBe('PO2627/03437 · dispatch in 10 days');
        const times = alerts.map((a) => a.createdAt);
        expect([...times].sort().reverse()).toEqual(times); // newest first
      });

      it('vendor 2 (Precision Tools) sees only their 3 POs', async () => {
        const { s } = await login(DEMO.vendor2);
        expect(sortedPos(await s.listMyJobs())).toEqual(['PO2627/03388', 'PO2627/03389', 'PO2627/03401']);
        const alerts = await s.listMyAlerts();
        expect(alerts.map((a) => `${a.type} ${a.poNumber}`)).toEqual(['date_request_answered PO2627/03401']);
      });

      it('activity log: newest first, filters by SO, job, type and limit', async () => {
        const { s } = await login(DEMO.admin);
        const all = await s.listActivity();
        expect(all.length).toBeGreaterThanOrEqual(10);
        const times = all.map((a) => a.createdAt);
        expect([...times].sort().reverse()).toEqual(times);
        expect(all.some((a) => a.type === 'became_late' && a.poNumber === 'PO2627/03498')).toBe(true);
        const so = await s.listActivity({ soNumber: 'SO2526/01543' });
        expect(so.length).toBeGreaterThan(0);
        expect(so.every((a) => a.soNumber === 'SO2526/01543')).toBe(true);
        const reminders = await s.listActivity({ types: ['reminder_sent'] });
        expect(reminders.length).toBeGreaterThanOrEqual(3);
        expect(reminders.every((a) => a.type === 'reminder_sent')).toBe(true);
        expect(await s.listActivity({ limit: 2 })).toHaveLength(2);
        const job = byPo(await s.listAllJobs(), 'PO2627/03437');
        expect((await s.listActivity({ jobId: job.id })).every((a) => a.poNumber === 'PO2627/03437')).toBe(true);
      });

      it('vendors & performance (C5)', async () => {
        const { s } = await login(DEMO.admin);
        const vendors = await s.listVendors();
        const vestal = vendors.find((v) => v.vendor.name === 'Vestal')!;
        expect(vestal).toMatchObject({ activeJobs: 4, completedJobs: 3, lateNow: 1 });
        expect(vestal.onTimeRate).toBeCloseTo(2 / 3);
        expect(vestal.avgDelayDays).toBeCloseTo(2 / 3);
        expect(vestal.dateRequests).toEqual({ total: 1, pending: 0, approved: 0, rejected: 1 });
        const precision = vendors.find((v) => v.vendor.name === 'Precision Tools')!;
        expect(precision).toMatchObject({ activeJobs: 1, completedJobs: 2, lateNow: 0, onTimeRate: 1 });
        expect(precision.dateRequests.approved).toBe(1);
        expect(vestal.vendor.login?.username).toBe(DEMO.vendor);
      });

      it('vendor profile (V14) without login details; admin getVendor with the login', async () => {
        const vendor = await login(DEMO.vendor);
        const profile = await vendor.s.getMyVendorProfile();
        expect(profile).toMatchObject({ name: 'Vestal', phone: '+91 00000 00001' });
        expect(profile.login).toBeUndefined();
        const admin = await login(DEMO.admin);
        expect((await admin.s.getVendor(vendor.user.vendorId!)).login).toMatchObject({ username: DEMO.vendor });
      });

      it('sales order detail (C8)', async () => {
        const { s } = await login(DEMO.admin);
        const so = await s.getSalesOrder('SO2526/01543');
        expect(so.salesOrder.soNumber).toBe('SO2526/01543');
        expect(so.vendor.name).toBe('Vestal');
        expect(sortedPos(so.jobs)).toEqual(['PO2627/03409', 'PO2627/03437', 'PO2627/03512']);
        await expectCode(s.getSalesOrder('SO0000/00000'), 'NOT_FOUND');
      });
    });

    // =================================================================================
    describe('vendor isolation and roles', () => {
      it('a vendor cannot read another vendor\'s PO or SO (NOT_FOUND)', async () => {
        const admin = await login(DEMO.admin);
        const p3401 = byPo(await admin.s.listAllJobs(), 'PO2627/03401');
        const vendor = await login(DEMO.vendor);
        await expectCode(vendor.s.getJob(p3401.id), 'NOT_FOUND');
        await expectCode(vendor.s.getSalesOrder('SO2526/01520'), 'NOT_FOUND');
      });

      it('a vendor cannot change another vendor\'s PO (NOT_ALLOWED)', async () => {
        const vendor = await login(DEMO.vendor);
        const jobs = await vendor.s.listMyJobs();
        const p3530 = byPo(jobs, 'PO2627/03530');
        const p3437 = byPo(jobs, 'PO2627/03437');
        const vendor2 = await login(DEMO.vendor2);
        await expectCode(vendor2.s.acceptJob(p3530.id), 'NOT_ALLOWED');
        await expectCode(vendor2.s.startStage(p3437.stages[5].id), 'NOT_ALLOWED');
        await expectCode(vendor2.s.completeStage({ stageId: p3437.stages[4].id, proof: testPhoto() }), 'NOT_ALLOWED');
        await expectCode(vendor2.s.requestDispatchDateChange({ jobId: p3437.id, requestedDate: d(13), reason: 'other' }), 'NOT_ALLOWED');
      });

      it('admin-only functions → NOT_ALLOWED for vendors', async () => {
        const { s, user } = await login(DEMO.vendor);
        const job = byPo(await s.listMyJobs(), 'PO2627/03437');
        await expectCode(s.listAllJobs(), 'NOT_ALLOWED');
        await expectCode(s.decideDispatchDateRequest('any', 'approve'), 'NOT_ALLOWED');
        await expectCode(s.escalateJob(job.id), 'NOT_ALLOWED');
        await expectCode(s.listActivity(), 'NOT_ALLOWED');
        await expectCode(s.listVendors(), 'NOT_ALLOWED');
        await expectCode(s.getVendor(user.vendorId!), 'NOT_ALLOWED');
        await expectCode(s.createPurchaseOrder({ poNumber: 'X', soNumber: 'Y', part: 'Z', quantity: 1, poDate: D(), dispatchDate: d(5) }), 'NOT_ALLOWED');
        await expectCode(s.importPurchaseOrders([]), 'NOT_ALLOWED');
      });

      it('vendor-only functions → NOT_ALLOWED for the admin', async () => {
        const { s } = await login(DEMO.admin);
        const job = byPo(await s.listAllJobs(), 'PO2627/03530');
        await expectCode(s.listMyJobs(), 'NOT_ALLOWED');
        await expectCode(s.getMyVendorProfile(), 'NOT_ALLOWED');
        await expectCode(s.listMyAlerts(), 'NOT_ALLOWED');
        await expectCode(s.acceptJob(job.id), 'NOT_ALLOWED');
        await expectCode(s.startStage(job.stages[0].id), 'NOT_ALLOWED');
      });

      it('unknown ids → NOT_FOUND', async () => {
        const { s } = await login(DEMO.vendor);
        await expectCode(s.getJob('00000000-0000-0000-0000-000000000000'), 'NOT_FOUND');
        await expectCode(s.acceptJob('00000000-0000-0000-0000-000000000000'), 'NOT_FOUND');
        await expectCode(s.startStage('00000000-0000-0000-0000-000000000000'), 'NOT_FOUND');
      });
    });

    // =================================================================================
    describe('accept a job and work through the stages', () => {
      it('a new PO appears for the vendor as new, with 13 stages and a "new job" alert', async () => {
        const { vendor, job } = await freshJob();
        expect(job).toMatchObject({ status: 'new', originalDispatchDate: job.dispatchDate });
        expect(job.stages).toHaveLength(13);
        expect(job.stages.every((st) => st.status === 'not_started')).toBe(true);
        expect(computeHealth(job)).toBe('new');
        expect((await vendor.listMyAlerts()).some((a) => a.type === 'new_job' && a.jobId === job.id && a.needsAction)).toBe(true);
      });

      it('accept: status accepted, acceptedAt set, only once; the "new job" alert disappears', async () => {
        const { vendor, job, stage } = await freshJob();
        await expectCode(vendor.startStage(stage(1).id), 'JOB_NOT_ACCEPTED');
        await vendor.acceptJob(job.id);
        const after = await vendor.getJob(job.id);
        expect(after.status).toBe('accepted');
        expect(after.acceptedAt).toBeTruthy();
        await expectCode(vendor.acceptJob(job.id), 'ALREADY_ACCEPTED');
        expect((await vendor.listMyAlerts()).some((a) => a.type === 'new_job' && a.jobId === job.id)).toBe(false);
      });

      it('start: in order only, not in the future, RM not before the acceptance day', async () => {
        const { vendor, stage } = await freshJob({ accept: true });
        await expectCode(vendor.startStage(stage(2).id), 'STAGE_OUT_OF_ORDER');
        await expectCode(vendor.startStage(stage(1).id, d(1)), 'INVALID_DATE');
        await expectCode(vendor.startStage(stage(1).id, d(-1)), 'INVALID_DATE'); // accepted today
      });

      it('start RM (default today), then the stage is locked', async () => {
        const { vendor, job, stage } = await freshJob({ accept: true });
        await vendor.startStage(stage(1).id);
        const after = await vendor.getJob(job.id);
        expect(after.status).toBe('in_progress');
        expect(after.stages[0]).toMatchObject({ status: 'in_progress', startDate: D() });
        await expectCode(vendor.startStage(stage(1).id), 'STAGE_ALREADY_STARTED');
        await expectCode(vendor.startStage(stage(2).id), 'STAGE_OUT_OF_ORDER');
      });

      it('progress update: running stage only, with proof', async () => {
        const { vendor, job, stage } = await freshJob({ accept: true });
        await vendor.startStage(stage(1).id);
        await expectCode(vendor.addProgressUpdate({ stageId: stage(2).id, proof: testPhoto() }), 'STAGE_NOT_RUNNING');
        await expectCode(vendor.addProgressUpdate({ stageId: stage(1).id, proof: undefined as unknown as ProofFile }), 'PROOF_MISSING');
        await vendor.addProgressUpdate({ stageId: stage(1).id, proof: testPhoto(), comment: 'Material arrived' });
        const after = await vendor.getJob(job.id);
        expect(after.updates[0]).toMatchObject({ isCompletion: false, comment: 'Material arrived', stageName: 'RM (raw material)' });
        expect(after.stages[0].proofCount).toBe(1);
        expect(after.lastUpdateAt).toBeTruthy();
      });

      it('complete: proof required (photo or video ≤ 10 s), EOP = today, next stage can start', async () => {
        const { vendor, job, stage } = await freshJob({ accept: true });
        await vendor.startStage(stage(1).id);
        await expectCode(vendor.completeStage({ stageId: stage(1).id, proof: undefined as unknown as ProofFile }), 'PROOF_MISSING');
        await expectCode(vendor.completeStage({ stageId: stage(1).id, proof: testVideo(11) }), 'PROOF_INVALID');
        await expectCode(vendor.completeStage({ stageId: stage(2).id, proof: testPhoto() }), 'STAGE_NOT_RUNNING');
        await vendor.completeStage({ stageId: stage(1).id, proof: testPhoto(), comment: 'All material checked' });
        const after = await vendor.getJob(job.id);
        expect(after.stages[0]).toMatchObject({ status: 'completed', startDate: D(), endDate: D(), proofCount: 1 });
        expect(after.updates[0]).toMatchObject({ isCompletion: true, comment: 'All material checked' });
        await expectCode(vendor.completeStage({ stageId: stage(1).id, proof: testPhoto() }), 'STAGE_NOT_RUNNING');
        await vendor.startStage(stage(2).id);
        expect((await vendor.getJob(job.id)).stages[1].status).toBe('in_progress');
      });

      it('completing Dispatch (13) completes the job; activity is logged', async () => {
        const { admin, vendor, job, stage } = await freshJob({ accept: true });
        for (let p = 1; p <= DISPATCH_POSITION; p++) {
          await vendor.startStage(stage(p).id);
          await vendor.completeStage({ stageId: stage(p).id, proof: testPhoto() });
        }
        const after = await vendor.getJob(job.id);
        expect(after.status).toBe('completed');
        expect(computeHealth(after)).toBe('done');
        expect(dispatchedOn(after)).toBe(D());
        const types = (await admin.listActivity({ jobId: job.id })).map((a) => a.type);
        expect(types).toEqual(expect.arrayContaining(['job_created', 'job_accepted', 'stage_started', 'stage_completed']));
        expect(types.filter((t) => t === 'stage_completed')).toHaveLength(13);
      });
    });

    // =================================================================================
    describe('dispatch date requests', () => {
      it('request → pending; one open request per job; admin needs to act', async () => {
        const { admin, vendor, job } = await freshJob({ accept: true });
        const req = await vendor.requestDispatchDateChange({
          jobId: job.id, requestedDate: d(23), reason: 'supplier_material_delay', comment: 'Coating supplier delivers 3 days late',
        });
        expect(req).toMatchObject({ status: 'pending', currentDate: d(20), requestedDate: d(23), jobId: job.id });
        const after = await vendor.getJob(job.id);
        expect(after.pendingDateRequest?.id).toBe(req.id);
        expect(after.dispatchDate).toBe(d(20)); // unchanged until decided
        await expectCode(vendor.requestDispatchDateChange({ jobId: job.id, requestedDate: d(25), reason: 'other' }), 'REQUEST_ALREADY_OPEN');
        const adminView = byPo(await admin.listAllJobs(), job.poNumber);
        expect(needsAdminAction(adminView)).toBe(true);
        expect((await admin.listActivity({ jobId: job.id, types: ['date_request_created'] }))).toHaveLength(1);
      });

      it('invalid requests: not accepted, past date, unchanged date', async () => {
        const notAccepted = await freshJob();
        await expectCode(notAccepted.vendor.requestDispatchDateChange({ jobId: notAccepted.job.id, requestedDate: d(25), reason: 'other' }), 'JOB_NOT_ACCEPTED');
        const { vendor, job } = await freshJob({ accept: true });
        await expectCode(vendor.requestDispatchDateChange({ jobId: job.id, requestedDate: d(-1), reason: 'other' }), 'INVALID_DATE');
        await expectCode(vendor.requestDispatchDateChange({ jobId: job.id, requestedDate: d(20), reason: 'other' }), 'INVALID_DATE');
      });

      it('approve → dispatch date changes, original stays, vendor gets an answer', async () => {
        const { admin, vendor, job } = await freshJob({ accept: true });
        const req = await vendor.requestDispatchDateChange({ jobId: job.id, requestedDate: d(23), reason: 'capacity_workload' });
        await admin.decideDispatchDateRequest(req.id, 'approve');
        const after = await vendor.getJob(job.id);
        expect(after).toMatchObject({ dispatchDate: d(23), originalDispatchDate: d(20) });
        expect(after.pendingDateRequest).toBeUndefined();
        expect(after.dateRequests[0]).toMatchObject({ id: req.id, status: 'approved' });
        const answer = (await vendor.listMyAlerts()).find((a) => a.type === 'date_request_answered' && a.jobId === job.id);
        expect(answer).toMatchObject({ dateRequestStatus: 'approved', needsAction: false });
        await expectCode(admin.decideDispatchDateRequest(req.id, 'reject', 'too late'), 'REQUEST_NOT_PENDING');
      });

      it('reject needs a comment; the date stays and the vendor sees the comment', async () => {
        const { admin, vendor, job } = await freshJob({ accept: true });
        const req = await vendor.requestDispatchDateChange({ jobId: job.id, requestedDate: d(23), reason: 'other' });
        await expectCode(admin.decideDispatchDateRequest(req.id, 'reject'), 'COMMENT_REQUIRED');
        await expectCode(admin.decideDispatchDateRequest(req.id, 'reject', '  '), 'COMMENT_REQUIRED');
        await admin.decideDispatchDateRequest(req.id, 'reject', 'Please call us.');
        const after = await vendor.getJob(job.id);
        expect(after.dispatchDate).toBe(d(20));
        expect(after.dateRequests[0]).toMatchObject({ status: 'rejected', decisionComment: 'Please call us.' });
        // Job.latestDateRequest (29 Dec): the list ("My jobs") knows the answer too
        expect(byPo(await vendor.listMyJobs(), job.poNumber).latestDateRequest).toMatchObject({ id: req.id, status: 'rejected', decisionComment: 'Please call us.' });
        const answer = (await vendor.listMyAlerts()).find((a) => a.type === 'date_request_answered' && a.jobId === job.id)!;
        expect(answer.dateRequestStatus).toBe('rejected');
        expect(answer.body).toContain('Please call us.');
      });

      it('withdraw: only the own pending request; afterwards a new request is possible', async () => {
        const { admin, vendor, job } = await freshJob({ accept: true });
        const req = await vendor.requestDispatchDateChange({ jobId: job.id, requestedDate: d(23), reason: 'other' });
        const vendor2 = await login(DEMO.vendor2);
        await expectCode(vendor2.s.withdrawDispatchDateRequest(req.id), 'NOT_ALLOWED');
        await expectCode(admin.withdrawDispatchDateRequest(req.id), 'NOT_ALLOWED');
        await vendor.withdrawDispatchDateRequest(req.id);
        const after = await vendor.getJob(job.id);
        expect(after.pendingDateRequest).toBeUndefined();
        expect(after.dateRequests[0].status).toBe('withdrawn');
        await expectCode(vendor.withdrawDispatchDateRequest(req.id), 'REQUEST_NOT_PENDING');
        await expectCode(admin.decideDispatchDateRequest(req.id, 'approve'), 'REQUEST_NOT_PENDING');
        await expect(vendor.requestDispatchDateChange({ jobId: job.id, requestedDate: d(24), reason: 'other' })).resolves.toMatchObject({ status: 'pending' });
      });
    });

    // =================================================================================
    describe('new purchase order (C7)', () => {
      it('existing SO: vendor taken from the SO; the vendor sees ACCEPT TODAY', async () => {
        const admin = await login(DEMO.admin);
        const vendor = await login(DEMO.vendor);
        const poNumber = `PO-T/${uid()}`;
        const job = await admin.s.createPurchaseOrder({
          poNumber, soNumber: 'SO2526/01543', part: '880116 PLATE', quantity: 3, poDate: D(), dispatchDate: d(20),
          specificationsText: 'Material S235',
        });
        expect(job).toMatchObject({ poNumber, status: 'new', vendorId: vendor.user.vendorId, dispatchDate: d(20), originalDispatchDate: d(20) });
        expect(job.salesOrder.soNumber).toBe('SO2526/01543');
        expect(job.specifications?.text).toBe('Material S235');
        const mine = byPo(await vendor.s.listMyJobs(), poNumber);
        expect(needsVendorAttention(mine)).toBe(true);
        // Phase 7 "done when": the vendor sees the new PO in V2 as ACCEPT TODAY, with all 13 stages, and gets a NEW JOB alert
        expect(attentionLabel(mine)?.label).toBe('ACCEPT TODAY');
        expect(mine.stages.map((s) => s.status)).toEqual(STAGE_NAMES.map(() => 'not_started'));
        expect((await vendor.s.listMyAlerts()).some((a) => a.type === 'new_job' && a.poNumber === poNumber)).toBe(true);
        expect((await admin.s.getSalesOrder('SO2526/01543')).jobs.map((j) => j.poNumber)).toContain(poNumber);
        expect((await admin.s.listActivity({ jobId: job.id })).map((a) => a.type)).toContain('job_created');
      });

      it('new SO with a vendor creates the SO', async () => {
        const admin = await login(DEMO.admin);
        const vendor2 = await login(DEMO.vendor2);
        const id = uid();
        const job = await admin.s.createPurchaseOrder({
          poNumber: `PO-T/${id}`, soNumber: `SO-T/${id}`, vendorId: vendor2.user.vendorId, part: '1 PART', quantity: 1, poDate: D(), dispatchDate: d(9),
        });
        expect(job.salesOrder).toMatchObject({ soNumber: `SO-T/${id}`, vendorName: 'Precision Tools' });
        expect((await vendor2.s.listMyJobs()).map((j) => j.poNumber)).toContain(`PO-T/${id}`);
      });

      it('errors: SO with another vendor, duplicate PO, new SO without vendor, missing fields', async () => {
        const admin = await login(DEMO.admin);
        const vendor2 = await login(DEMO.vendor2);
        const base = { part: '1 PART', quantity: 1, poDate: D(), dispatchDate: d(9) };
        await expectCode(admin.s.createPurchaseOrder({ ...base, poNumber: `PO-T/${uid()}`, soNumber: 'SO2526/01543', vendorId: vendor2.user.vendorId }), 'SO_VENDOR_MISMATCH');
        await expectCode(admin.s.createPurchaseOrder({ ...base, poNumber: 'PO2627/03437', soNumber: 'SO2526/01543' }), 'DUPLICATE_PO');
        await expectCode(admin.s.createPurchaseOrder({ ...base, poNumber: `PO-T/${uid()}`, soNumber: `SO-T/${uid()}` }), 'MISSING_FIELD');
        await expectCode(admin.s.createPurchaseOrder({ ...base, poNumber: `PO-T/${uid()}`, soNumber: 'SO2526/01543', part: '' }), 'MISSING_FIELD');
      });
    });

    // =================================================================================
    describe('vendors and logins (C5, decided 29 Dec)', () => {
      it('admin creates a vendor (trimmed, no login yet); name required and unique (case / spaces ignored)', async () => {
        const admin = await login(DEMO.admin);
        const name = `Vendor ${uid()}`;
        const v = await admin.s.createVendor({ name: `  ${name} `, phone: ' +91 1 ', contactPerson: '' });
        expect(v).toMatchObject({ name, phone: '+91 1' });
        expect(v.contactPerson).toBeUndefined();
        expect(v.login).toBeUndefined();
        expect((await admin.s.listVendors()).some((s) => s.vendor.id === v.id)).toBe(true);
        await expectCode(admin.s.createVendor({ name: name.toUpperCase() }), 'DUPLICATE_VENDOR');
        await expectCode(admin.s.createVendor({ name: 'vestal ' }), 'DUPLICATE_VENDOR');
        await expectCode(admin.s.createVendor({ name: '   ' }), 'MISSING_FIELD');
      });

      it('create login: username from the name, password shown once; the vendor logs in and sees only its own jobs', async () => {
        const admin = await login(DEMO.admin);
        const v = await admin.s.createVendor({ name: `Login Test ${uid()}` });
        const cred = await admin.s.createVendorLogin(v.id);
        expect(cred.username).toMatch(/^logintest[a-z0-9]*$/);
        expect(cred.password).toHaveLength(10);
        const seen = await admin.s.getVendor(v.id);
        expect(seen.login).toMatchObject({ username: cred.username });
        expect(JSON.stringify(seen)).not.toContain(cred.password); // never returned again
        await expectCode(admin.s.createVendorLogin(v.id), 'LOGIN_EXISTS');

        const app = env.connect();
        const user = await app.signIn(cred.username.toUpperCase(), cred.password); // username: case ignored
        expect(user).toMatchObject({ role: 'vendor', vendorId: v.id });
        expect(await app.listMyJobs()).toEqual([]);
        await expectCode(app.createVendorLogin(v.id), 'NOT_ALLOWED');
      });

      it('set new password: the old one stops working; NO_LOGIN / NOT_FOUND / vendor not allowed', async () => {
        const admin = await login(DEMO.admin);
        const v = await admin.s.createVendor({ name: `Reset Test ${uid()}` });
        await expectCode(admin.s.resetVendorPassword(v.id), 'NO_LOGIN');
        const first = await admin.s.createVendorLogin(v.id);
        const second = await admin.s.resetVendorPassword(v.id);
        expect(second.username).toBe(first.username);
        expect(second.password).not.toBe(first.password);
        await expectCode(env.connect().signIn(first.username, first.password), 'INVALID_LOGIN');
        await expect(env.connect().signIn(second.username, second.password)).resolves.toMatchObject({ vendorId: v.id });
        await expectCode(admin.s.resetVendorPassword('does-not-exist'), 'NOT_FOUND');
        await expectCode(admin.s.createVendorLogin('does-not-exist'), 'NOT_FOUND');
        const vendor = await login(DEMO.vendor);
        await expectCode(vendor.s.resetVendorPassword(v.id), 'NOT_ALLOWED');
        await expectCode(vendor.s.createVendor({ name: `X ${uid()}` }), 'NOT_ALLOWED');
      });

      it('a second vendor with a similar name gets a different username', async () => {
        const admin = await login(DEMO.admin);
        const id = uid();
        const a = await admin.s.createVendor({ name: `Twin ${id}` });
        const b = await admin.s.createVendor({ name: `Twin-${id}!` }); // different name, same letters
        const ca = await admin.s.createVendorLogin(a.id);
        const cb = await admin.s.createVendorLogin(b.id);
        expect(cb.username).not.toBe(ca.username);
      });
    });

    // =================================================================================
    describe('Excel import (C4)', () => {
      it('creates POs, creates unknown suppliers as vendors, updates existing POs (dispatch date kept), skips bad rows', async () => {
        const { admin, job: existing } = await freshJob();
        const id = uid();
        const result = await admin.importPurchaseOrders([
          { rowNumber: 3, soNumber: `SO-T/${id}`, supplier: `Supplier ${id}`, supplierContact: 'Mr. Test', poNumber: `PO-T/${id}`, poDate: D(), part: '770001 RING', quantity: 5, dispatchDate: d(30) },
          // the dispatch date of an existing PO only changes through date requests – a value in the file is ignored
          { rowNumber: 4, soNumber: existing.salesOrder.soNumber, supplier: 'Vestal', poNumber: existing.poNumber, poDate: D(), part: '990001 TEST PART', quantity: 7, dispatchDate: d(21) },
          { rowNumber: 5, soNumber: `SO-T/${id}`, supplier: `Supplier ${id}`, poNumber: `PO-T/${id}B`, part: '770002 RING', quantity: 5, dispatchDate: d(30) },
          { rowNumber: 6, soNumber: `SO-T/${id}`, supplier: `Supplier ${id}`, poNumber: `PO-T/${id}C`, poDate: D(), part: '770003 RING', quantity: 5 },
        ]);
        expect(result).toMatchObject({ created: 1, updated: 1, skipped: 2, vendorsCreated: 1 });
        expect(result.issues.map((i) => [i.rowNumber, i.code])).toEqual([[5, 'MISSING_FIELD'], [6, 'MISSING_FIELD']]);
        expect(result.issues[1].message).toBe('Row 6: dispatch date missing – row will be skipped.');
        const jobs = await admin.listAllJobs();
        const created = byPo(jobs, `PO-T/${id}`);
        expect(created).toMatchObject({ status: 'new', vendorName: `Supplier ${id}`, quantity: 5 });
        expect(created.stages).toHaveLength(13);
        expect(byPo(jobs, existing.poNumber)).toMatchObject({ quantity: 7, part: '990001 TEST PART', dispatchDate: existing.dispatchDate });
        const newVendor = (await admin.listVendors()).find((v) => v.vendor.name === `Supplier ${id}`);
        expect(newVendor?.vendor.contactPerson).toBe('Mr. Test');
        // the result names the created vendors (C4 "new vendor – no login yet", 29 Dec); they start without login
        expect(result.newVendors).toEqual([{ id: newVendor!.vendor.id, name: `Supplier ${id}` }]);
        expect(newVendor?.vendor.login).toBeUndefined();
      });

      it('an SO with two different suppliers is rejected (SO_VENDOR_MISMATCH)', async () => {
        const { s } = await login(DEMO.admin);
        const result = await s.importPurchaseOrders([
          { rowNumber: 2, soNumber: 'SO2526/01543', supplier: 'Precision Tools', poNumber: `PO-T/${uid()}`, poDate: D(), part: '1 X', quantity: 1, dispatchDate: d(10) },
        ]);
        expect(result).toMatchObject({ created: 0, skipped: 1 });
        expect(result.issues[0].code).toBe('SO_VENDOR_MISMATCH');
      });

      it('an existing PO under another SO is skipped (NOT_ALLOWED, 29 Dec); a dispatch date > 2 years away too (INVALID_DATE)', async () => {
        const { s } = await login(DEMO.admin);
        const before = byPo(await s.listAllJobs(), 'PO2627/03437');
        const result = await s.importPurchaseOrders([
          { rowNumber: 2, soNumber: 'SO2526/01555', supplier: 'Vestal', poNumber: 'PO2627/03437', poDate: D(), part: 'MOVED', quantity: 9 },
          { rowNumber: 3, soNumber: `SO-T/${uid()}`, supplier: 'Vestal', poNumber: `PO-T/${uid()}`, poDate: D(), part: '1 X', quantity: 1, dispatchDate: d(800) },
        ]);
        expect(result).toMatchObject({ created: 0, updated: 0, skipped: 2 });
        expect(result.issues.map((i) => i.code)).toEqual(['NOT_ALLOWED', 'INVALID_DATE']);
        expect(byPo(await s.listAllJobs(), 'PO2627/03437')).toMatchObject({ part: before.part, quantity: before.quantity });
      });

      it('every import is recorded for the whole team ("Recent imports"), newest first; vendors cannot see or import', async () => {
        const admin = await login(DEMO.admin);
        const id = uid();
        await admin.s.importPurchaseOrders([
          { rowNumber: 3, soNumber: `SO-T/${id}`, supplier: 'Vestal', poNumber: `PO-T/${id}`, poDate: D(), part: '1 X', quantity: 1, dispatchDate: d(10) },
          { rowNumber: 4, soNumber: `SO-T/${id}`, supplier: 'Vestal', poNumber: `PO-T/${id}` },
        ], { fileName: `First_${id}.xlsx` });
        await new Promise((r) => setTimeout(r, 5));
        await admin.s.importPurchaseOrders([], {});
        const colleague = await login(DEMO.admin);
        const list = await colleague.s.listImports(2);
        expect(list.map((r) => r.fileName)).toEqual(['Excel import', `First_${id}.xlsx`]);
        expect(list[1]).toMatchObject({ rowCount: 2, created: 1, updated: 0, skipped: 1, vendorsCreated: 0, importedBy: admin.user.name });
        const vendor = await login(DEMO.vendor);
        await expectCode(vendor.s.listImports(), 'NOT_ALLOWED');
        await expectCode(vendor.s.importPurchaseOrders([]), 'NOT_ALLOWED');
      });
    });

    // =================================================================================
    describe('reviewed state (C1 "Not reviewed", C2 opens = reviewed)', () => {
      const tick = () => new Promise((r) => setTimeout(r, 5)); // timestamps must differ

      it('demo data: 03437 (photo D−1) and 03401 (date request D) are not reviewed', async () => {
        const { s } = await login(DEMO.admin);
        const jobs = await s.listAllJobs();
        expect(sortedPos(jobs.filter(hasUnreviewedUpdate))).toEqual(['PO2627/03401', 'PO2627/03437']);
      });

      it('opening 03401 reviews it at any time of day (its request is seeded for D 07:55, maybe later than now)', async () => {
        const { s } = await login(DEMO.admin);
        const job = byPo(await s.listAllJobs(), 'PO2627/03401');
        await s.markJobReviewed(job.id);
        expect(hasUnreviewedUpdate(await s.getJob(job.id))).toBe(false);
      });

      it('vendor action → not reviewed; admin opens → reviewed for the whole team; next vendor action → not reviewed again', async () => {
        const { admin, vendor, job } = await freshJob();
        expect(hasUnreviewedUpdate(await admin.getJob(job.id))).toBe(false); // vendor did nothing yet
        await vendor.acceptJob(job.id);
        expect(hasUnreviewedUpdate(await admin.getJob(job.id))).toBe(true);
        await tick();
        await admin.markJobReviewed(job.id);
        const colleague = await login(DEMO.admin);
        expect(hasUnreviewedUpdate(await colleague.s.getJob(job.id))).toBe(false);
        expect((await colleague.s.listAllJobs()).find((j) => j.id === job.id)?.reviewedAt).toBeTruthy();
        await tick();
        await vendor.startStage(job.stages[0].id);
        expect(hasUnreviewedUpdate(await admin.getJob(job.id))).toBe(true);
      });

      it('C2 history of 03437: stage events carry the stage name; photo of D−1 is new since the review D−1 12:00', async () => {
        const { s } = await login(DEMO.admin);
        const job = await s.getJob(byPo(await s.listAllJobs(), 'PO2627/03437').id);
        const events = await s.listActivity({ jobId: job.id });
        expect(events.find((e) => e.type === 'progress_update')?.stageName).toBe('Bending');
        const history = poHistory(job, events);
        expect(history.filter((i) => i.kind === 'stage_completed').map((i) => i.stageName))
          .toEqual(['Laser Cutting', 'Heat Treatment', 'Pre Machining', 'RM (raw material)']);
        const fresh = history.filter((i) => isNewSinceReview(i, job.reviewedAt));
        expect(fresh.map((i) => i.title)).toEqual(['Progress photo · Bending']);
      });

      it('a stage started live is logged with its stage name', async () => {
        const { admin, vendor, job } = await freshJob({ accept: true });
        await vendor.startStage(job.stages[0].id);
        const events = await admin.listActivity({ jobId: job.id, types: ['stage_started'] });
        expect(events[0].stageName).toBe(job.stages[0].name);
      });

      it('vendors cannot mark reviewed and never see reviewedAt', async () => {
        const { admin, vendor, job } = await freshJob({ accept: true });
        await admin.markJobReviewed(job.id);
        await expectCode(vendor.markJobReviewed(job.id), 'NOT_ALLOWED');
        expect((await vendor.getJob(job.id)).reviewedAt).toBeUndefined();
        await expectCode(admin.markJobReviewed('does-not-exist'), 'NOT_FOUND');
      });
    });

    // =================================================================================
    describe('escalation and live updates', () => {
      it('escalate logs an "escalated" activity', async () => {
        const { admin, job } = await freshJob({ accept: true });
        await admin.escalateJob(job.id, 'Called twice, no answer');
        const events = await admin.listActivity({ jobId: job.id, types: ['escalated'] });
        expect(events).toHaveLength(1);
        expect(events[0].text).toContain('Called twice, no answer');
      });

      it('a double click logs one escalation: a repeat within 3 s is ignored without an error (bug report #2)', async () => {
        const { admin, job } = await freshJob({ accept: true });
        await Promise.all([admin.escalateJob(job.id, 'first'), admin.escalateJob(job.id, 'second')]);
        await admin.escalateJob(job.id, 'third');
        const events = await admin.listActivity({ jobId: job.id, types: ['escalated'] });
        expect(events).toHaveLength(1);
      });

      it('onDataChanged fires in another session when data changes; unsubscribe stops it', async () => {
        const { admin, vendor, job } = await freshJob();
        let calls = 0;
        const off = admin.onDataChanged(() => calls++);
        await vendor.acceptJob(job.id);
        await waitFor(() => calls > 0);
        off();
        const before = calls;
        await vendor.startStage(job.stages[0].id);
        await new Promise((r) => setTimeout(r, 300));
        expect(calls).toBe(before);
      });
    });
  });
}
