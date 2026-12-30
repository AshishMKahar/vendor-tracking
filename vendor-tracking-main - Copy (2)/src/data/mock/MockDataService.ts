/**
 * MockDataService: in-memory implementation of the data interface (docs/data-interface.md §5).
 * Lets the whole UI run without a database. Data resets on app reload.
 *
 *  - MockBackend  = the shared "database" (state + change listeners). One per app; tests create one per test.
 *  - MockDataService = one logged-in session on a backend. Several sessions can share a backend
 *    (contract tests: vendor and admin at the same time, like two devices on Supabase).
 *
 * Note: the phone and the web app each have their own backend (own copy of the data).
 * Use the Supabase implementation (Phase 10) to see changes across devices.
 *
 * Rules come from rules.ts – the same functions the UI uses – so mock and UI never disagree.
 */
import {
  ActivityEvent, ActivityFilter, ActivityType, Alert, CompleteStageInput, CreatePurchaseOrderInput, DataError,
  DataService, DateRequest, DateRequestInput, ImportRecord, ImportResult, ImportRow, ImportSource, Job, JobDetail, JobFilter,
  ProgressUpdateInput, ProofFile, SalesOrderDetail, SalesOrderRef, STAGE_NAMES, Stage, Unsubscribe, Update, User,
  CreateVendorInput, Vendor, VendorCredentials, VendorSummary, DISPATCH_POSITION, StageName,
} from '../interface/types';
import {
  assertCanAddProgressUpdate, assertCanComplete, assertCanDecide, assertCanStart, assertCanWithdraw,
  computeVendorPerformance, dispatchedOn, generatePassword, isJobCompleted, isRepeatedEscalation, PERFORMANCE_PERIOD_DAYS, sameKey,
  validateCreatePurchaseOrder, validateCreateVendor, validateDateRequest, validateImportRows, VENDOR_ACTIVITY_TYPES,
  vendorUsername,
} from '../interface/rules';
import { activityText, buildVendorAlerts } from '../interface/texts';
import { addDays, nowISO, todayISO } from '../../utils/dates';
import { MockActivity, MockJob, MockState, MockUpdate, MockUser } from './state';

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

export interface MockOptions {
  /** Simulated network delay per call in ms [min, max]. Default [150, 400]; tests use [0, 0]. */
  delayMs?: [number, number];
}

// =====================================================================================
// Backend (shared data)
// =====================================================================================
export class MockBackend {
  state: MockState;
  private listeners = new Set<() => void>();
  private idCounter = 1;

  constructor(state: MockState) {
    this.state = state;
  }

  newId(prefix: string): string {
    return `${prefix}-${Date.now().toString(36)}-${this.idCounter++}`;
  }

  subscribe(cb: () => void): Unsubscribe {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  emit(): void {
    this.listeners.forEach((l) => l());
  }
}

// =====================================================================================
// Session
// =====================================================================================
export class MockDataService implements DataService {
  private user: User | null = null;
  private authListeners = new Set<(u: User | null) => void>();
  private delayMs: [number, number];

  constructor(private backend: MockBackend, options: MockOptions = {}) {
    this.delayMs = options.delayMs ?? [150, 400];
  }

  private get s(): MockState {
    return this.backend.state;
  }

  private async delay(): Promise<void> {
    const [min, max] = this.delayMs;
    if (max <= 0) return;
    await new Promise((r) => setTimeout(r, min + Math.random() * (max - min)));
  }

  // ---------- session ----------
  async signIn(login: string, password: string): Promise<User> {
    await this.delay();
    const u = this.s.users.find((x) => sameKey(x.email, login) || (x.username && sameKey(x.username, login)));
    if (!u || u.password !== password) throw new DataError('INVALID_LOGIN');
    const { password: _pw, username: _un, createdAt: _ca, passwordSetAt: _ps, ...user } = u;
    this.user = user;
    this.authListeners.forEach((l) => l(clone(user)));
    return clone(user);
  }

  async signOut(): Promise<void> {
    this.user = null;
    this.authListeners.forEach((l) => l(null));
  }

  async getCurrentUser(): Promise<User | null> {
    return this.user ? clone(this.user) : null;
  }

  onAuthChange(cb: (u: User | null) => void): Unsubscribe {
    this.authListeners.add(cb);
    return () => this.authListeners.delete(cb);
  }

  // ---------- access helpers ----------
  private requireUser(): User {
    if (!this.user) throw new DataError('NOT_ALLOWED', 'Not logged in');
    return this.user;
  }
  private requireVendor(): User & { vendorId: string } {
    const u = this.requireUser();
    if (u.role !== 'vendor' || !u.vendorId) throw new DataError('NOT_ALLOWED', 'Only vendors can do this');
    return u as User & { vendorId: string };
  }
  private requireAdmin(): User {
    const u = this.requireUser();
    if (u.role !== 'admin') throw new DataError('NOT_ALLOWED', 'Only the purchase team can do this');
    return u;
  }

  private vendorIdOf(job: MockJob): string {
    return this.s.salesOrders.find((so) => so.id === job.salesOrderId)!.vendorId;
  }
  private canSee(job: MockJob): boolean {
    const u = this.requireUser();
    return u.role === 'admin' || this.vendorIdOf(job) === u.vendorId;
  }
  /** Read access: a job the user cannot see does not exist for them (NOT_FOUND). */
  private visibleJob(jobId: string): MockJob {
    const job = this.s.jobs.find((j) => j.id === jobId);
    if (!job || !this.canSee(job)) throw new DataError('NOT_FOUND');
    return job;
  }
  /** Write access for vendors: unknown id → NOT_FOUND, another vendor's job → NOT_ALLOWED. */
  private ownJob(jobId: string): MockJob {
    const vendor = this.requireVendor();
    const job = this.s.jobs.find((j) => j.id === jobId);
    if (!job) throw new DataError('NOT_FOUND');
    if (this.vendorIdOf(job) !== vendor.vendorId) throw new DataError('NOT_ALLOWED');
    return job;
  }
  private ownStage(stageId: string): { job: MockJob; stage: MockJob['stages'][number] } {
    this.requireVendor();
    const job = this.s.jobs.find((j) => j.stages.some((st) => st.id === stageId));
    if (!job) throw new DataError('NOT_FOUND');
    this.ownJob(job.id);
    return { job, stage: job.stages.find((st) => st.id === stageId)! };
  }

  // ---------- mapping stored → interface types ----------
  private salesOrderRef(salesOrderId: string): SalesOrderRef {
    const so = this.s.salesOrders.find((x) => x.id === salesOrderId)!;
    const vendor = this.s.vendors.find((v) => v.id === so.vendorId)!;
    return { id: so.id, soNumber: so.soNumber, vendorId: vendor.id, vendorName: vendor.name };
  }

  /** entries of each job, built once per list, so a list isn't scanned again for every PO */
  private byJob = new WeakMap<object, { size: number; map: Map<string, unknown[]> }>();

  private ofJob<T extends { jobId: string }>(list: T[], jobId: string): T[] {
    let index = this.byJob.get(list);
    if (!index || index.size !== list.length) {
      index = { size: list.length, map: new Map() };
      for (const item of list) {
        const group = index.map.get(item.jobId);
        if (group) group.push(item); else index.map.set(item.jobId, [item]);
      }
      this.byJob.set(list, index);
    }
    return [...((index.map.get(jobId) as T[] | undefined) ?? [])];
  }

  private toJob(j: MockJob): Job {
    const so = this.salesOrderRef(j.salesOrderId);
    const updates = this.ofJob(this.s.updates, j.id);
    const stages: Stage[] = j.stages.map((st) => ({
      ...st,
      proofCount: updates.filter((u) => u.stageId === st.id).reduce((n, u) => n + u.media.length, 0),
    }));
    const lastUpdateAt = updates.map((u) => u.createdAt).sort().at(-1);
    const requests = this.ofJob(this.s.dateRequests, j.id);
    const pending = requests.find((r) => r.status === 'pending');
    const latestRequest = requests.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    // latest vendor action: acceptance, updates, and vendor activity events (stage start, date request, …)
    const vendorEvents = this.ofJob(this.s.activity, j.id).filter((a) => VENDOR_ACTIVITY_TYPES.includes(a.type)).map((a) => a.createdAt);
    const lastVendorActivityAt = [j.acceptedAt, lastUpdateAt, ...vendorEvents].filter((x): x is string => !!x).sort().at(-1);
    return clone({
      id: j.id, poNumber: j.poNumber, salesOrder: so, vendorId: so.vendorId, vendorName: so.vendorName,
      part: j.part, quantity: j.quantity, poDate: j.poDate, dispatchDate: j.dispatchDate,
      originalDispatchDate: j.originalDispatchDate, status: j.status, acceptedAt: j.acceptedAt, stages,
      lastUpdateAt, lastVendorActivityAt,
      reviewedAt: this.user?.role === 'admin' ? j.reviewedAt : undefined, // purchase-team information
      pendingDateRequest: pending, latestDateRequest: latestRequest, specifications: j.specifications,
    });
  }

  private toUpdate(u: MockUpdate): Update {
    const job = this.s.jobs.find((j) => j.id === u.jobId)!;
    const stage = job.stages.find((st) => st.id === u.stageId)!;
    return clone({ id: u.id, stageId: u.stageId, stageName: stage.name, createdAt: u.createdAt, comment: u.comment, isCompletion: u.isCompletion, media: u.media });
  }

  private toActivity(a: MockActivity): ActivityEvent {
    const job = this.s.jobs.find((j) => j.id === a.jobId)!;
    const so = this.salesOrderRef(job.salesOrderId);
    return {
      id: a.id, type: a.type, jobId: a.jobId, poNumber: job.poNumber, soNumber: so.soNumber,
      vendorId: so.vendorId, vendorName: so.vendorName, text: a.text, createdAt: a.createdAt, mediaCount: a.mediaCount,
      stageName: a.stageName,
    };
  }

  /** The vendor's login user (one per vendor for now). */
  private loginUserOf(vendorId: string): MockUser | undefined {
    return this.s.users.find((u) => u.role === 'vendor' && u.vendorId === vendorId);
  }

  /** Vendor as the interface returns it; `login` only for the purchase team (C5). */
  private vendorPublic(v: Vendor, includeLogin: boolean): Vendor {
    const copy = clone(v);
    delete copy.login;
    const u = includeLogin ? this.loginUserOf(v.id) : undefined;
    if (u) {
      const since = u.createdAt ?? nowISO();
      copy.login = { username: u.username ?? u.email, createdAt: since, passwordSetAt: u.passwordSetAt ?? since };
    }
    return copy;
  }

  private log(type: ActivityType, jobId: string, text: string, extra: { mediaCount?: number; stageName?: StageName } = {}): void {
    this.s.activity.push({ id: this.backend.newId('a'), type, jobId, text, createdAt: nowISO(), ...extra });
  }

  // =====================================================================================
  // vendor app
  // =====================================================================================
  async listMyJobs(): Promise<Job[]> {
    await this.delay();
    const vendor = this.requireVendor();
    return this.s.jobs
      .filter((j) => this.vendorIdOf(j) === vendor.vendorId)
      .map((j) => this.toJob(j));
  }

  async getMyVendorProfile(): Promise<Vendor> {
    await this.delay();
    const vendor = this.requireVendor();
    return this.vendorPublic(this.s.vendors.find((v) => v.id === vendor.vendorId)!, false);
  }

  async listMyAlerts(): Promise<Alert[]> {
    await this.delay();
    const vendor = this.requireVendor();
    const mine = this.s.jobs.filter((j) => this.vendorIdOf(j) === vendor.vendorId);
    const ids = new Set(mine.map((j) => j.id));
    return buildVendorAlerts(
      mine.map((j) => this.toJob(j)),
      this.s.activity.filter((a) => ids.has(a.jobId)).map((a) => this.toActivity(a)),
      clone(this.s.dateRequests.filter((r) => ids.has(r.jobId))),
      todayISO(),
    );
  }

  async acceptJob(jobId: string): Promise<void> {
    await this.delay();
    const job = this.ownJob(jobId);
    if (job.status !== 'new') throw new DataError('ALREADY_ACCEPTED');
    job.status = 'accepted';
    job.acceptedAt = nowISO();
    this.log('job_accepted', job.id, activityText.jobAccepted());
    this.backend.emit();
  }

  async startStage(stageId: string, startDate?: string): Promise<void> {
    await this.delay();
    const { job, stage } = this.ownStage(stageId);
    const today = todayISO();
    const sop = startDate ?? today;
    assertCanStart(this.toJob(job), this.toJob(job).stages.find((x) => x.id === stageId)!, sop, today);
    stage.status = 'in_progress';
    stage.startDate = sop;
    job.status = 'in_progress';
    this.log('stage_started', job.id, activityText.stageStarted(stage.name, sop), { stageName: stage.name });
    this.backend.emit();
  }

  async addProgressUpdate(input: ProgressUpdateInput): Promise<void> {
    await this.delay();
    const { job, stage } = this.ownStage(input.stageId);
    const view = this.toJob(job);
    assertCanAddProgressUpdate(view, view.stages.find((x) => x.id === stage.id)!, input.proof);
    this.addUpdate(job, stage.id, input.proof, input.comment, false);
    this.log('progress_update', job.id, activityText.progressUpdate(stage.name, input.proof.kind), { mediaCount: 1, stageName: stage.name });
    this.backend.emit();
  }

  async completeStage(input: CompleteStageInput): Promise<void> {
    await this.delay();
    const { job, stage } = this.ownStage(input.stageId);
    const view = this.toJob(job);
    assertCanComplete(view, view.stages.find((x) => x.id === stage.id)!, input.proof);
    this.addUpdate(job, stage.id, input.proof, input.comment, true);
    stage.status = 'completed';
    stage.endDate = todayISO();
    if (stage.position === DISPATCH_POSITION) {
      job.status = 'completed';
      this.closePendingRequests(job.id);
    }
    this.log('stage_completed', job.id, activityText.stageCompleted(stage.name, 1, input.proof.kind), { mediaCount: 1, stageName: stage.name });
    this.backend.emit();
  }

  /** A completed job cannot move any more: its open date request is rejected. */
  private closePendingRequests(jobId: string): void {
    for (const r of this.s.dateRequests.filter((x) => x.jobId === jobId && x.status === 'pending')) {
      r.status = 'rejected';
      r.decidedAt = nowISO();
      r.decisionComment = 'Job completed';
      this.log('date_request_rejected', jobId, activityText.dateRequestRejected(r));
    }
  }

  private addUpdate(job: MockJob, stageId: string, proof: ProofFile, comment: string | undefined, isCompletion: boolean): void {
    const createdAt = nowISO();
    this.s.updates.push({
      id: this.backend.newId('up'), jobId: job.id, stageId, createdAt, comment: comment?.trim() || undefined, isCompletion,
      media: [{ id: this.backend.newId('m'), url: proof.uri, kind: proof.kind, takenAt: proof.takenAt || createdAt, location: proof.location }],
    });
  }

  async requestDispatchDateChange(input: DateRequestInput): Promise<DateRequest> {
    await this.delay();
    const job = this.ownJob(input.jobId);
    validateDateRequest(this.toJob(job), input, todayISO());
    const request: DateRequest = {
      id: this.backend.newId('dr'), jobId: job.id, currentDate: job.dispatchDate, requestedDate: input.requestedDate,
      reason: input.reason, comment: input.comment?.trim() || undefined, status: 'pending', createdAt: nowISO(),
    };
    this.s.dateRequests.push(request);
    this.log('date_request_created', job.id, activityText.dateRequestCreated(request));
    this.backend.emit();
    return clone(request);
  }

  async withdrawDispatchDateRequest(requestId: string): Promise<void> {
    await this.delay();
    const request = this.s.dateRequests.find((r) => r.id === requestId);
    if (!request) throw new DataError('NOT_FOUND');
    this.ownJob(request.jobId);
    assertCanWithdraw(request);
    request.status = 'withdrawn';
    request.decidedAt = nowISO();
    this.log('date_request_withdrawn', request.jobId, activityText.dateRequestWithdrawn(request));
    this.backend.emit();
  }

  // =====================================================================================
  // both
  // =====================================================================================
  async getJob(jobId: string): Promise<JobDetail> {
    await this.delay();
    const j = this.visibleJob(jobId);
    const job = this.toJob(j);
    const vendor = this.s.vendors.find((v) => v.id === job.vendorId)!;
    const updates = this.ofJob(this.s.updates, j.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((u) => this.toUpdate(u));
    const dateRequests = clone(this.ofJob(this.s.dateRequests, j.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { ...job, vendor: this.vendorPublic(vendor, this.requireUser().role === 'admin'), updates, dateRequests };
  }

  async getSalesOrder(soNumber: string): Promise<SalesOrderDetail> {
    await this.delay();
    const u = this.requireUser();
    const so = this.s.salesOrders.find((x) => sameKey(x.soNumber, soNumber));
    if (!so || (u.role !== 'admin' && so.vendorId !== u.vendorId)) throw new DataError('NOT_FOUND');
    const vendor = this.s.vendors.find((v) => v.id === so.vendorId)!;
    return {
      salesOrder: this.salesOrderRef(so.id),
      vendor: this.vendorPublic(vendor, u.role === 'admin'),
      jobs: this.s.jobs.filter((j) => j.salesOrderId === so.id).map((j) => this.toJob(j)),
    };
  }

  // =====================================================================================
  // admin portal
  // =====================================================================================
  async listAllJobs(filter: JobFilter = {}): Promise<Job[]> {
    await this.delay();
    this.requireAdmin();
    return this.s.jobs
      .map((j) => this.toJob(j))
      .filter((j) => !filter.vendorId || j.vendorId === filter.vendorId)
      .filter((j) => !filter.soNumbers?.length || filter.soNumbers.some((n) => sameKey(n, j.salesOrder.soNumber)))
      .filter((j) => filter.includeCompleted !== false || !isJobCompleted(j))
      .filter((j) => !filter.completedSince || !isJobCompleted(j) || (dispatchedOn(j) ?? '') >= filter.completedSince);
  }

  async decideDispatchDateRequest(requestId: string, decision: 'approve' | 'reject', comment?: string): Promise<void> {
    await this.delay();
    this.requireAdmin();
    const request = this.s.dateRequests.find((r) => r.id === requestId);
    if (!request) throw new DataError('NOT_FOUND');
    const job = this.s.jobs.find((j) => j.id === request.jobId)!;
    assertCanDecide(request, decision, comment, this.toJob(job), todayISO());
    request.status = decision === 'approve' ? 'approved' : 'rejected';
    request.decidedAt = nowISO();
    request.decisionComment = comment?.trim() || undefined;
    if (decision === 'approve') {
      job.dispatchDate = request.requestedDate;
      this.log('date_request_approved', job.id, activityText.dateRequestApproved(request));
    } else {
      this.log('date_request_rejected', job.id, activityText.dateRequestRejected(request));
    }
    this.backend.emit();
  }

  async markJobReviewed(jobId: string): Promise<void> {
    await this.delay();
    this.requireAdmin();
    const job = this.visibleJob(jobId);
    // "opened" covers everything the admin could see – even an update stamped later than our clock
    // (vendor phone clock ahead)
    const latest = this.toJob(job).lastVendorActivityAt;
    const now = nowISO();
    job.reviewedAt = latest && latest > now ? latest : now;
    this.backend.emit();
  }

  async removeVendor(vendorId: string): Promise<void> {
    await this.delay();
    this.requireAdmin();
    if (this.s.salesOrders.some((o) => o.vendorId === vendorId)) {
      throw new DataError('NOT_ALLOWED', 'This vendor has orders: turn off the app login instead');
    }
    this.s.vendors = this.s.vendors.filter((v) => v.id !== vendorId);
    this.s.users = this.s.users.filter((u) => u.vendorId !== vendorId);
    this.backend.emit();
  }

  async movePurchaseOrder(jobId: string, soNumber: string, vendorId: string): Promise<void> {
    await this.delay();
    this.requireAdmin();
    const job = this.visibleJob(jobId);
    let so = this.s.salesOrders.find((o) => sameKey(o.soNumber, soNumber));
    if (so && so.vendorId !== vendorId) throw new DataError('NOT_ALLOWED', 'This sales order belongs to another vendor');
    if (!so) {
      so = { id: this.backend.newId('so'), soNumber: soNumber.trim(), vendorId };
      this.s.salesOrders.push(so);
    }
    job.salesOrderId = so.id;
    this.backend.emit();
  }

  async restorePurchaseOrder(): Promise<void> {
    throw new DataError('NOT_ALLOWED', 'Cancelled purchase orders are only kept on the server');
  }

  async changePassword(current: string, next: string): Promise<void> {
    await this.delay();
    const me = this.s.users.find((u) => u.id === this.user?.id);
    if (!me || me.password !== current) throw new DataError('NOT_ALLOWED', 'The current password is wrong');
    me.password = next;
  }

  async escalateJob(jobId: string, note?: string): Promise<void> {
    await this.delay();
    this.requireAdmin();
    const job = this.visibleJob(jobId);
    if (isJobCompleted(this.toJob(job))) throw new DataError('NOT_ALLOWED', 'A completed PO cannot be escalated');
    if (isRepeatedEscalation(this.s.activity, job.id, nowISO())) return; // double click: logged once
    this.log('escalated', job.id, activityText.escalated(note?.trim() || undefined));
    this.backend.emit();
  }

  async listActivity(filter: ActivityFilter = {}): Promise<ActivityEvent[]> {
    await this.delay();
    this.requireAdmin();
    const list = this.s.activity
      .map((a) => this.toActivity(a))
      .filter((a) => !filter.jobId || a.jobId === filter.jobId)
      .filter((a) => !filter.soNumber || sameKey(a.soNumber, filter.soNumber))
      .filter((a) => !filter.types?.length || filter.types.includes(a.type))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return filter.limit ? list.slice(0, filter.limit) : list;
  }

  async listVendors(): Promise<VendorSummary[]> {
    await this.delay();
    this.requireAdmin();
    const today = todayISO();
    return this.s.vendors.map((v) => {
      const jobs = this.s.jobs.filter((j) => this.vendorIdOf(j) === v.id).map((j) => this.toJob(j));
      const ids = new Set(jobs.map((j) => j.id));
      const requests = clone(this.s.dateRequests.filter((r) => ids.has(r.jobId)));
      return { vendor: this.vendorPublic(v, true), ...computeVendorPerformance(jobs, today, requests) };
    });
  }

  async getVendor(vendorId: string): Promise<Vendor> {
    await this.delay();
    this.requireAdmin();
    const v = this.s.vendors.find((x) => x.id === vendorId);
    if (!v) throw new DataError('NOT_FOUND');
    return this.vendorPublic(v, true);
  }

  async createVendor(input: CreateVendorInput): Promise<Vendor> {
    await this.delay();
    this.requireAdmin();
    const clean = validateCreateVendor(input, this.s.vendors.map((v) => v.name));
    const vendor: Vendor = { id: this.backend.newId('v'), ...clean };
    this.s.vendors.push(vendor);
    this.backend.emit();
    return this.vendorPublic(vendor, true);
  }

  async createVendorLogin(vendorId: string): Promise<VendorCredentials> {
    await this.delay();
    this.requireAdmin();
    const vendor = this.s.vendors.find((v) => v.id === vendorId);
    if (!vendor) throw new DataError('NOT_FOUND');
    if (this.loginUserOf(vendorId)) throw new DataError('LOGIN_EXISTS');
    const taken = this.s.users.flatMap((u) => [u.email, ...(u.username ? [u.username] : [])]);
    const username = vendorUsername(vendor.name, taken);
    const password = generatePassword();
    const now = nowISO();
    this.s.users.push({
      id: this.backend.newId('u'), name: vendor.name, email: username, username, role: 'vendor', vendorId,
      password, createdAt: now, passwordSetAt: now,
    });
    this.backend.emit();
    return { username, password };
  }

  async resetVendorPassword(vendorId: string): Promise<VendorCredentials> {
    await this.delay();
    this.requireAdmin();
    if (!this.s.vendors.some((v) => v.id === vendorId)) throw new DataError('NOT_FOUND');
    const u = this.loginUserOf(vendorId);
    if (!u) throw new DataError('NO_LOGIN');
    u.password = generatePassword();
    u.passwordSetAt = nowISO();
    this.backend.emit();
    return { username: u.username ?? u.email, password: u.password };
  }

  async removeVendorLogin(vendorId: string): Promise<void> {
    await this.delay();
    this.requireAdmin();
    if (!this.s.vendors.some((v) => v.id === vendorId)) throw new DataError('NOT_FOUND');
    const u = this.loginUserOf(vendorId);
    if (!u) throw new DataError('NO_LOGIN');
    this.s.users.splice(this.s.users.indexOf(u), 1);
    this.backend.emit();
  }

  async createPurchaseOrder(input: CreatePurchaseOrderInput): Promise<Job> {
    await this.delay();
    this.requireAdmin();
    if (input.vendorId && !this.s.vendors.some((v) => v.id === input.vendorId)) throw new DataError('NOT_FOUND', 'Unknown vendor');
    const existingSos = this.s.salesOrders.map((so) => this.salesOrderRef(so.id));
    const { vendorId, existingSalesOrder } = validateCreatePurchaseOrder(input, existingSos, this.s.jobs.map((j) => j.poNumber));
    const salesOrderId = existingSalesOrder?.id ?? this.createSalesOrder(input.soNumber, vendorId);
    const job = this.insertJob({
      poNumber: input.poNumber.trim(), salesOrderId, part: input.part.trim(), quantity: input.quantity,
      poDate: input.poDate, dispatchDate: input.dispatchDate,
      specifications: input.specificationsFile || input.specificationsText?.trim()
        ? { fileUrl: input.specificationsFile?.uri, fileName: input.specificationsFile?.name, text: input.specificationsText?.trim() || undefined }
        : undefined,
    });
    this.backend.emit();
    return this.toJob(job);
  }

  async importPurchaseOrders(rows: ImportRow[], source: ImportSource = {}): Promise<ImportResult> {
    await this.delay();
    const user = this.requireAdmin();
    const existingSos = this.s.salesOrders.map((so) => this.salesOrderRef(so.id));
    const poSo = Object.fromEntries(this.s.jobs.map((j) => [j.poNumber.trim().toUpperCase(), this.salesOrderRef(j.salesOrderId).soNumber]));
    const issues = validateImportRows(rows, existingSos, this.s.jobs.map((j) => j.poNumber), {
      existingPoSalesOrders: poSo,
      completedPoNumbers: this.s.jobs.filter((j) => isJobCompleted(this.toJob(j))).map((j) => j.poNumber),
      existingPoDispatchDates: Object.fromEntries(this.s.jobs.map((j) => [j.poNumber.trim().toUpperCase(), j.dispatchDate])),
    });
    const bad = new Set(issues.map((i) => i.rowNumber));
    let created = 0;
    let updated = 0;
    const newVendors: { id: string; name: string }[] = [];

    for (const r of rows) {
      if (bad.has(r.rowNumber)) continue;
      const contact = r.supplierContact?.trim(); // a newer contact name replaces the saved one
      const known = contact ? this.s.vendors.find((v) => sameKey(v.name, r.supplier)) : undefined;
      if (known) known.contactPerson = contact;
      const existing = this.s.jobs.find((j) => sameKey(j.poNumber, r.poNumber));
      if (existing) {
        existing.part = r.part!.trim();
        existing.quantity = r.quantity!;
        existing.poDate = r.poDate!; // the dispatch date stays: it only changes through date requests (Q27)
        updated++;
        continue;
      }
      const so = this.s.salesOrders.find((x) => sameKey(x.soNumber, r.soNumber));
      let salesOrderId = so?.id;
      if (!salesOrderId) {
        // a vendor is only created when a new sales order really needs it: without login, the admin creates it in C5
        let vendor = this.s.vendors.find((v) => sameKey(v.name, r.supplier));
        if (!vendor) {
          vendor = { id: this.backend.newId('v'), name: r.supplier!.trim().replace(/\s+/g, ' '), contactPerson: r.supplierContact?.trim() || undefined };
          this.s.vendors.push(vendor);
          newVendors.push({ id: vendor.id, name: vendor.name });
        }
        salesOrderId = this.createSalesOrder(r.soNumber!, vendor.id);
      }
      this.insertJob({
        poNumber: r.poNumber!.trim(), salesOrderId, part: r.part!.trim(), quantity: r.quantity!,
        poDate: r.poDate!, dispatchDate: r.dispatchDate!,
      });
      created++;
    }
    // every import is recorded for the whole team (C4 "Recent imports", decided 23 Dec)
    this.s.imports.push({
      id: this.backend.newId('imp'), fileName: source.fileName?.trim() || 'Excel import', importedAt: nowISO(),
      importedBy: user.name, rowCount: rows.length, created, updated, skipped: bad.size, vendorsCreated: newVendors.length,
    });
    this.backend.emit();
    return { created, updated, skipped: bad.size, vendorsCreated: newVendors.length, newVendors, issues };
  }

  async listImports(limit?: number): Promise<ImportRecord[]> {
    await this.delay();
    this.requireAdmin();
    const list = [...this.s.imports].sort((a, b) => b.importedAt.localeCompare(a.importedAt));
    return clone(limit ? list.slice(0, limit) : list);
  }

  private createSalesOrder(soNumber: string, vendorId: string): string {
    const id = this.backend.newId('so');
    this.s.salesOrders.push({ id, soNumber: soNumber.trim(), vendorId });
    return id;
  }

  /** New PO with status new and all 13 stages; logs job_created (→ "new job" alert for the vendor). */
  private insertJob(p: Pick<MockJob, 'poNumber' | 'salesOrderId' | 'part' | 'quantity' | 'poDate' | 'dispatchDate' | 'specifications'>): MockJob {
    const id = this.backend.newId('po');
    const job: MockJob = {
      ...p, id, originalDispatchDate: p.dispatchDate, status: 'new', createdAt: nowISO(),
      stages: STAGE_NAMES.map((name, i) => ({ id: `${id}-s${String(i + 1).padStart(2, '0')}`, name, position: i + 1, status: 'not_started' })),
    };
    this.s.jobs.push(job);
    this.log('job_created', id, activityText.jobCreated(job));
    return job;
  }

  // =====================================================================================
  // live updates
  // =====================================================================================
  onDataChanged(cb: () => void): Unsubscribe {
    return this.backend.subscribe(cb);
  }
}
