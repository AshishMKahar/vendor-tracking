/** Phase 6 helpers: C1/C1b stage + dispatch texts, C8 "Holding up this SO", C2 reminders, history, reason, proof caption. */
import { ActivityEvent } from '../interface/types';
import { lastEscalationAt, latestVendorUpdates, reminderSchedule, sortForAdminList } from '../interface/rules';
import {
  adminStageText, dispatchDelayText, dispatchHistoryText, holdingUpText, poProgressLine, proofCaption, requestReasonText,
} from '../interface/texts';
import { D, d, makeJob, pendingRequest } from './helpers/makeJob';

describe('adminStageText (C1 stage column)', () => {
  it('running stage: short name + position', () => {
    expect(adminStageText(makeJob({ completed: 4, running: true }))).toBe('Bending · 5/13');
  });
  it('between two stages, not accepted, dispatched', () => {
    expect(adminStageText(makeJob({ completed: 5 }))).toBe('Fitting · not started · 6/13');
    expect(adminStageText(makeJob({ status: 'new' }))).toBe('Not accepted yet');
    expect(adminStageText(makeJob({ completed: 13 }))).toBe('Dispatched');
  });
});

describe('poProgressLine / dispatchDelayText (C1b child rows, C8 dispatch column)', () => {
  it('dispatched late', () => {
    const job = makeJob({ completed: 13, lastCompletedEnd: d(-2), dispatchDate: d(-4) });
    expect(poProgressLine(job)).toBe('Dispatched 06 Dec (2 days late)');
    expect(dispatchDelayText(job)).toBe('2 days late');
  });
  it('dispatched on time', () => {
    const job = makeJob({ completed: 13, lastCompletedEnd: d(-2), dispatchDate: d(0) });
    expect(poProgressLine(job)).toBe('Dispatched 06 Dec');
    expect(dispatchDelayText(job)).toBe('on time');
  });
  it('open PO: stage text, no delay text', () => {
    const job = makeJob({ completed: 7, running: true });
    expect(poProgressLine(job)).toBe('Turning · 8/13');
    expect(dispatchDelayText(job)).toBe('');
  });
});

describe('holdingUpText (C8)', () => {
  it('at risk PO: the admin action text', () => {
    const job = makeJob({ completed: 2, running: true, dispatchDate: d(3) });
    expect(holdingUpText(job, D)).toBe(`${job.poNumber} – Dispatch in 3 days, Surface Finish not reached yet`);
  });
  it('on track PO with a date request: stage + dispatch (the request is not why it holds up the SO)', () => {
    const base = makeJob({ completed: 4, running: true, dispatchDate: d(10) });
    const job = { ...base, pendingDateRequest: pendingRequest(base) };
    expect(holdingUpText(job, D)).toBe(`${job.poNumber} – Bending · 5/13, dispatch in 10 days`);
  });
  it('nothing open → null', () => {
    expect(holdingUpText(undefined, D)).toBeNull();
  });
});

describe('sortForAdminList (C1 list – feedback 22 Dec)', () => {
  it('"Needs your action" POs first in the box order (late → date request → at risk), then new → on track → done', () => {
    const done = makeJob({ id: 'done', completed: 13, dispatchDate: d(-3) });
    const onTrack = makeJob({ id: 'ok', completed: 4, running: true, dispatchDate: d(6) });
    const fresh = makeJob({ id: 'new', status: 'new', dispatchDate: d(14) });
    const atRisk = makeJob({ id: 'risk', completed: 2, running: true, dispatchDate: d(3) });
    const reqBase = makeJob({ id: 'req', completed: 4, running: true, dispatchDate: d(10) }); // on track, but in the box
    const withRequest = { ...reqBase, pendingDateRequest: pendingRequest(reqBase) };
    const late = makeJob({ id: 'late', completed: 7, running: true, dispatchDate: d(-1) });
    const ids = sortForAdminList([done, onTrack, fresh, atRisk, withRequest, late], D).map((j) => j.id);
    expect(ids).toEqual(['late', 'req', 'risk', 'new', 'ok', 'done']);
  });
});

describe('C1 new vendor updates (29 Dec): list order + "Latest updates" box', () => {
  const seen = (job: ReturnType<typeof makeJob>, at: string, reviewedAt?: string) => ({ ...job, lastVendorActivityAt: at, reviewedAt });
  const late = makeJob({ id: 'late', completed: 7, running: true, dispatchDate: d(-1) });
  const okOld = seen(makeJob({ id: 'ok-old', completed: 4, running: true, dispatchDate: d(9) }), `${D}T08:00:00`);
  const okNew = seen(makeJob({ id: 'ok-new', completed: 4, running: true, dispatchDate: d(12) }), `${D}T10:00:00`);
  const reviewed = seen(makeJob({ id: 'reviewed', completed: 4, running: true, dispatchDate: d(11) }), `${D}T09:00:00`, `${D}T09:30:00`);
  const fresh = makeJob({ id: 'new', status: 'new', dispatchDate: d(14) });

  it('after "Needs your action": unreviewed updates (newest first), then the rest by status', () => {
    const ids = sortForAdminList([fresh, reviewed, okOld, late, okNew], D).map((j) => j.id);
    expect(ids).toEqual(['late', 'ok-new', 'ok-old', 'new', 'reviewed']);
  });

  it('box: only unreviewed POs, newest first, without POs already in "Needs your action"', () => {
    const lateNews = seen(late, `${D}T11:00:00`);
    const events: ActivityEvent[] = [{
      id: 'e1', type: 'job_accepted', jobId: 'ok-new', poNumber: '', soNumber: '', vendorId: '', vendorName: '',
      text: 'Vestal accepted the job', createdAt: `${D}T10:00:00`,
    }];
    const items = latestVendorUpdates([okOld, reviewed, lateNews, okNew], events, new Set(['late']));
    expect(items.map((i) => i.job.id)).toEqual(['ok-new', 'ok-old']);
    expect(items[0].update.text).toBe('Vestal accepted the job');
    expect(latestVendorUpdates([okOld, lateNews], []).map((i) => i.job.id)).toEqual(['late', 'ok-old']);
  });
});

describe('lastEscalationAt (29 Dec – escalation shown on the PO)', () => {
  const ev = (jobId: string, type: ActivityEvent['type'], at: string): ActivityEvent => ({
    id: `${jobId}-${at}`, type, jobId, poNumber: '', soNumber: '', vendorId: '', vendorName: '', text: '', createdAt: at,
  });
  it('newest escalation of this PO, ignores other POs and other events', () => {
    const events = [ev('a', 'escalated', `${D}T08:00:00`), ev('a', 'escalated', `${D}T10:00:00`),
      ev('b', 'escalated', `${D}T11:00:00`), ev('a', 'reminder_sent', `${D}T12:00:00`)];
    expect(lastEscalationAt('a', events)).toBe(`${D}T10:00:00`);
    expect(lastEscalationAt('c', events)).toBeUndefined();
  });
});

describe('reminderSchedule (C2 reminders card)', () => {
  const sent = (jobId: string, date: string): ActivityEvent => ({
    id: `a-${date}`, type: 'reminder_sent', jobId, poNumber: '', soNumber: '', vendorId: '', vendorName: '', text: '',
    createdAt: `${date}T08:00:00`,
  });
  it('10 days sent today, 5 days still planned', () => {
    const job = makeJob({ completed: 4, running: true, dispatchDate: d(10) });
    expect(reminderSchedule(job, [sent(job.id, D)], D)).toEqual([
      { daysBefore: 10, date: D, state: 'sent' },
      { daysBefore: 5, date: d(5), state: 'planned' },
    ]);
  });
  it('a passed date without a logged reminder is "missed"; other POs\' reminders do not count', () => {
    const job = makeJob({ completed: 2, running: true, dispatchDate: d(3) });
    const slots = reminderSchedule(job, [sent(job.id, d(-2)), sent('other', d(-7))], D);
    expect(slots.map((s) => s.state)).toEqual(['missed', 'sent']);
  });
  it('dispatched PO: unsent reminders are not needed', () => {
    const job = makeJob({ completed: 13, dispatchDate: d(-1) });
    expect(reminderSchedule(job, [], D).map((s) => s.state)).toEqual(['not_needed', 'not_needed']);
  });
});

describe('C2 date request texts', () => {
  it('dispatchHistoryText: start date from the PO, then decided requests', () => {
    const job = makeJob({ dispatchDate: d(10) });
    expect(dispatchHistoryText(job, [])).toBe('18 Dec set from PO (28 Nov) · no earlier changes');
    const rejected = pendingRequest(job, d(12), { status: 'rejected', decidedAt: `${d(-1)}T14:30:00` });
    expect(dispatchHistoryText(job, [pendingRequest(job), rejected])).toBe('18 Dec set from PO (28 Nov) · 20 Dec rejected (07 Dec)');
  });
  it('requestReasonText: reason + quoted comment', () => {
    const job = makeJob();
    expect(requestReasonText(pendingRequest(job, d(13), { comment: ' Coating supplier delivers 3 days late ' })))
      .toBe('supplier / material delay – "Coating supplier delivers 3 days late"');
    expect(requestReasonText(pendingRequest(job, d(13), { reason: 'other' }))).toBe('other');
  });
  it('proofCaption: stage · time · live camera · location', () => {
    expect(proofCaption('Laser Cutting', { takenAt: `${d(-2)}T15:20:00`, location: { lat: 1, lng: 2 } }))
      .toBe('Laser Cutting · 06 Dec, 15:20 · live camera · geo-tagged');
    expect(proofCaption('Bending', { takenAt: `${d(-1)}T16:10:00` })).toBe('Bending · 07 Dec, 16:10 · live camera · no location');
  });
});
