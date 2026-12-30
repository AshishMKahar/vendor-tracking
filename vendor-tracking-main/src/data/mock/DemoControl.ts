/**
 * Remote control of the demo (docs/spike-plan.md): load a scenario, move to the next day, let a vendor do something.
 * NOT part of the DataService contract – it only exists for the in-memory mock (`demo` in src/data/index.ts is null
 * otherwise), so a real database never needs any of this.
 *
 * All tabs of one browser show the same demo: after every change a tab sends its data to the others. Each tab keeps its
 * own login, so the portal and the vendor app can be open next to each other.
 */
import { DataError, ProofFile, Unsubscribe, User, DISPATCH_POSITION } from '../interface/types';
import { computeHealth, currentStage } from '../interface/rules';
import { addDays, nowISO, setTodayOverride, timestampAt, todayISO } from '../../utils/dates';
import type { Channel } from '../../platform/broadcast';
import { dailyEvents } from './dailyJob';
import { MockBackend, MockDataService } from './MockDataService';
import { demoScenario, ScenarioId } from './scenarios';
import { demoMediaUrl, MockState } from './seed';

export interface DemoStatus {
  scenario: ScenarioId;
  /** days moved forward with "Next day" */
  dayOffset: number;
  /** changes whenever "today" or the whole data set changes → every screen must be drawn again */
  epoch: number;
  live: boolean;
}

export type DemoMessage =
  | { type: 'hello' }
  | { type: 'state'; state: MockState; scenario: ScenarioId; dayOffset: number; today: string | null; epoch: number };

/** A proof without a camera (drawn picture), for "Use a demo photo" and the simulated vendor. */
export function demoProof(stagePosition: number): ProofFile {
  return { uri: demoMediaUrl(stagePosition, Date.now(), 'photo'), kind: 'photo', mimeType: 'image/jpeg', takenAt: nowISO() };
}

/** Live mode: a vendor does something every … ms. */
export const LIVE_INTERVAL_MS = 7000;

export class DemoControl {
  private status: DemoStatus = { scenario: 'normal', dayOffset: 0, epoch: 0, live: false };
  private listeners = new Set<() => void>();
  private today: string | null = null;
  private applying = false; // data from another tab is being applied: do not send it back
  private touched = false; // this tab has shown or changed something itself
  private timer: ReturnType<typeof setInterval> | null = null;
  private channel: Channel<DemoMessage>;

  constructor(
    private backend: MockBackend,
    private service: MockDataService,
    open: (onMessage: (m: DemoMessage) => void) => Channel<DemoMessage> = () => ({ post: () => {} }),
    private random: () => number = Math.random,
  ) {
    this.channel = open((m) => this.receive(m));
    backend.subscribe(() => { if (!this.applying) { this.touched = true; this.send(); } });
    this.channel.post({ type: 'hello' }); // a tab that is already open answers with its data
  }

  getStatus = (): DemoStatus => this.status;

  subscribe = (cb: () => void): Unsubscribe => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };

  private setStatus(patch: Partial<DemoStatus>): void {
    this.status = { ...this.status, ...patch };
    this.listeners.forEach((l) => l());
  }

  // ---------- tabs ----------
  private send(): void {
    const { scenario, dayOffset, epoch } = this.status;
    this.channel.post({ type: 'state', state: this.backend.state, scenario, dayOffset, today: this.today, epoch });
  }

  private receive(m: DemoMessage): void {
    if (m.type === 'hello') {
      if (this.touched) this.send();
      return;
    }
    this.applying = true;
    this.touched = true;
    this.backend.state = m.state;
    this.today = m.today;
    setTodayOverride(m.today);
    this.service.dropUnknownUser();
    if (m.epoch !== this.status.epoch) this.setStatus({ scenario: m.scenario, dayOffset: m.dayOffset, epoch: m.epoch });
    this.backend.emit();
    this.applying = false;
  }

  // ---------- controls ----------
  loadScenario(id: ScenarioId): void {
    this.today = null;
    setTodayOverride(null);
    this.backend.state = demoScenario(id).build(todayISO());
    this.service.dropUnknownUser();
    this.setStatus({ scenario: id, dayOffset: 0, epoch: this.status.epoch + 1 });
    this.backend.emit();
  }

  restart(): void {
    this.loadScenario(this.status.scenario);
  }

  /** One day forward, incl. what the database job does every morning (reminders, at risk, late). Returns the new events. */
  nextDay(): number {
    const day = addDays(todayISO(), 1);
    this.today = day;
    setTodayOverride(day);
    const now = nowISO();
    const at = timestampAt(day) < now ? timestampAt(day) : now; // presented before 08:00: nothing from the future
    let count = 0;
    for (const job of this.backend.state.jobs) {
      for (const e of dailyEvents(job, day)) {
        this.backend.state.activity.push({ id: this.backend.newId('a'), type: e.type, jobId: job.id, text: e.text, createdAt: at });
        count++;
      }
    }
    this.setStatus({ dayOffset: this.status.dayOffset + 1, epoch: this.status.epoch + 1 });
    this.backend.emit();
    return count;
  }

  /**
   * A vendor does the next sensible thing on one open PO: accept, start a stage, send a photo, finish a stage or ask for
   * a new date. Goes through a normal vendor session, so all rules apply. Returns what happened (null = no open PO).
   */
  async simulateVendorStep(vendorId?: string): Promise<string | null> {
    const { state } = this.backend;
    const vendorOf = (salesOrderId: string) => state.salesOrders.find((s) => s.id === salesOrderId)!.vendorId;
    const open = state.jobs.filter((j) => j.status !== 'completed' && (!vendorId || vendorOf(j.salesOrderId) === vendorId));
    if (open.length === 0) return null;
    // a new PO is accepted first, then any open PO
    const job = open.find((j) => j.status === 'new') ?? open[Math.floor(this.random() * open.length)];
    const vendor = state.vendors.find((v) => v.id === vendorOf(job.salesOrderId))!;
    const user: User = { id: `sim-${vendor.id}`, name: vendor.name, email: '', role: 'vendor', vendorId: vendor.id };
    const session = new MockDataService(this.backend, { delayMs: [0, 0], actAs: user });
    const view = await session.getJob(job.id);
    const stage = currentStage(view.stages);
    const done = (what: string) => `${vendor.name}: ${what} · ${job.poNumber}`;
    if (job.status === 'new') {
      await session.acceptJob(job.id);
      return done('job accepted');
    }
    if (!stage) return null;
    if (stage.status !== 'in_progress') {
      await session.startStage(stage.id);
      return done(`${stage.name} started`);
    }
    const dice = this.random();
    const health = computeHealth(view);
    if ((health === 'late' || health === 'at_risk') && !view.pendingDateRequest && dice < 0.35) {
      const from = view.dispatchDate > todayISO() ? view.dispatchDate : todayISO();
      await session.requestDispatchDateChange({
        jobId: job.id, requestedDate: addDays(from, 3), reason: 'capacity_workload', comment: 'Needs three more days',
      });
      return done('asks for a new dispatch date');
    }
    const proof = demoProof(stage.position);
    if (dice < 0.6) {
      await session.addProgressUpdate({ stageId: stage.id, proof, comment: 'Work in progress' });
      return done(`progress photo, ${stage.name}`);
    }
    await session.completeStage({ stageId: stage.id, proof });
    if (stage.position < DISPATCH_POSITION) await session.startStage(view.stages[stage.position].id);
    return done(stage.position === DISPATCH_POSITION ? 'dispatched' : `${stage.name} completed`);
  }

  /** Vendors work on their own while you talk. Runs in the tab where it was switched on. */
  setLive(on: boolean, onStep?: (text: string) => void): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (on) {
      this.timer = setInterval(() => {
        this.simulateVendorStep()
          .then((text) => { if (text) onStep?.(text); })
          .catch((e) => { if (!(e instanceof DataError)) throw e; }); // e.g. the PO was changed in the same moment
      }, LIVE_INTERVAL_MS);
    }
    this.setStatus({ live: on });
  }
}
