/** C2 History tab (Phase 7b): poHistory, filters, NEW since the last review, time texts. */
import { ActivityEvent, ActivityType, DateRequest, JobDetail, StageName, Update } from '../interface/types';
import {
  historyCounts, historyTimeText, isNewSinceReview, matchesHistoryFilter, poHistory, surfaceFinishRuleState, upcomingItems,
} from '../interface/history';
import { timestampAt } from '../../utils/dates';
import { D, d, makeJob, makeStages } from './helpers/makeJob';

const at = (offset: number, time: string) => timestampAt(d(offset), time);

function detail(job = makeJob({ id: 'j1', stages: makeStages(1, true, d(-1), d(-2), 'st') }), extra: Partial<JobDetail> = {}): JobDetail {
  return { ...job, acceptedAt: at(-9, '09:00'), vendor: { id: job.vendorId, name: job.vendorName }, updates: [], dateRequests: [], ...extra };
}
const update = (id: string, stageId: string, stageName: StageName, createdAt: string, isCompletion: boolean, comment?: string): Update => ({
  id, stageId, stageName, createdAt, isCompletion, comment,
  media: [{ id: `m-${id}`, url: 'mock://x.jpg', kind: 'photo', takenAt: createdAt }],
});
const request = (id: string, createdAt: string, extra: Partial<DateRequest> = {}): DateRequest => ({
  id, jobId: 'j1', currentDate: d(10), requestedDate: d(13), reason: 'machine_breakdown', status: 'pending', createdAt, ...extra,
});
const event = (type: ActivityType, createdAt: string, text: string = type, stageName?: StageName): ActivityEvent => ({
  id: `e-${type}-${createdAt}`, type, jobId: 'j1', poNumber: 'PO', soNumber: 'SO', vendorId: 'v', vendorName: 'V', text, createdAt, stageName,
});

describe('poHistory', () => {
  const job = detail(undefined, {
    updates: [
      update('u2', 'st-2', 'Pre Machining', at(-1, '16:10'), false, 'First piece done'),
      update('u1', 'st-1', 'RM (raw material)', at(-2, '15:00'), true),
    ],
    dateRequests: [
      request('r2', timestampAt(D, '07:55')),
      request('r1', at(-5, '10:00'), { status: 'rejected', decidedAt: at(-5, '14:30'), decisionComment: 'Customer needs it' }),
    ],
  });
  const events = [
    event('job_created', at(-10, '11:00')),
    event('reminder_sent', timestampAt(D, '08:00'), '10 days before dispatch'),
    event('stage_started', at(-1, '09:00'), 'Pre Machining started', 'Pre Machining'),
    event('progress_update', at(-1, '16:10'), 'Progress photo · Pre Machining', 'Pre Machining'), // comes from the update – no duplicate
    event('escalated', at(-4, '11:00'), 'Escalated to the Purchase/Materials Manager'),
  ];
  const items = poHistory(job, events);

  it('everything once, newest first', () => {
    expect(items.map((i) => i.kind)).toEqual([
      'reminder', 'date_requested', 'photo', 'stage_started', 'stage_completed', 'stage_started', 'escalated',
      'date_rejected', 'date_requested', 'accepted', 'created',
    ]);
  });

  it('texts, comments, photos and day-only items', () => {
    const photo = items.find((i) => i.kind === 'photo')!;
    expect(photo).toMatchObject({ title: 'Progress photo · Pre Machining', comment: 'First piece done', actor: 'vendor', stageName: 'Pre Machining' });
    expect(photo.media).toHaveLength(1);
    expect(items.find((i) => i.kind === 'date_rejected')).toMatchObject({ actor: 'team', comment: 'Customer needs it', dates: true });
    const rmStart = items.find((i) => i.id === 'start-st-1')!;
    expect(rmStart.dateOnly).toBe(d(-3)); // no stage_started event → day only
    expect(items.find((i) => i.id === 'start-st-2')!.at).toBe(at(-1, '09:00')); // time from the event
    expect(items.find((i) => i.kind === 'created')!.detail).toContain('Qty 2');
  });

  it('a stage started on the day the previous one was completed comes right after that completion', () => {
    const j = detail(makeJob({ id: 'j1', stages: makeStages(1, true, d(-2), d(-2), 'st') }), {
      updates: [update('u1', 'st-1', 'RM (raw material)', at(-2, '15:00'), true)],
    });
    const kinds = poHistory(j, []).map((i) => i.id);
    expect(kinds.indexOf('start-st-2')).toBeLessThan(kinds.indexOf('update-u1'));
  });

  it('filter chips: vendor / dates / team & system', () => {
    expect(historyCounts(items)).toEqual({ all: 11, vendor: 7, dates: 4, team: 4 });
    expect(items.filter((i) => matchesHistoryFilter(i, 'team')).map((i) => i.kind))
      .toEqual(['reminder', 'escalated', 'date_rejected', 'created']);
  });

  it('NEW since the last review: only vendor items with a time after it', () => {
    const fresh = items.filter((i) => isNewSinceReview(i, at(-1, '12:00')));
    expect(fresh.map((i) => i.id)).toEqual(['req-r2', 'update-u2']);
    // never reviewed: every timed vendor item, but no day-only guesses
    const all = items.filter((i) => isNewSinceReview(i, undefined));
    expect(all.some((i) => i.dateOnly)).toBe(false);
    expect(all).toHaveLength(6);
  });

  it('time texts', () => {
    expect(historyTimeText({ at: timestampAt(D, '07:55') }, D)).toBe('Today 07:55');
    expect(historyTimeText({ at: at(-1, '16:10') }, D)).toBe('Yesterday 16:10');
    expect(historyTimeText({ at: at(-3, '00:00'), dateOnly: d(-3) }, D)).toBe('05 Dec');
  });
});

describe('upcomingItems (C2 timeline "Upcoming")', () => {
  it('open PO: dispatch date, 5-day rule, planned reminders – furthest first; sent / missed reminders are not upcoming', () => {
    const job = makeJob({ completed: 4, running: true, dispatchDate: d(10) });
    const items = upcomingItems(job, [
      { daysBefore: 10, date: d(0), state: 'sent' }, { daysBefore: 5, date: d(5), state: 'planned' },
    ], D);
    expect(items.map((i) => [i.id, i.date, i.state])).toEqual([
      ['dispatch', d(10), 'due'], ['rule', d(5), 'open'], ['reminder-5', d(5), 'planned'],
    ]);
  });
  it('late PO: dispatch late, rule missed; dispatched PO: nothing upcoming', () => {
    const late = upcomingItems(makeJob({ completed: 4, running: true, dispatchDate: d(-1) }), [], D);
    expect(late.map((i) => i.state)).toEqual(['late', 'missed']); // dispatch D−1 comes before the rule D−6
    expect(upcomingItems(makeJob({ completed: 13 }), [], D)).toEqual([]);
  });
  it('5-day rule state: reached / open / missed', () => {
    expect(surfaceFinishRuleState(makeJob({ completed: 10, running: true, dispatchDate: d(3) }), D)).toBe('reached');
    expect(surfaceFinishRuleState(makeJob({ completed: 4, running: true, dispatchDate: d(10) }), D)).toBe('open');
    expect(surfaceFinishRuleState(makeJob({ completed: 4, running: true, dispatchDate: d(3) }), D)).toBe('missed');
  });
});
