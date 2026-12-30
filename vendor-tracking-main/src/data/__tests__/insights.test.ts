import {
  compareVendors, createForecaster, decisionHints, deliveriesPerWeek, DEMO_LOGINS, DEMO_SCENARIOS, earlyWarnings, forecastText, Job, JobDetail,
  MIN_STAGE_SAMPLES, quickSearch, setTodayOverride, slowestStage, stageDurations, Vendor,
} from '@/data';
import { isSameLog, newVendorEvents } from '@/hooks/useLiveMessages';
import { MockBackend, MockDataService } from '../mock/MockDataService';
import { D, d, makeJob, pendingRequest } from './helpers/makeJob';

beforeEach(() => setTodayOverride(D));
afterEach(() => setTodayOverride(null));

/** makeJob: every finished stage takes exactly 1 day → 13 stages = 13 days. */
const finished = (n: number, over: Partial<Job> = {}) => Array.from({ length: n }, () => makeJob({ completed: 13, dispatchDate: d(-2), ...over }));

describe('forecast', () => {
  it('adds the usual time of the remaining stages; the running stage counts only its rest', () => {
    const forecast = createForecaster(finished(3), D);
    expect(forecast(makeJob({ completed: 4, running: true, runningSince: D, dispatchDate: d(5) }))).toMatchObject({ date: d(9), delayDays: 4 });
    // stage 5 already takes longer than usual: expected to end today, 8 stages left
    expect(forecast(makeJob({ completed: 4, running: true, runningSince: d(-6), dispatchDate: d(10) }))).toMatchObject({ date: d(8), delayDays: -2 });
    expect(forecast(makeJob({ completed: 0, status: 'new', dispatchDate: d(13) }))).toMatchObject({ date: d(13), delayDays: 0 });
  });
  it('no guess without enough finished stages, none for dispatched POs', () => {
    const open = makeJob({ completed: 4, running: true });
    expect(createForecaster(finished(MIN_STAGE_SAMPLES - 1), D)(open)).toBeNull();
    expect(createForecaster(finished(3), D)(finished(1)[0])).toBeNull();
  });
  it("uses the vendor's own pace when there is enough of it, else all vendors", () => {
    const other = finished(3, { vendorId: 'v-other', vendorName: 'Other' });
    const open = makeJob({ completed: 12, running: true, runningSince: D });
    expect(createForecaster(other, D)(open)!.basedOn).toEqual({ vendorOnly: false, finished: 3 });
    expect(createForecaster([...other, ...finished(4)], D)(open)!.basedOn).toEqual({ vendorOnly: true, finished: 4 });
  });
  it('early warnings: only POs that are not late or at risk by the rules; new jobs count', () => {
    const slow = makeJob({ completed: 1, running: true, runningSince: D, dispatchDate: d(8) }); // needs 12 days
    const fine = makeJob({ completed: 10, running: true, runningSince: D, dispatchDate: d(8) });
    const late = makeJob({ completed: 1, running: true, dispatchDate: d(-1) });
    const tooTight = makeJob({ completed: 0, status: 'new', dispatchDate: d(9) }); // needs 13 days
    expect(earlyWarnings([...finished(3), slow, fine, late, tooTight], D).map((w) => w.job.id)).toEqual([slow.id, tooTight.id]); // both 4 days, earlier dispatch first
  });
  it('text', () => {
    const basedOn = { vendorOnly: true, finished: 3 };
    expect(forecastText({ date: d(4), delayDays: 3, basedOn })).toBe('about 12 Dec · 3 days after the dispatch date');
    expect(forecastText({ date: d(4), delayDays: 0, basedOn })).toBe('about 12 Dec · on the dispatch date');
  });
});

describe('decision help', () => {
  const detail = (job: Job, extra: Partial<JobDetail> = {}): JobDetail =>
    ({ ...job, vendor: { id: job.vendorId, name: job.vendorName }, updates: [], dateRequests: job.pendingDateRequest ? [job.pendingDateRequest] : [], ...extra });
  const open = (ask: string) => {
    const j = makeJob({ completed: 4, running: true, runningSince: D, dispatchDate: d(5) }); // forecast d(9)
    j.pendingDateRequest = pendingRequest(j, ask);
    return j;
  };
  const byKey = (job: JobDetail, all: Job[]) => Object.fromEntries(decisionHints(job, all, D).map((h) => [h.key, h]));

  it('compares the requested date with the forecast', () => {
    for (const [ask, tone, text] of [[d(6), 'amber', 'too early'], [d(9), 'green', 'fits'], [d(14), 'green', 'less time']] as const) {
      const j = open(ask);
      const hint = byKey(detail(j), [...finished(3), j]).forecast;
      expect(hint.tone).toBe(tone);
      expect(hint.text).toContain(text);
    }
  });
  it('effect on the sales order', () => {
    const j = open(d(9));
    expect(byKey(detail(j), [j]).sales_order).toMatchObject({ tone: 'amber', text: 'Last dispatch 13 Dec → 17 Dec (4 days later).' });
    const laterPo = makeJob({ completed: 2, running: true, dispatchDate: d(12) });
    expect(byKey(detail(j), [j, laterPo]).sales_order).toMatchObject({ tone: 'green', title: 'No effect on the sales order' });
  });
  it('earlier requests are counted, withdrawn ones not', () => {
    const j = open(d(9));
    const old = (id: string, status: 'approved' | 'withdrawn') => pendingRequest(j, d(5), { id, status });
    const job = detail(j, { dateRequests: [j.pendingDateRequest!, old('a', 'approved'), old('w', 'withdrawn')] });
    expect(byKey(job, [j]).history).toMatchObject({ title: 'Request number 2 for this PO' });
    expect(byKey(detail(j), [j]).history).toBeUndefined();
  });
  it('nothing without an open request', () => expect(decisionHints(detail(makeJob()), [], D)).toEqual([]));
});

describe('insights page', () => {
  it('stage averages and the slowest stage', () => {
    const list = finished(3);
    list.forEach((j) => { j.stages[2].startDate = '2026-01-01'; j.stages[2].endDate = '2026-01-07'; });
    const s = stageDurations([...list, makeJob({ completed: 5, running: true })]);
    expect(s[2]).toMatchObject({ avgDays: 4.75, samples: 4 }); // 6, 6, 6, 1
    expect(slowestStage(s)!.position).toBe(3);
    expect(s[5].openNow).toBe(1);
  });
  it('deliveries per week, vendors with the lowest rate first', () => {
    const onTime = makeJob({ completed: 13, dispatchDate: d(-1), lastCompletedEnd: d(-1) });
    const late = makeJob({ completed: 13, dispatchDate: d(-9), lastCompletedEnd: d(-7), vendorId: 'v2', vendorName: 'B' });
    const weeks = deliveriesPerWeek([onTime, late, makeJob({ completed: 13, lastCompletedEnd: d(-60), dispatchDate: d(-60) })], 3, D);
    expect(weeks.map((w) => [w.onTime, w.late])).toEqual([[0, 0], [0, 1], [1, 0]]);
    expect(compareVendors([onTime, late], D).map((v) => [v.vendorName, v.rate])).toEqual([['B', 0], ['Vestal', 1]]);
  });
  it('demo scenario "full company" has something to show', async () => {
    const s = new MockDataService(new MockBackend(DEMO_SCENARIOS.find((x) => x.id === 'full')!.build(D)), { delayMs: [0, 0] });
    await s.signIn(DEMO_LOGINS.admin.login, DEMO_LOGINS.admin.password);
    const jobs = await s.listAllJobs();
    expect(earlyWarnings(jobs, D).length).toBeGreaterThan(0);
    expect(compareVendors(jobs, D)).toHaveLength(8);
    expect(deliveriesPerWeek(jobs, 13, D).filter((w) => w.onTime + w.late > 0).length).toBeGreaterThan(8);
  });
});

describe('quick search and live messages', () => {
  const vendors: Vendor[] = [{ id: 'v-vestal', name: 'Vestal' }, { id: 'v2', name: 'Precision Tools' }];
  it('finds vendors, sales orders and POs; open POs before finished ones', () => {
    const done = makeJob({ completed: 13, dispatchDate: d(-3) });
    const open = makeJob({ completed: 2, running: true });
    const hits = quickSearch([done, open], vendors, 'vestal', D);
    expect(hits.map((h) => [h.kind, h.id])).toEqual([['vendor', 'v-vestal'], ['po', open.id], ['po', done.id]]);
    expect(quickSearch([open], vendors, 'so2526', D).map((h) => h.kind)).toEqual(['so', 'po']);
    expect(quickSearch([open], vendors, '  ', D)).toEqual([]);
  });
  it('messages: only new vendor events, "stage started" is left out', () => {
    const e = (id: string, type: Parameters<typeof newVendorEvents>[0][number]['type']) =>
      ({ id, type, jobId: 'j', poNumber: 'P', soNumber: 'S', vendorId: 'v', vendorName: 'V', text: '', createdAt: D });
    const list = [e('1', 'stage_completed'), e('2', 'stage_started'), e('3', 'escalated'), e('4', 'date_request_created'), e('5', 'became_late')];
    expect(newVendorEvents(list, new Set(['1'])).map((x) => x.id)).toEqual(['4']);
    expect(isSameLog(list.slice(0, 2), list)).toBe(true);
    expect(isSameLog(list, [{ ...list[0], text: 'other data with the same id' }])).toBe(false);
    expect(isSameLog([], list)).toBe(false);
    expect(isSameLog(null, list)).toBe(false);
  });
});
