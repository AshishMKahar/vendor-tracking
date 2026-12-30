/**
 * Unit tests for src/data/interface/rules.ts (Phase 1).
 * "Today" is fixed to the demo day D = Tue 08 Dec 2026 (the day all Figma screens show).
 */
import {
  adminActionFor, adminActionItems, assertCanAddProgressUpdate, assertCanComplete, assertCanDecide, assertCanStart,
  assertCanWithdraw, assertValidProof, attentionLabel, canRequestDateChange, recentDateRequestAnswer, canStart, completedCount,
  computeHealth, computeVendorPerformance, currentStage, daysLate, daysUntilDispatch, dispatchDelayDays,
  earliestStartDate, filterNeedsAttention, groupBySalesOrder, isAwaitingUpdate, matchesOverviewFilter, matchesSearch,
  hideUntil, isActionHidden, isRepeatedEscalation, splitHiddenAlerts, isOpenedAnswer, alertsBadgeCount, needsAdminAction, splitHiddenActions, needsVendorAttention, newVendorsInImport, nextStageAfter, overviewCounts, reminderDates, summarizeImport,
  surfaceFinishDeadline, surfaceFinishReached, validateCreatePurchaseOrder, validateCreateVendor, validateDateRequest,
  validateImportRows, generatePassword, vendorLoginCounts, vendorUsername, worstHealth,
} from '../interface/rules';
import { DateRequest, ImportRow, Job, SalesOrderRef, STAGE_NAMES } from '../interface/types';
import { isISODate, setTodayOverride, todayISO } from '../../utils/dates';
import { D, d, expectCode, makeJob, pendingRequest, photo, video } from './helpers/makeJob';

const stage = (job: Job, position: number) => job.stages[position - 1];
const so = (soNumber: string, vendorId = 'v-vestal', vendorName = 'Vestal'): SalesOrderRef => ({
  id: `so-${soNumber}`, soNumber, vendorId, vendorName,
});

// =====================================================================================
describe('stages', () => {
  it('every job has the 13 fixed stages in order', () => {
    const job = makeJob();
    expect(job.stages.map((s) => s.name)).toEqual([...STAGE_NAMES]);
    expect(job.stages.map((s) => s.position)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  });

  it('currentStage = running stage, else first not started, else none', () => {
    expect(currentStage(makeJob({ completed: 4, running: true }).stages)?.name).toBe('Bending');
    expect(currentStage(makeJob({ completed: 4 }).stages)?.name).toBe('Bending');
    expect(currentStage(makeJob().stages)?.name).toBe('RM (raw material)');
    expect(currentStage(makeJob({ completed: 13 }).stages)).toBeUndefined();
  });

  it('nextStageAfter and completedCount', () => {
    const job = makeJob({ completed: 4, running: true });
    expect(nextStageAfter(job.stages, stage(job, 5))?.name).toBe('Fitting');
    expect(nextStageAfter(job.stages, stage(job, 13))).toBeUndefined();
    expect(completedCount(job.stages)).toBe(4);
  });
});

// =====================================================================================
describe('start a stage (assertCanStart / canStart)', () => {
  it('first stage of an accepted job can start today', () => {
    const job = makeJob({ status: 'accepted' });
    expect(() => assertCanStart(job, stage(job, 1), undefined, D)).not.toThrow();
    expect(canStart(job, stage(job, 1), D)).toBe(true);
  });

  it('not accepted yet → JOB_NOT_ACCEPTED', () => {
    const job = makeJob({ status: 'new' });
    expectCode(() => assertCanStart(job, stage(job, 1), undefined, D), 'JOB_NOT_ACCEPTED');
    expect(canStart(job, stage(job, 1), D)).toBe(false);
  });

  it('running or completed stage → STAGE_ALREADY_STARTED', () => {
    const job = makeJob({ completed: 4, running: true });
    expectCode(() => assertCanStart(job, stage(job, 5), undefined, D), 'STAGE_ALREADY_STARTED');
    expectCode(() => assertCanStart(job, stage(job, 2), undefined, D), 'STAGE_ALREADY_STARTED');
  });

  it('another stage running → STAGE_OUT_OF_ORDER', () => {
    const job = makeJob({ completed: 4, running: true });
    expectCode(() => assertCanStart(job, stage(job, 6), undefined, D), 'STAGE_OUT_OF_ORDER');
  });

  it('earlier stage not completed (skipping) → STAGE_OUT_OF_ORDER', () => {
    const job = makeJob({ completed: 4 });
    expect(canStart(job, stage(job, 5), D)).toBe(true);
    expectCode(() => assertCanStart(job, stage(job, 6), undefined, D), 'STAGE_OUT_OF_ORDER');
    expectCode(() => assertCanStart(job, stage(job, 13), undefined, D), 'STAGE_OUT_OF_ORDER');
  });

  it('SOP may be backdated (assumption Q1), but not before the previous EOP', () => {
    const job = makeJob({ completed: 4, lastCompletedEnd: d(-3) });
    expect(earliestStartDate(job, stage(job, 5))).toBe(d(-3));
    expect(() => assertCanStart(job, stage(job, 5), d(-1), D)).not.toThrow(); // yesterday
    expect(() => assertCanStart(job, stage(job, 5), d(-3), D)).not.toThrow(); // same day as previous EOP
    expectCode(() => assertCanStart(job, stage(job, 5), d(-4), D), 'INVALID_DATE'); // before previous EOP
  });

  it('RM (stage 1): SOP not before the day the job was accepted (decided 22 Dec)', () => {
    const acceptedYesterday = makeJob({ status: 'accepted', acceptedAt: `${d(-1)}T15:30:00` });
    expect(earliestStartDate(acceptedYesterday, stage(acceptedYesterday, 1))).toBe(d(-1));
    expect(() => assertCanStart(acceptedYesterday, stage(acceptedYesterday, 1), d(-1), D)).not.toThrow();
    expect(() => assertCanStart(acceptedYesterday, stage(acceptedYesterday, 1), D, D)).not.toThrow();
    expectCode(() => assertCanStart(acceptedYesterday, stage(acceptedYesterday, 1), d(-2), D), 'INVALID_DATE');

    const acceptedToday = makeJob({ status: 'accepted', acceptedAt: `${D}T09:00:00` });
    expect(() => assertCanStart(acceptedToday, stage(acceptedToday, 1), D, D)).not.toThrow();
    expectCode(() => assertCanStart(acceptedToday, stage(acceptedToday, 1), d(-1), D), 'INVALID_DATE');
  });

  it('SOP in the future or not a date → INVALID_DATE', () => {
    const job = makeJob({ completed: 4 });
    expectCode(() => assertCanStart(job, stage(job, 5), d(1), D), 'INVALID_DATE');
    expectCode(() => assertCanStart(job, stage(job, 5), '2026-12-32', D), 'INVALID_DATE');
  });

  it('stage of another job → NOT_FOUND', () => {
    const job = makeJob();
    const other = makeJob();
    expectCode(() => assertCanStart(job, stage(other, 1), undefined, D), 'NOT_FOUND');
  });
});

// =====================================================================================
describe('proof and completing a stage', () => {
  it('one photo or one video up to 10 s is valid', () => {
    expect(() => assertValidProof(photo())).not.toThrow();
    expect(() => assertValidProof(video(10))).not.toThrow();
    expect(() => assertValidProof(video(3.5))).not.toThrow();
  });

  it('no proof → PROOF_MISSING', () => {
    expectCode(() => assertValidProof(undefined), 'PROOF_MISSING');
    expectCode(() => assertValidProof(null), 'PROOF_MISSING');
    expectCode(() => assertValidProof(photo({ uri: '' })), 'PROOF_MISSING');
  });

  it('video longer than 10 s or wrong file type → PROOF_INVALID', () => {
    expectCode(() => assertValidProof(video(10.5)), 'PROOF_INVALID');
    expectCode(() => assertValidProof(video(11)), 'PROOF_INVALID');
    expectCode(() => assertValidProof(photo({ mimeType: 'video/mp4' })), 'PROOF_INVALID');
    expectCode(() => assertValidProof(video(5, { mimeType: 'image/jpeg' })), 'PROOF_INVALID');
  });

  it('only the running stage can be completed', () => {
    const job = makeJob({ completed: 4, running: true });
    expect(() => assertCanComplete(job, stage(job, 5), photo())).not.toThrow();
    expectCode(() => assertCanComplete(job, stage(job, 6), photo()), 'STAGE_NOT_RUNNING');
    expectCode(() => assertCanComplete(job, stage(job, 4), photo()), 'STAGE_NOT_RUNNING');
  });

  it('completing without proof → PROOF_MISSING', () => {
    const job = makeJob({ completed: 4, running: true });
    expectCode(() => assertCanComplete(job, stage(job, 5), undefined), 'PROOF_MISSING');
  });

  it('progress update: only on the running stage, proof required (assumption Q4)', () => {
    const job = makeJob({ completed: 4, running: true });
    expect(() => assertCanAddProgressUpdate(job, stage(job, 5), video(8))).not.toThrow();
    expectCode(() => assertCanAddProgressUpdate(job, stage(job, 5), undefined), 'PROOF_MISSING');
    expectCode(() => assertCanAddProgressUpdate(job, stage(job, 6), photo()), 'STAGE_NOT_RUNNING');
  });
});

// =====================================================================================
describe('health (status of a PO)', () => {
  it('done when Dispatch is completed', () => {
    expect(computeHealth(makeJob({ completed: 13, dispatchDate: d(-4) }), D)).toBe('done');
  });

  it('new when not accepted, unless it is already late or at risk', () => {
    expect(computeHealth(makeJob({ status: 'new', dispatchDate: d(14) }), D)).toBe('new');
    expect(computeHealth(makeJob({ status: 'new', dispatchDate: d(3) }), D)).toBe('at_risk');
    expect(computeHealth(makeJob({ status: 'new', dispatchDate: d(-1) }), D)).toBe('late');
  });

  it('late only AFTER the dispatch date', () => {
    expect(computeHealth(makeJob({ completed: 7, running: true, dispatchDate: d(-1) }), D)).toBe('late');
    // dispatch date = today, Surface Finish already reached → not late, not at risk
    expect(computeHealth(makeJob({ completed: 11, running: true, dispatchDate: D }), D)).toBe('on_track');
  });

  it('late wins over at risk', () => {
    expect(computeHealth(makeJob({ completed: 2, running: true, dispatchDate: d(-3) }), D)).toBe('late');
  });

  it('at risk: exactly dispatch − 5 days and Surface Finish not reached', () => {
    // dispatch D+5 → deadline = today → at risk
    expect(computeHealth(makeJob({ completed: 2, running: true, dispatchDate: d(5) }), D)).toBe('at_risk');
    // dispatch D+6 → deadline tomorrow → still on track
    expect(computeHealth(makeJob({ completed: 2, running: true, dispatchDate: d(6) }), D)).toBe('on_track');
    // dispatch date = today and Surface Finish not reached → at risk (not late yet)
    expect(computeHealth(makeJob({ completed: 9, running: true, dispatchDate: D }), D)).toBe('at_risk');
  });

  it('Surface Finish started counts as reached (assumption Q2)', () => {
    const sfRunning = makeJob({ completed: 10, running: true, dispatchDate: d(3) });
    expect(surfaceFinishReached(sfRunning)).toBe(true);
    expect(computeHealth(sfRunning, D)).toBe('on_track');
    const sfDone = makeJob({ completed: 11, dispatchDate: d(3) });
    expect(computeHealth(sfDone, D)).toBe('on_track');
    const sfNotStarted = makeJob({ completed: 10, dispatchDate: d(3) });
    expect(surfaceFinishReached(sfNotStarted)).toBe(false);
    expect(computeHealth(sfNotStarted, D)).toBe('at_risk');
  });

  it('accepted job without started stage follows the same rules', () => {
    expect(computeHealth(makeJob({ status: 'accepted', dispatchDate: d(14) }), D)).toBe('on_track');
    expect(computeHealth(makeJob({ status: 'accepted', dispatchDate: d(2) }), D)).toBe('at_risk');
  });

  it('days until dispatch, days late, deadlines and reminder dates', () => {
    const job = makeJob({ completed: 4, running: true, dispatchDate: d(10) });
    expect(daysUntilDispatch(job, D)).toBe(10);
    expect(daysLate(job, D)).toBe(0);
    expect(surfaceFinishDeadline(job)).toBe(d(5));
    expect(reminderDates(job)).toEqual([d(0), d(5)]);
    const late = makeJob({ completed: 7, running: true, dispatchDate: d(-3) });
    expect(daysUntilDispatch(late, D)).toBe(-3);
    expect(daysLate(late, D)).toBe(3);
    expect(daysLate(makeJob({ completed: 13, dispatchDate: d(-3) }), D)).toBe(0);
  });

  it('dispatch delay of completed jobs', () => {
    expect(dispatchDelayDays(makeJob({ completed: 13, lastCompletedEnd: d(-2), dispatchDate: d(-4) }))).toBe(2);
    expect(dispatchDelayDays(makeJob({ completed: 13, lastCompletedEnd: d(-9), dispatchDate: d(-8) }))).toBe(0);
    expect(dispatchDelayDays(makeJob({ completed: 12 }))).toBeUndefined();
  });
});

// =====================================================================================
describe('needs attention (vendor) / needs action (admin)', () => {
  const late = makeJob({ completed: 7, running: true, dispatchDate: d(-1) });
  const atRisk = makeJob({ completed: 2, running: true, dispatchDate: d(3) });
  const fresh = makeJob({ status: 'new', dispatchDate: d(14) });
  const onTrack = makeJob({ completed: 4, running: true, dispatchDate: d(10) });
  const withRequest = { ...onTrack, id: 'with-req', pendingDateRequest: pendingRequest(onTrack, d(13)) };
  const done = makeJob({ completed: 13, dispatchDate: d(-8) });

  it('vendor: late, at risk and new need attention', () => {
    expect([late, atRisk, fresh, onTrack, withRequest, done].map((j) => needsVendorAttention(j, D)))
      .toEqual([true, true, true, false, false, false]);
  });

  it('admin: late, at risk and pending date requests need action (new does not)', () => {
    expect([late, atRisk, fresh, onTrack, withRequest, done].map((j) => needsAdminAction(j, D)))
      .toEqual([true, true, false, false, true, false]);
  });

  it('attention labels and "what to do" texts (V2)', () => {
    expect(attentionLabel(late, D)).toEqual({ label: 'LATE · 1 DAY', tone: 'red', todo: 'Dispatch was 07 Dec – update or change date' });
    expect(attentionLabel(makeJob({ completed: 7, running: true, dispatchDate: d(-3) }), D)?.label).toBe('LATE · 3 DAYS');
    expect(attentionLabel(atRisk, D)).toEqual({ label: 'AT RISK', tone: 'amber', todo: 'Dispatch 11 Dec – Surface Finish is overdue' });
    expect(attentionLabel(makeJob({ completed: 2, running: true, dispatchDate: d(5) }), D)?.todo)
      .toBe('Dispatch 13 Dec – Surface Finish is due today');
    expect(attentionLabel(fresh, D)).toMatchObject({ label: 'ACCEPT TODAY', tone: 'blue' });
    expect(attentionLabel(onTrack, D)).toBeNull();
  });

  it('admin action items: texts and order late → date request → at risk (C1)', () => {
    const items = adminActionItems([withRequest, atRisk, onTrack, late, fresh, done], D);
    expect(items.map((i) => i.kind)).toEqual(['late', 'date_request', 'at_risk']);
    expect(items[0].text).toBe('Dispatch date 07 Dec passed – Turning (8/13) still running');
    expect(items[1]).toMatchObject({ label: 'DATE REQUEST', tone: 'purple', text: 'Asks to move dispatch 18 Dec → 21 Dec · supplier / material delay' });
    expect(items[2].text).toBe('Dispatch in 3 days, Surface Finish not reached yet');
  });

  it('a late PO with a pending request shows one item: the date request', () => {
    const lateWithRequest = { ...late, pendingDateRequest: pendingRequest(late, d(2)) };
    expect(adminActionFor(lateWithRequest, D)?.kind).toBe('date_request');
  });

  it('awaiting update after 3 days without vendor activity (assumption Q7)', () => {
    expect(isAwaitingUpdate(makeJob({ running: true, runningSince: d(-3), acceptedAt: `${d(-4)}T09:00:00` }), D)).toBe(true);
    expect(isAwaitingUpdate(makeJob({ running: true, runningSince: d(-2), acceptedAt: `${d(-4)}T09:00:00` }), D)).toBe(false);
    expect(isAwaitingUpdate(makeJob({ running: true, runningSince: d(-5), lastUpdateAt: `${d(-1)}T16:10:00` }), D)).toBe(false);
    expect(isAwaitingUpdate(makeJob({ status: 'new' }), D)).toBe(false);
    expect(isAwaitingUpdate(makeJob({ completed: 13 }), D)).toBe(false);
  });
});

// =====================================================================================
describe('sales order grouping (V2 / V2b / C1b)', () => {
  // Same situation as the V2 screen on day D.
  const s1555 = so('SO2526/01555');
  const s1543 = so('SO2526/01543');
  const s1571 = so('SO2526/01571');
  const p3498 = makeJob({ poNumber: 'PO2627/03498', salesOrder: s1555, completed: 7, running: true, dispatchDate: d(-1) });
  const p3420 = makeJob({ poNumber: 'PO2627/03420', salesOrder: s1555, completed: 13, lastCompletedEnd: d(-2), dispatchDate: d(-4) });
  const p3415 = makeJob({ poNumber: 'PO2627/03415', salesOrder: s1555, completed: 13, lastCompletedEnd: d(-9), dispatchDate: d(-8) });
  const p3512 = makeJob({ poNumber: 'PO2627/03512', salesOrder: s1543, completed: 2, running: true, dispatchDate: d(3) });
  const p3437 = makeJob({ poNumber: 'PO2627/03437', salesOrder: s1543, completed: 4, running: true, dispatchDate: d(10) });
  const p3409 = makeJob({ poNumber: 'PO2627/03409', salesOrder: s1543, completed: 13, lastCompletedEnd: d(-8), dispatchDate: d(-8) });
  const p3530 = makeJob({ poNumber: 'PO2627/03530', salesOrder: s1571, status: 'new', dispatchDate: d(14) });
  const all = [p3437, p3409, p3530, p3415, p3512, p3420, p3498];

  it('worst status: late > at risk > new > on track > done', () => {
    expect(worstHealth([p3437, p3512, p3530], D)).toBe('at_risk');
    expect(worstHealth([p3437, p3530], D)).toBe('new');
    expect(worstHealth([p3409, p3437], D)).toBe('on_track');
    expect(worstHealth([p3409], D)).toBe('done');
    expect(worstHealth([], D)).toBe('done');
  });

  it('groups by SO, worst SO first, attention POs first inside the SO', () => {
    const groups = groupBySalesOrder(all, D);
    expect(groups.map((g) => g.salesOrder.soNumber)).toEqual(['SO2526/01555', 'SO2526/01543', 'SO2526/01571']);
    const g1543 = groups[1];
    expect(g1543.jobs.map((j) => j.poNumber)).toEqual(['PO2627/03512', 'PO2627/03437']);
    expect(g1543.completedJobs.map((j) => j.poNumber)).toEqual(['PO2627/03409']);
    expect(g1543.attentionCount).toBe(1);
    expect(g1543.worstHealth).toBe('at_risk');
    expect(g1543.progress).toEqual({ done: 1, total: 3 });
    expect(g1543.stageProgress).toEqual({ done: 2 + 4 + 13, total: 39 });
    expect(g1543.latestDispatchDate).toBe(d(10));
    expect(g1543.blockingJob?.poNumber).toBe('PO2627/03512');
    expect(groups[0].completedJobs).toHaveLength(2);
    expect(groups.map((g) => g.attentionCount)).toEqual([1, 1, 1]);
  });

  it('counts pending date requests per SO', () => {
    const withReq = { ...p3437, pendingDateRequest: pendingRequest(p3437) };
    const g = groupBySalesOrder([withReq, p3512, p3409], D)[0];
    expect(g.pendingRequestCount).toBe(1);
  });

  it('"Needs attention" filter keeps only attention POs and counts the hidden ones (V2b)', () => {
    const filtered = filterNeedsAttention(groupBySalesOrder(all, D), D);
    expect(filtered.map((g) => g.jobs.map((j) => j.poNumber))).toEqual([['PO2627/03498'], ['PO2627/03512'], ['PO2627/03530']]);
    expect(filtered.map((g) => g.hiddenCount)).toEqual([2, 2, 0]);
  });

  it('SOs without attention disappear from the filter', () => {
    const filtered = filterNeedsAttention(groupBySalesOrder([p3437, p3409], D), D);
    expect(filtered).toEqual([]);
  });
});

// =====================================================================================
describe('dispatch date requests', () => {
  const job = makeJob({ completed: 4, running: true, dispatchDate: d(10) });
  const input = (requestedDate: string, reason: DateRequest['reason'] = 'supplier_material_delay') => ({ jobId: job.id, requestedDate, reason });

  it('a later or earlier date (today or later) is valid', () => {
    expect(() => validateDateRequest(job, input(d(13)), D)).not.toThrow();
    expect(() => validateDateRequest(job, input(d(5)), D)).not.toThrow();
    expect(() => validateDateRequest(job, input(D), D)).not.toThrow();
    expect(canRequestDateChange(job)).toBe(true);
  });

  it('past, unchanged or invalid date → INVALID_DATE', () => {
    expectCode(() => validateDateRequest(job, input(d(-1)), D), 'INVALID_DATE');
    expectCode(() => validateDateRequest(job, input(d(10)), D), 'INVALID_DATE');
    expectCode(() => validateDateRequest(job, input('2026-13-01'), D), 'INVALID_DATE');
  });

  it('second open request → REQUEST_ALREADY_OPEN (assumption Q5)', () => {
    const pending = { ...job, pendingDateRequest: pendingRequest(job) };
    expectCode(() => validateDateRequest(pending, input(d(14)), D), 'REQUEST_ALREADY_OPEN');
    expect(canRequestDateChange(pending)).toBe(false);
  });

  it('the answer to the latest request stays on the job screen for 7 days (29 Dec)', () => {
    const decided = (status: 'approved' | 'rejected' | 'withdrawn', daysAgo: number) =>
      pendingRequest(job, d(10), { status, decidedAt: `${d(-daysAgo)}T14:30:00`, decisionComment: 'Please keep the date' });
    expect(recentDateRequestAnswer(decided('rejected', 2), D)?.status).toBe('rejected');
    expect(recentDateRequestAnswer(decided('approved', 7), D)?.status).toBe('approved');
    expect(recentDateRequestAnswer(decided('rejected', 8), D)).toBeUndefined(); // older than a week
    expect(recentDateRequestAnswer(decided('withdrawn', 1), D)).toBeUndefined(); // the newest one was withdrawn
    expect(recentDateRequestAnswer(pendingRequest(job), D)).toBeUndefined(); // pending → purple row
    expect(recentDateRequestAnswer(undefined, D)).toBeUndefined();
  });

  it('job not accepted yet → JOB_NOT_ACCEPTED (decided 22 Dec: accept first)', () => {
    const fresh = makeJob({ status: 'new', dispatchDate: d(14) });
    expectCode(() => validateDateRequest(fresh, { jobId: fresh.id, requestedDate: d(20), reason: 'other' }, D), 'JOB_NOT_ACCEPTED');
    expect(canRequestDateChange(fresh)).toBe(false);
    const accepted = makeJob({ status: 'accepted', dispatchDate: d(14) });
    expect(canRequestDateChange(accepted)).toBe(true);
  });

  it('completed job → NOT_ALLOWED; missing reason → MISSING_FIELD', () => {
    const done = makeJob({ completed: 13 });
    expectCode(() => validateDateRequest(done, { jobId: done.id, requestedDate: d(3), reason: 'other' }, D), 'NOT_ALLOWED');
    expect(canRequestDateChange(done)).toBe(false);
    expectCode(() => validateDateRequest(job, input(d(13), '' as DateRequest['reason']), D), 'MISSING_FIELD');
  });

  it('withdraw only pending requests', () => {
    expect(() => assertCanWithdraw(pendingRequest(job))).not.toThrow();
    expectCode(() => assertCanWithdraw(pendingRequest(job, d(13), { status: 'approved' })), 'REQUEST_NOT_PENDING');
    expectCode(() => assertCanWithdraw(pendingRequest(job, d(13), { status: 'withdrawn' })), 'REQUEST_NOT_PENDING');
  });

  it('decide: only pending; reject needs a comment', () => {
    const req = pendingRequest(job);
    expect(() => assertCanDecide(req, 'approve')).not.toThrow();
    expect(() => assertCanDecide(req, 'reject', 'Please call us.')).not.toThrow();
    expectCode(() => assertCanDecide(req, 'reject'), 'COMMENT_REQUIRED');
    expectCode(() => assertCanDecide(req, 'reject', '   '), 'COMMENT_REQUIRED');
    expectCode(() => assertCanDecide({ ...req, status: 'rejected' }, 'approve'), 'REQUEST_NOT_PENDING');
  });
});

// =====================================================================================
describe('new purchase order (C7)', () => {
  const existing = [so('SO2526/01543', 'v-vestal', 'Vestal')];
  const pos = ['PO2627/03437'];
  const base = { poNumber: 'PO2627/03600', soNumber: 'SO2526/01543', part: '880116 PLATE', quantity: 3, poDate: D, dispatchDate: d(20) };

  it('existing SO → vendor taken from the SO', () => {
    expect(validateCreatePurchaseOrder(base, existing, pos)).toEqual({ vendorId: 'v-vestal', existingSalesOrder: existing[0] });
    expect(validateCreatePurchaseOrder({ ...base, vendorId: 'v-vestal' }, existing, pos).vendorId).toBe('v-vestal');
  });

  it('existing SO with another vendor → SO_VENDOR_MISMATCH', () => {
    expectCode(() => validateCreatePurchaseOrder({ ...base, vendorId: 'v-precision' }, existing, pos), 'SO_VENDOR_MISMATCH');
  });

  it('new SO needs a vendor', () => {
    const newSo = { ...base, soNumber: 'SO2526/01600' };
    expectCode(() => validateCreatePurchaseOrder(newSo, existing, pos), 'MISSING_FIELD');
    expect(validateCreatePurchaseOrder({ ...newSo, vendorId: 'v-precision' }, existing, pos)).toEqual({ vendorId: 'v-precision' });
  });

  it('duplicate PO number (case and spaces ignored) → DUPLICATE_PO', () => {
    expectCode(() => validateCreatePurchaseOrder({ ...base, poNumber: ' po2627/03437 ' }, existing, pos), 'DUPLICATE_PO');
  });

  it('missing fields / bad quantity → MISSING_FIELD; bad dates → INVALID_DATE', () => {
    expectCode(() => validateCreatePurchaseOrder({ ...base, part: ' ' }, existing, pos), 'MISSING_FIELD');
    expectCode(() => validateCreatePurchaseOrder({ ...base, quantity: 0 }, existing, pos), 'MISSING_FIELD');
    expectCode(() => validateCreatePurchaseOrder({ ...base, quantity: 1.5 }, existing, pos), 'MISSING_FIELD');
    expectCode(() => validateCreatePurchaseOrder({ ...base, dispatchDate: '' }, existing, pos), 'MISSING_FIELD');
    expectCode(() => validateCreatePurchaseOrder({ ...base, dispatchDate: '18.12.2026' }, existing, pos), 'INVALID_DATE');
    expectCode(() => validateCreatePurchaseOrder({ ...base, dispatchDate: d(-1) }, existing, pos), 'INVALID_DATE');
  });
});

// =====================================================================================
describe('Excel import validation (C4)', () => {
  const existing = [so('SO2526/01543', 'v-vestal', 'Vestal')];
  const pos = ['PO2627/03437'];
  const row = (rowNumber: number, o: Partial<ImportRow> = {}): ImportRow => ({
    rowNumber, soNumber: 'SO2526/01543', supplier: 'Vestal', poNumber: `PO2627/0${3600 + rowNumber}`,
    poDate: D, part: '880116 PLATE', quantity: 2, dispatchDate: d(20), ...o,
  });

  it('valid rows have no issues; an existing PO is an update, not an error', () => {
    const rows = [row(3), row(4, { poNumber: 'PO2627/03437' })];
    expect(validateImportRows(rows, existing, pos)).toEqual([]);
    expect(summarizeImport(rows, [], pos, ['Vestal'])).toEqual({ newPos: 1, updated: 1, withErrors: 0, newVendors: [] });
  });

  it('missing PO date → skipped with the message from the design', () => {
    expect(validateImportRows([row(17, { poDate: undefined })], existing, pos)).toEqual([
      { rowNumber: 17, code: 'MISSING_FIELD', field: 'poDate', message: 'Row 17: PO date missing – row will be skipped.' },
    ]);
  });

  it('SO with two different suppliers in the file → SO_VENDOR_MISMATCH', () => {
    const rows = [row(22, { soNumber: 'SO2526/01560', supplier: 'Vestal' }), row(23, { soNumber: 'SO2526/01560', supplier: 'Precision Tools' })];
    expect(validateImportRows(rows, existing, pos)).toEqual([
      {
        rowNumber: 23, code: 'SO_VENDOR_MISMATCH', field: 'supplier',
        message: 'Row 23: SO2526/01560 lists two different suppliers – all POs of one SO must go to the same vendor.',
      },
    ]);
  });

  it('existing SO but another supplier → SO_VENDOR_MISMATCH; supplier spelling (case) is ignored', () => {
    expect(validateImportRows([row(5, { supplier: 'Precision Tools' })], existing, pos)[0].code).toBe('SO_VENDOR_MISMATCH');
    expect(validateImportRows([row(5, { supplier: ' VESTAL ' })], existing, pos)).toEqual([]);
  });

  it('same PO twice in the file → DUPLICATE_PO on the second row', () => {
    const issues = validateImportRows([row(6, { poNumber: 'PO2627/03700' }), row(7, { poNumber: 'po2627/03700' })], existing, pos);
    expect(issues.map((i) => [i.rowNumber, i.code])).toEqual([[7, 'DUPLICATE_PO']]);
  });

  it('other missing / invalid fields', () => {
    const issues = validateImportRows(
      [row(8, { poNumber: '' }), row(9, { quantity: undefined }), row(10, { dispatchDate: undefined }), row(11, { poDate: '46361' }), row(12, { supplier: '' })],
      existing, pos,
    );
    expect(issues.map((i) => [i.rowNumber, i.code])).toEqual([
      [8, 'MISSING_FIELD'], [9, 'MISSING_FIELD'], [10, 'MISSING_FIELD'], [11, 'INVALID_DATE'], [12, 'MISSING_FIELD'],
    ]);
    expect(issues[2].message).toBe('Row 10: dispatch date missing – row will be skipped.');
  });

  it('dispatch date: needed only for NEW POs; an existing PO keeps its own (decided 23 Dec); the preview can defer the check', () => {
    const rows = [row(3, { dispatchDate: undefined }), row(4, { poNumber: 'PO2627/03437', dispatchDate: undefined }),
      row(5, { poNumber: 'PO2627/03437x', dispatchDate: 'soon' })];
    expect(validateImportRows(rows, existing, pos).map((i) => [i.rowNumber, i.code])).toEqual([[3, 'MISSING_FIELD'], [5, 'INVALID_DATE']]);
    expect(validateImportRows(rows, existing, pos, { deferDispatchDate: true })).toEqual([]);
  });

  it('unknown supplier is not an issue – it becomes a new vendor (decided 22 Dec)', () => {
    const known = ['Vestal', 'Precision Tools'];
    const rows = [
      row(13, { soNumber: 'SO2526/01700', supplier: 'Supplier A' }),
      row(14, { soNumber: 'SO2526/01701', supplier: ' supplier a ' }), // same supplier, other spelling → once
      row(15, { soNumber: 'SO2526/01702', supplier: 'Supplier B', poDate: undefined }), // skipped row → not created
      row(16, { soNumber: 'SO2526/01703', supplier: 'precision tools' }), // known vendor
    ];
    const issues = validateImportRows(rows, existing, pos);
    expect(issues.map((i) => i.rowNumber)).toEqual([15]);
    expect(newVendorsInImport(rows, issues, known)).toEqual(['Supplier A']);
  });

  it('summary counts rows with errors and new vendors', () => {
    const rows = [row(3), row(17, { poDate: undefined }), row(18, { soNumber: 'SO2526/01700', supplier: 'Supplier A' })];
    const issues = validateImportRows(rows, existing, pos);
    expect(summarizeImport(rows, issues, pos, ['Vestal'])).toEqual({ newPos: 2, updated: 0, withErrors: 1, newVendors: ['Supplier A'] });
  });
});

// =====================================================================================
describe('vendor performance (C5)', () => {
  const onTime = makeJob({ completed: 13, lastCompletedEnd: d(-8), dispatchDate: d(-8) });
  const early = makeJob({ completed: 13, lastCompletedEnd: d(-9), dispatchDate: d(-8) });
  const late2 = makeJob({ completed: 13, lastCompletedEnd: d(-2), dispatchDate: d(-4) });
  const tooOld = makeJob({ completed: 13, lastCompletedEnd: d(-100), dispatchDate: d(-110) }); // outside 90 days
  const lateNow = makeJob({ completed: 7, running: true, dispatchDate: d(-1) });
  const active = makeJob({ completed: 4, running: true, dispatchDate: d(10) });

  it('on-time rate and average delay over POs dispatched in the period', () => {
    const p = computeVendorPerformance([onTime, early, late2, tooOld, lateNow, active], D);
    expect(p.completedJobs).toBe(3);
    expect(p.onTimeRate).toBeCloseTo(2 / 3);
    expect(p.avgDelayDays).toBeCloseTo(2 / 3);
    expect(p.activeJobs).toBe(2);
    expect(p.lateNow).toBe(1);
  });

  it('no dispatched POs → null rates', () => {
    const p = computeVendorPerformance([active], D);
    expect(p.onTimeRate).toBeNull();
    expect(p.avgDelayDays).toBeNull();
  });

  it('date request counts from the history (withdrawn not counted)', () => {
    const reqs = [
      pendingRequest(active), pendingRequest(lateNow, d(2), { status: 'rejected' }),
      pendingRequest(onTime, d(1), { status: 'approved' }), pendingRequest(early, d(1), { status: 'withdrawn' }),
    ];
    expect(computeVendorPerformance([active], D, reqs).dateRequests).toEqual({ total: 3, pending: 1, approved: 1, rejected: 1 });
  });
});

// =====================================================================================
describe('overview counts, filters and search (C1)', () => {
  const late = makeJob({ poNumber: 'PO2627/03498', completed: 7, running: true, dispatchDate: d(-1) });
  const atRisk = makeJob({ completed: 2, running: true, dispatchDate: d(3) });
  const onTrackReq = makeJob({ completed: 4, running: true, dispatchDate: d(10) });
  onTrackReq.pendingDateRequest = pendingRequest(onTrackReq);
  const fresh = makeJob({ status: 'new', dispatchDate: d(14) });
  const done = makeJob({ completed: 13, dispatchDate: d(-4) });
  const stale = makeJob({ status: 'accepted', acceptedAt: `${d(-5)}T09:00:00`, poDate: d(-6), dispatchDate: d(20) });
  const jobs = [late, atRisk, onTrackReq, fresh, done, stale];

  it('counts per chip', () => {
    expect(overviewCounts(jobs, D)).toEqual({
      all: 6, active: 5, unreviewed: 0, late: 1, atRisk: 1, dateRequest: 1, new: 1, onTrack: 2, awaitingUpdate: 1, done: 1,
    });
  });

  it('the list filter uses the same logic as the counts', () => {
    expect(jobs.filter((j) => matchesOverviewFilter(j, 'date_request', D))).toEqual([onTrackReq]);
    expect(jobs.filter((j) => matchesOverviewFilter(j, 'awaiting_update', D))).toEqual([stale]);
    expect(jobs.filter((j) => matchesOverviewFilter(j, 'all', D))).toHaveLength(6);
  });

  it('search by PO or SO number', () => {
    expect(matchesSearch(late, '03498')).toBe(true);
    expect(matchesSearch(late, 'so2526/015')).toBe(true);
    expect(matchesSearch(late, '9999')).toBe(false);
    expect(matchesSearch(late, 'vestal')).toBe(true); // vendor
    expect(matchesSearch(late, 'guard VESTAL')).toBe(true); // part + vendor, every word
    expect(matchesSearch(late, 'guard precision')).toBe(false);
    expect(matchesSearch(late, '  ')).toBe(true);
  });
});

// =====================================================================================
describe('vendors and logins (C5, 29 Dec)', () => {
  it('validateCreateVendor: trims, empty optional fields dropped; name required and unique', () => {
    expect(validateCreateVendor({ name: ' Sample Fab ', phone: ' 1 ', email: '' }, ['Vestal'])).toEqual({
      name: 'Sample Fab', phone: '1', contactPerson: undefined, email: undefined, address: undefined,
    });
    expectCode(() => validateCreateVendor({ name: ' ' }, []), 'MISSING_FIELD');
    expectCode(() => validateCreateVendor({ name: 'VESTAL ' }, ['Vestal']), 'DUPLICATE_VENDOR');
  });
  it('vendorUsername: letters and digits of the name, max 12, unique among all logins', () => {
    expect(vendorUsername('Vestal', [])).toBe('vestal');
    expect(vendorUsername('Sample Fab Works', [])).toBe('samplefabwor');
    expect(vendorUsername('Präzision & Co.', [])).toBe('prazisionco');
    expect(vendorUsername('!!!', [])).toBe('vendor');
    expect(vendorUsername('Vestal', ['VESTAL', 'vestal2'])).toBe('vestal3');
  });
  it('generatePassword: 10 characters, no look-alikes, at least one digit', () => {
    for (let i = 0; i < 50; i++) {
      const pw = generatePassword();
      expect(pw).toHaveLength(10);
      expect(pw).toMatch(/^[a-km-np-zA-HJ-NP-Z2-9]+$/);
      expect(pw).toMatch(/[2-9]/);
    }
    // deterministic with an injected random source: letters only first, so it retries until a digit appears
    let n = 0;
    const seq = (max: number) => (n++ < 10 ? 0 : max - 1);
    expect(generatePassword(seq)).toBe('9999999999');
  });
  it('vendorLoginCounts: "5 vendors · 2 without login"', () => {
    const login = { username: 'x', createdAt: '', passwordSetAt: '' };
    expect(vendorLoginCounts([{ login }, {}, { login }, {}])).toEqual({ total: 4, withoutLogin: 2 });
  });
});

describe('hiding "Needs your action" items for a while (29 Dec, only for me)', () => {
  const late = makeJob({ completed: 7, running: true, dispatchDate: d(-1) });
  const item = adminActionItems([late], D)[0];
  const hidden = (over: object = {}) => [{
    jobId: late.id, kind: item.kind, until: '2026-12-08T11:00:00.000Z', lastVendorActivityAt: late.lastVendorActivityAt, ...over,
  }];
  it('vendor alerts (V12): only "Needs your action" alerts hide, until the time is up', () => {
    const alerts = [{ id: 'late-po-1', needsAction: true }, { id: 'answer-r1', needsAction: false }];
    const h = [{ alertId: 'late-po-1', until: '2026-12-08T11:00:00.000Z' }, { alertId: 'answer-r1', until: '2026-12-08T11:00:00.000Z' }];
    expect(splitHiddenAlerts(alerts, h, '2026-12-08T10:30:00.000Z')).toEqual({ visible: [alerts[1]], hidden: [alerts[0]] });
    expect(splitHiddenAlerts(alerts, h, '2026-12-08T11:30:00.000Z').hidden).toEqual([]); // time is up
    // at risk → late is a new alert id, so it shows at once
    expect(splitHiddenAlerts([{ id: 'atrisk-po-1', needsAction: true }], h, '2026-12-08T10:30:00.000Z').hidden).toEqual([]);
  });

  it('vendor alerts (V12): answers count until opened, then leave the list', () => {
    const answer = { id: 'answer-r1', type: 'date_request_answered', needsAction: false };
    const late = { id: 'late-po-1', type: 'late', needsAction: true };
    const reminder = { id: 'reminder-e1', type: 'reminder', needsAction: false };
    expect(alertsBadgeCount([answer, late, reminder])).toBe(2); // reminders do not count
    const seen = [{ alertId: 'answer-r1', until: '2027-12-08T00:00:00' }, { alertId: 'late-po-1', until: '2027-12-08T00:00:00' }];
    expect(isOpenedAnswer(answer, seen)).toBe(true);
    expect(isOpenedAnswer(late, seen)).toBe(false); // only answers can be "opened away"
    expect(isOpenedAnswer({ ...answer, id: 'answer-r2' }, seen)).toBe(false); // a new answer counts again
  });

  it('hideUntil: 1 hour, or tomorrow 08:00 local time', () => {
    const now = new Date(2026, 11, 8, 10, 15);
    expect(hideUntil('1h', now)).toBe(new Date(2026, 11, 8, 11, 15).toISOString());
    expect(hideUntil('tomorrow', now)).toBe(new Date(2026, 11, 9, 8, 0).toISOString());
  });
  it('hidden until the time is up', () => {
    expect(item.kind).toBe('late');
    expect(isActionHidden(item, hidden(), '2026-12-08T10:30:00.000Z')).toBe(true);
    expect(isActionHidden(item, hidden(), '2026-12-08T11:00:00.000Z')).toBe(false);
    expect(isActionHidden(item, [], '2026-12-08T10:30:00.000Z')).toBe(false);
  });
  it('comes back at once when it gets worse or the vendor does something', () => {
    expect(isActionHidden(item, hidden({ kind: 'at_risk' }), '2026-12-08T10:30:00.000Z')).toBe(false);
    expect(isActionHidden(item, hidden({ lastVendorActivityAt: '2026-12-01T08:00:00.000Z' }), '2026-12-08T10:30:00.000Z')).toBe(false);
  });
  it('splitHiddenActions: visible vs hidden', () => {
    const other = adminActionItems([makeJob({ completed: 2, running: true, dispatchDate: d(3) })], D)[0];
    const split = splitHiddenActions([item, other], hidden(), '2026-12-08T10:30:00.000Z');
    expect(split.visible).toEqual([other]);
    expect(split.hidden).toEqual([item]);
  });
});

describe('escalation repeat window (bug report #2)', () => {
  const at = (iso: string) => ({ type: 'escalated' as const, jobId: 'j1', createdAt: iso });
  it('a PO is escalated once per 24 hours; other POs or other events are not blocked', () => {
    const log = [at('2026-12-08T10:00:00.000Z')];
    expect(isRepeatedEscalation(log, 'j1', '2026-12-08T10:00:00.000Z')).toBe(true);
    expect(isRepeatedEscalation(log, 'j1', '2026-12-09T09:59:59.999Z')).toBe(true);
    expect(isRepeatedEscalation(log, 'j1', '2026-12-09T10:00:00.000Z')).toBe(false);
    expect(isRepeatedEscalation(log, 'j2', '2026-12-08T10:00:01.000Z')).toBe(false);
    expect(isRepeatedEscalation([{ ...at('2026-12-08T10:00:00.000Z'), type: 'reminder_sent' }], 'j1',
      '2026-12-08T10:00:01.000Z')).toBe(false);
    expect(isRepeatedEscalation([], 'j1', '2026-12-08T10:00:01.000Z')).toBe(false);
  });
});

describe('date helpers', () => {
  afterEach(() => setTodayOverride(null));

  it('"today" can be fixed for tests and demos', () => {
    setTodayOverride(D);
    expect(todayISO()).toBe(D);
    setTodayOverride(null);
    expect(todayISO()).not.toBe('');
    expect(() => setTodayOverride('08.12.2026')).toThrow();
  });

  it('rules use todayISO() when no date is passed', () => {
    setTodayOverride(D);
    expect(computeHealth(makeJob({ completed: 7, running: true, dispatchDate: d(-1) }))).toBe('late');
  });

  it('isISODate accepts only real calendar dates', () => {
    expect(isISODate('2026-12-08')).toBe(true);
    expect(isISODate('2026-02-30')).toBe(false);
    expect(isISODate('2026-12-8')).toBe(false);
    expect(isISODate(46361)).toBe(false);
  });
});

describe('dispatch date plausibility (decided 29 Dec – more than 2 years away = typo)', () => {
  const { isDispatchDateTooFar, latestAllowedDispatchDate, validateCreatePurchaseOrder, validateImportRows, DISPATCH_TOO_FAR_TEXT } =
    jest.requireActual('../interface/rules') as typeof import('../interface/rules');
  const today = '2026-12-29';
  it('limit is the same day two years later', () => {
    expect(latestAllowedDispatchDate(today)).toBe('2028-12-29');
    expect(isDispatchDateTooFar('2028-12-29', today)).toBe(false);
    expect(isDispatchDateTooFar('2028-12-30', today)).toBe(true);
    expect(isDispatchDateTooFar('2173-10-13', today)).toBe(true); // 99999 in an Excel date cell
  });
  it('New PO form: INVALID_DATE with the plain text', () => {
    const input = { poNumber: 'PO-X', soNumber: 'SO-X', vendorId: 'v1', part: 'Coil', quantity: 1, poDate: today, dispatchDate: '2173-10-13' };
    expect(() => validateCreatePurchaseOrder(input, [], [], today)).toThrow(DISPATCH_TOO_FAR_TEXT);
    expect(() => validateCreatePurchaseOrder({ ...input, dispatchDate: '2027-02-01' }, [], [], today)).not.toThrow();
  });
  it('import: a new PO with such a date is skipped – also in the preview (deferDispatchDate)', () => {
    const row = { rowNumber: 2, poNumber: 'PO-X', poDate: today, soNumber: 'SO-X', supplier: 'Vestal', part: 'Coil', quantity: 1, dispatchDate: '2173-10-13' };
    const msg = ['Row 2: dispatch date is more than 2 years away (check the date) – row will be skipped.'];
    expect(validateImportRows([row], [], [], { today }).map((i) => i.message)).toEqual(msg);
    expect(validateImportRows([row], [], [], { today, deferDispatchDate: true }).map((i) => i.message)).toEqual(msg);
    expect(validateImportRows([row], [], ['PO-X'], { today })).toEqual([]); // existing PO keeps its date anyway
  });
});

describe('import: existing PO under another SO (decided 29 Dec – skipped, a PO cannot move)', () => {
  const { validateImportRows } = jest.requireActual('../interface/rules') as typeof import('../interface/rules');
  const row = { rowNumber: 3, poNumber: 'PO-1', poDate: '2026-12-01', soNumber: 'SO-OTHER', supplier: 'Vestal', part: 'Coil', quantity: 1 };
  it('skips with a clear message; same SO is a normal update', () => {
    const opts = { existingPoSalesOrders: { 'PO-1': 'SO-1' } };
    expect(validateImportRows([row], [], ['PO-1'], opts).map((i) => [i.code, i.message])).toEqual([[
      'NOT_ALLOWED', 'Row 3: PO-1 belongs to SO-1 in the app, not SO-OTHER (a PO cannot move to another sales order) – row will be skipped.',
    ]]);
    expect(validateImportRows([{ ...row, soNumber: 'so-1' }], [], ['PO-1'], opts)).toEqual([]);
  });
});
