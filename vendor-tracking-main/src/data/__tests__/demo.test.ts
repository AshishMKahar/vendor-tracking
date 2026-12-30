/** Demo mode: switch, scenarios, demo files, next day, simulated vendor steps, sync between tabs. */
import { flag, isDemoMode } from '@/config/features';
import {
  addDays, adminActionItems, computeHealth, Health, isoToExcelSerial, Job, overviewCounts, parseCompanySheet, setTodayOverride,
  summarizeImport, todayISO, validateImportRows,
} from '@/data';
import { DemoControl, DemoMessage } from '../mock/DemoControl';
import { DEMO_FILES } from '../mock/demoFiles';
import { MockBackend, MockDataService } from '../mock/MockDataService';
import { DEMO_LOGINS, DEMO_SCENARIOS, ScenarioId } from '../mock/scenarios';
import { createDemoState } from '../mock/seed';

const D = '2026-12-08';
beforeEach(() => setTodayOverride(D));
afterEach(() => setTodayOverride(null));

const session = (backend: MockBackend) => new MockDataService(backend, { delayMs: [0, 0] });
async function adminJobs(id: ScenarioId): Promise<Job[]> {
  const s = session(new MockBackend(DEMO_SCENARIOS.find((x) => x.id === id)!.build(D)));
  await s.signIn(DEMO_LOGINS.admin.login, DEMO_LOGINS.admin.password);
  return s.listAllJobs();
}
const count = (jobs: Job[], h: Health) => jobs.filter((j) => computeHealth(j, D) === h).length;

describe('switch', () => {
  it('unset values use the default, written values win', () => {
    expect(flag(undefined, true)).toBe(true);
    expect(flag('false', true)).toBe(false);
    expect(flag(' TRUE ')).toBe(true);
    expect(flag('')).toBe(false);
  });
  it('demo mode: development default, can be switched off, never with a real database', () => {
    expect(isDemoMode(undefined, 'mock', true)).toBe(true);
    expect(isDemoMode(undefined, undefined, false)).toBe(false);
    expect(isDemoMode('true', 'mock', false)).toBe(true);
    expect(isDemoMode('false', 'mock', true)).toBe(false);
    expect(isDemoMode('true', 'supabase', true)).toBe(false);
  });
});

describe('scenarios', () => {
  it.each(DEMO_SCENARIOS.map((s) => [s.id, s] as const))('%s: consistent data, both demo logins work', async (_id, scenario) => {
    const state = scenario.build(D);
    const unique = (ids: string[]) => expect(new Set(ids).size).toBe(ids.length);
    for (const list of [state.jobs, state.updates, state.activity, state.dateRequests, state.vendors, state.users]) unique(list.map((x) => x.id));
    unique(state.jobs.map((j) => j.poNumber));
    for (const j of state.jobs) {
      expect(state.salesOrders.some((so) => so.id === j.salesOrderId)).toBe(true);
      expect(j.dispatchDate >= j.poDate).toBe(true);
      const dates = j.stages.flatMap((s) => [s.startDate, s.endDate]).filter((x): x is string => !!x);
      expect([...dates].sort()).toEqual(dates); // stages in order
      expect(dates.every((x) => x <= D)).toBe(true); // nothing from the future
      expect(j.stages.filter((s) => s.status === 'in_progress').length).toBe(j.status === 'in_progress' ? 1 : 0);
    }
    for (const role of ['admin', 'vendor'] as const) {
      const s = session(new MockBackend(state));
      expect((await s.signIn(DEMO_LOGINS[role].login, DEMO_LOGINS[role].password)).role).toBe(role);
      if (role === 'vendor') { expect((await s.listMyJobs()).length).toBeGreaterThan(0); await s.listMyAlerts(); }
      else await s.listVendors();
    }
    expect(scenario.build(D)).toEqual(state); // repeatable
  });

  it('normal day is the story of the test plan, unchanged', () => {
    expect(DEMO_SCENARIOS[0].build(D)).toEqual(createDemoState(D));
  });
  it('crisis: four late, three open requests', async () => {
    const jobs = await adminJobs('crisis');
    expect(count(jobs, 'late')).toBe(4);
    expect(count(jobs, 'at_risk')).toBeGreaterThanOrEqual(2);
    expect(jobs.filter((j) => j.pendingDateRequest).length).toBe(3);
  });
  it('full company: 8 vendors, more than 60 POs, all states', async () => {
    const jobs = await adminJobs('full');
    expect(new Set(jobs.map((j) => j.vendorId)).size).toBe(8);
    expect(jobs.length).toBeGreaterThan(60);
    for (const h of ['late', 'at_risk', 'on_track', 'new', 'done'] as Health[]) expect(count(jobs, h)).toBeGreaterThan(0);
    expect(count(jobs, 'late')).toBeLessThan(9); // believable
  });
  it('import day: no open PO; all on track: nothing to do', async () => {
    expect(overviewCounts(await adminJobs('import'), D).active).toBe(0);
    const calm = await adminJobs('calm');
    expect(adminActionItems(calm, D)).toEqual([]);
    expect(overviewCounts(calm, D).active).toBe(5);
  });
});

describe('demo files', () => {
  const check = async (index: number, scenario: ScenarioId) => {
    const sheet = DEMO_FILES[index].build(D);
    const rows = sheet.rows.map((r) => r.map((c) => (c && typeof c === 'object' ? isoToExcelSerial(c.date) : c ?? '')));
    const parsed = parseCompanySheet(rows, 1);
    if ('error' in parsed) throw new Error(parsed.error);
    const jobs = await adminJobs(scenario);
    const pos = jobs.map((j) => j.poNumber);
    const issues = validateImportRows(parsed.rows, jobs.map((j) => j.salesOrder), pos, { deferDispatchDate: true });
    return { ...summarizeImport(parsed.rows, issues, pos, ['Vestal', 'Precision Tools']), skipped: new Set(issues.map((i) => i.rowNumber)).size, rows: parsed.rows };
  };
  it.each(DEMO_SCENARIOS.map((s) => s.id))('scenario %s: every file does what its description says', async (id) => {
    const [one, two, three, four] = await Promise.all([0, 1, 2, 3].map((i) => check(i, id)));
    expect([one.rows.length, one.skipped, one.newVendors.length]).toEqual([5, 0, 0]);
    expect(one.rows.every((r) => r.dispatchDate! > D)).toBe(true);
    expect([two.rows.length, two.skipped, two.newVendors]).toEqual([3, 0, ['Demo Toolroom']]);
    expect(two.rows.every((r) => !r.dispatchDate)).toBe(true);
    expect([three.rows.length, three.skipped]).toEqual([6, 4]);
    expect([four.rows.length, four.skipped, four.newVendors.length]).toEqual([40, 0, 2]);
  });
});

/** Tabs of one browser: every message goes to all other tabs. */
function browser() {
  const tabs: ((m: DemoMessage) => void)[] = [];
  return () => {
    const backend = new MockBackend(createDemoState(D));
    const service = session(backend);
    const demo = new DemoControl(backend, service, (onMessage) => {
      tabs.push(onMessage);
      return { post: (m) => tabs.filter((t) => t !== onMessage).forEach((t) => t(JSON.parse(JSON.stringify(m)))) };
    });
    return { backend, service, demo };
  };
}

describe('demo control', () => {
  it('next day: a job becomes at risk, with the event and the alert of the daily job', async () => {
    const { demo, service, backend } = browser()();
    demo.loadScenario('calm'); // uses the real date
    const start = todayISO();
    expect(demo.nextDay()).toBeGreaterThan(0);
    expect(todayISO()).toBe(addDays(start, 1));
    expect(demo.getStatus()).toMatchObject({ scenario: 'calm', dayOffset: 1 });
    await service.signIn(DEMO_LOGINS.vendor.login, DEMO_LOGINS.vendor.password);
    expect((await service.listMyAlerts()).some((a) => a.type === 'at_risk')).toBe(true);
    expect(backend.state.activity.some((a) => a.type === 'became_at_risk' && a.jobId === 'po-262703701')).toBe(true);
    demo.restart();
    expect(todayISO()).toBe(start);
    expect(demo.getStatus().dayOffset).toBe(0);
  });

  it('simulated vendor steps follow the rules until everything is dispatched', async () => {
    const { demo, backend } = browser()();
    let steps = 0;
    while (steps < 2000 && (await demo.simulateVendorStep())) steps++;
    expect(steps).toBeLessThan(2000);
    expect(backend.state.jobs.every((j) => j.status === 'completed')).toBe(true);
    expect(await demo.simulateVendorStep()).toBeNull();
  });

  it('tabs share data and date, keep their own login; a new tab gets the running demo', async () => {
    const open = browser();
    const a = open();
    const b = open();
    await a.service.signIn(DEMO_LOGINS.admin.login, DEMO_LOGINS.admin.password);
    await b.service.signIn(DEMO_LOGINS.vendor.login, DEMO_LOGINS.vendor.password);
    a.demo.loadScenario('crisis');
    a.demo.nextDay();
    expect(b.demo.getStatus()).toMatchObject({ scenario: 'crisis', dayOffset: 1, epoch: 2 });
    const changed = jest.fn();
    a.service.onDataChanged(changed);
    const fresh = (await b.service.listMyJobs()).find((j) => j.status === 'new')!;
    await b.service.acceptJob(fresh.id);
    expect(changed).toHaveBeenCalledTimes(1); // applied once, not sent back
    expect((await a.service.getJob(fresh.id)).status).toBe('accepted');
    expect((await a.service.getCurrentUser())?.role).toBe('admin');
    const c = open();
    expect(c.demo.getStatus().scenario).toBe('crisis');
    expect(c.backend.state.jobs.find((j) => j.id === fresh.id)!.status).toBe('accepted');
  });
});
