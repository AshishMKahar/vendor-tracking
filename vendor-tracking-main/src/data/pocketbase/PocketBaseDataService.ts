/**
 * DataService on PocketBase: login, reading, saving and live updates.
 *
 * It loads every record the server lets this user see, then lets MockDataService shape it, so lists, alerts and
 * statistics behave exactly as with mock data. The server's access rules decide what a user gets.
 * Fine for a pilot; with thousands of POs, replace this with targeted queries.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import PocketBase, { AsyncAuthStore, RecordModel } from 'pocketbase';
import { Alert, Platform } from 'react-native';
import RNEventSource from 'react-native-sse';
import { ActivityEvent, CreateVendorInput, DataError, DataService, messageFor, Unsubscribe, User, Vendor, VendorCredentials } from '../interface/types';
import { getPushToken } from '../../platform/push';
import { authStorage } from '../../platform/authStorage';
import { QueuedUpload, uploadQueue } from '../../platform/uploadQueue';
import { MockBackend, MockDataService } from '../mock/MockDataService';
import type { MockState } from '../mock/state';

// Phones have no built-in EventSource, which live updates need.
if (typeof (globalThis as any).EventSource === 'undefined') (globalThis as any).EventSource = RNEventSource;

const AUTH_KEY = 'pb_auth';
/** The push token the server has for this phone. */
const PUSH_KEY = 'vt_push_token';
/** Renew the login token at most this often while the app is in use. */
const REFRESH_MS = 3_600_000;
/** Never keep the start screen waiting longer than this for the server. */
const RESTORE_MS = 8_000;
/** A load that takes longer than this fails, so a screen never spins forever. */
const LOAD_MS = 30_000;
/** PocketBase signs in by email; generated vendor usernames are stored as username@vendor.local. */
const LOGIN_DOMAIN = '@vendor.local';
const toEmail = (login: string) => (login.includes('@') ? login : `${login}${LOGIN_DOMAIN}`);
const toUsername = (email: string) => (email.endsWith(LOGIN_DOMAIN) ? email.slice(0, -LOGIN_DOMAIN.length) : email);
interface LoginRow { id: string; email: string; name: string; vendorId: string; created: string; updated: string }
/** Reload after this long even without a change, because file links expire. */
const CACHE_MS = 60_000;
/** The activity log is loaded this far back (escalations always); "load older" adds as much again. */
const ACTIVITY_DAYS = 180;
/** An Excel import is sent in pieces, so no single server transaction gets long. */
const IMPORT_CHUNK = 100;
/** A proof upload is tried again after these waits; then it is queued. Queued ones are retried this often. */
const UPLOAD_RETRY_MS = [2_000, 5_000];
const QUEUE_RETRY_MS = 30_000;
const LIVE = ['vendors', 'sales_orders', 'jobs', 'job_reviews', 'stages', 'updates', 'date_requests', 'activity', 'imports'];

/** PocketBase writes "2026-12-25 07:55:00.000Z"; the app compares ISO strings with a "T". */
const iso = (v: string) => (v ? v.replace(' ', 'T') : undefined);
const opt = (v: string) => v || undefined;

/** "video/quicktime" → "proof.mov", so the file name matches what is inside */
function videoName(type: string): string {
  const format = type.split(';')[0];
  return `proof.${({ 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/3gpp': '3gp' } as Record<string, string>)[format] ?? 'mp4'}`;
}

/** 403 = not allowed; any other refusal is shown with the server's own words. */
function serverError(e: any): DataError {
  if (!e?.status) return new DataError('OFFLINE');
  return new DataError(e.status === 403 ? 'NOT_ALLOWED' : 'REJECTED', e.response?.message);
}

function toUser(r: RecordModel): User {
  return { id: r.id, name: r.name || r.email, email: r.email, role: r.role, vendorId: opt(r.vendor) };
}

export class PocketBaseDataService implements DataService {
  private pb: PocketBase;
  private restored: Promise<string | null>;
  private cache: { at: number; mock: Promise<MockDataService> } | null = null;
  private listeners = new Set<() => void>();
  private refreshedAt = 0;
  /** registering and forgetting run one after the other */
  private pushQueue: Promise<void> = Promise.resolve();
  private liveTimer: ReturnType<typeof setTimeout> | undefined;
  private activityDays = ACTIVITY_DAYS;
  /** one id per photo or video, kept while the app runs, so pressing "send" again can't save it twice */
  private uploadIds = new Map<string, string>();
  private flushing = false;
  private queueTimer?: ReturnType<typeof setTimeout>;
  /** order of the last live event and of the last time the screens were told to reload */
  private seq = 0;
  private eventAt = 0;
  private toldAt = 0;
  /** cancelled POs are not in the app's data, so their "cancelled" entry is added to the activity log here */
  private cancelled = new WeakMap<MockDataService, ActivityEvent[]>();

  constructor(url: string) {
    this.restored = authStorage.get(AUTH_KEY).catch(() => null); // unreadable storage = logged out
    const store = new AsyncAuthStore({
      save: (value) => authStorage.set(AUTH_KEY, value),
      clear: () => authStorage.remove(AUTH_KEY),
      initial: this.restored,
    });
    this.pb = new PocketBase(url, store);
    this.pb.autoCancellation(false); // several screens ask for the same data at once
  }

  // ---------- session ----------
  private get user(): User | null {
    const r = this.pb.authStore.record;
    return this.pb.authStore.isValid && r ? toUser(r) : null;
  }

  async signIn(email: string, password: string): Promise<User> {
    this.cache = null;
    const typed = toEmail(email.trim());
    const auth = (login: string) => this.pb.collection('users').authWithPassword(login, password);
    try {
      // logins are stored in lower case; an older account may still have capitals, so try as typed too
      const res = await auth(typed.toLowerCase()).catch((e) => {
        if (e?.status !== 400 || typed === typed.toLowerCase()) throw e;
        return auth(typed);
      });
      this.refreshedAt = Date.now();
      void this.listen().catch(() => {}); // a live-update problem must not look like, or delay, the login
      void this.registerPush();
      void this.flushUploads();
      return toUser(res.record);
    } catch (e: any) {
      if (e?.status === 400) throw new DataError('INVALID_LOGIN');
      if (e?.status === 429) throw new DataError('TOO_MANY_ATTEMPTS');
      throw new DataError(e?.status ? 'SERVER_ERROR' : 'OFFLINE');
    }
  }

  /** 13: renew the token; if the server no longer accepts it, log out so the app shows the login page. */
  private async refresh(): Promise<void> {
    this.refreshedAt = Date.now();
    try {
      await this.pb.collection('users').authRefresh();
    } catch (e: any) {
      this.endIfRejected(e);
    }
  }

  private endIfRejected(e: any): void {
    if ([401, 403, 404].includes(e?.status)) {
      this.cache = null;
      this.pb.authStore.clear();
    }
  }

  /** Tells the server where to send this user's messages. Never blocks or breaks the login. */
  private async registerPush(): Promise<void> {
    const token = await getPushToken().catch(() => null);
    if (!token) return;
    await this.queuePush(async () => {
      if (!this.user) return;
      await AsyncStorage.setItem(PUSH_KEY, token);
      await this.pb.send('/api/vt/registerPush', { method: 'POST', body: { data: JSON.stringify({ token }) } });
    });
  }

  /** A signed-out phone must get no more messages. If the server can't be reached, it is tried at the next app start. */
  private forgetPush(): Promise<void> {
    return this.queuePush(async () => {
      const token = await AsyncStorage.getItem(PUSH_KEY);
      if (!token) return;
      await this.pb.send('/api/push/forget', { method: 'POST', body: { token } });
      await AsyncStorage.removeItem(PUSH_KEY);
    });
  }

  private queuePush(job: () => Promise<void>): Promise<void> {
    this.pushQueue = this.pushQueue.then(job).catch((e) => console.warn('Push update failed:', e));
    return this.pushQueue;
  }

  async signOut(): Promise<void> {
    await this.pb.realtime.unsubscribe().catch(() => {});
    clearTimeout(this.liveTimer);
    this.pb.authStore.clear();
    this.cache = null;
    void this.forgetPush();
  }

  async getCurrentUser(): Promise<User | null> {
    await this.restored;
    await new Promise((r) => setTimeout(r, 0)); // let the store take over the saved login
    if (this.user) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([this.refresh(), new Promise<void>((r) => { timer = setTimeout(r, RESTORE_MS); })]);
      clearTimeout(timer);
    }
    if (this.user) {
      void this.listen().catch(() => {});
      void this.registerPush();
      void this.flushUploads();
    } else {
      void this.forgetPush();
    }
    return this.user;
  }

  onAuthChange(cb: (user: User | null) => void): Unsubscribe {
    return this.pb.authStore.onChange(() => cb(this.user));
  }

  // ---------- live updates ----------
  private changed = () => {
    this.toldAt = ++this.seq;
    this.cache = null;
    this.listeners.forEach((l) => l());
  };

  /** One save or import sends many live events: reload once, after they have stopped. */
  private liveChange = () => {
    this.eventAt = ++this.seq;
    clearTimeout(this.liveTimer);
    // after an own save the screens have already reloaded: don't load everything a second time
    this.liveTimer = setTimeout(() => { if (this.eventAt > this.toldAt) this.changed(); }, 500);
  };

  private async listen(): Promise<void> {
    await this.pb.realtime.unsubscribe();
    const role = this.user?.role;
    const names = LIVE.filter((n) => role === 'admin' || !['job_reviews', 'imports'].includes(n));
    await Promise.all(names.map((n) => this.pb.collection(n).subscribe('*', this.liveChange)));
  }

  onDataChanged(cb: () => void): Unsubscribe {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  // ---------- loading ----------
  private data(): Promise<MockDataService> {
    if (!this.user) {
      if (this.pb.authStore.token) this.pb.authStore.clear(); // expired
      return Promise.reject(new DataError('NOT_ALLOWED', 'Not logged in'));
    }
    if (Date.now() - this.refreshedAt > REFRESH_MS) void this.refresh();
    if (!this.cache || Date.now() - this.cache.at > CACHE_MS) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const limit = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Load timed out')), LOAD_MS); });
      const mock = Promise.race([this.load(), limit]).finally(() => clearTimeout(timer)).catch((e) => {
        this.cache = null;
        this.endIfRejected(e);
        throw new DataError('OFFLINE');
      });
      this.cache = { at: Date.now(), mock };
    }
    return this.cache.mock;
  }

  /** A copy for one save: the app's rules change it while checking, so nobody else may read it afterwards. */
  private copy(): Promise<MockDataService> {
    const copy = this.data();
    this.cache = null;
    return copy;
  }

  /** Only what one PO needs (a vendor opening or reloading a job page). */
  private async loadJob(jobId: string): Promise<MockDataService> {
    if (!this.user) await this.data(); // ends the session with the usual error
    try {
      return await this.load(jobId);
    } catch (e: any) {
      if (e?.status === 404) throw new DataError('NOT_FOUND');
      this.endIfRejected(e);
      throw new DataError('OFFLINE');
    }
  }

  async setSpecificationFile(jobId: string, file: { uri: string; name: string }): Promise<void> {
    await this.save('setSpec', { jobId }, undefined, { uri: file.uri, name: file.name, type: 'application/pdf' });
  }

  loadOlderActivity(): void {
    this.activityDays += ACTIVITY_DAYS;
    this.changed();
  }

  private async load(jobId?: string): Promise<MockDataService> {
    const user = this.user!;
    const all = (name: string, filter?: string) => this.pb.collection(name).getFullList(filter ? { filter } : undefined);
    const by = (field: string, value: string) => this.pb.filter(`${field} = {:v}`, { v: value });
    const one = jobId ? await this.pb.collection('jobs').getOne(jobId) : undefined;
    const order = one ? await this.pb.collection('sales_orders').getOne(one.salesOrder) : undefined;
    const ofJob = one && by('job', one.id);
    const adminOnly = (name: string, filter?: string) => (user.role === 'admin' ? all(name, filter) : Promise.resolve([] as RecordModel[]));
    const stageList = all('stages', ofJob);
    const [vendors, orders, jobs, reviews, stages, updates, requests, activity, imports, fileToken] = await Promise.all([
      all('vendors', order && by('id', order.vendor)), order ? [order] : all('sales_orders'), one ? [one] : all('jobs'),
      adminOnly('job_reviews', ofJob), stageList,
      one ? stageList.then((list) => (list.length ? all('updates', list.map((s) => by('stage', s.id)).join(' || ')) : [])) : all('updates'),
      all('date_requests', ofJob),
      all('activity', ofJob ?? this.pb.filter('created >= {:since} || type = "escalated"',
        { since: new Date(Date.now() - this.activityDays * 86_400_000) })),
      one ? Promise.resolve([] as RecordModel[]) : adminOnly('imports'), this.pb.files.getToken(),
    ]);
    const fileUrl = (r: RecordModel, file: string) => this.pb.files.getURL(r, file, { token: fileToken });
    const logins = user.role === 'admin' && !jobId
      ? ((await this.pb.send('/api/vt/listUsers', { method: 'POST', body: { data: '{}' } })) as { users: LoginRow[] }).users
      : [];
    const jobOfStage = new Map<string, string>(stages.map((s) => [s.id, s.job]));

    const stagesOf = new Map<string, RecordModel[]>();
    for (const s of stages) stagesOf.set(s.job, [...(stagesOf.get(s.job) ?? []), s]);
    const reviewOf = new Map<string, string>(reviews.map((r) => [r.job, r.reviewedAt]));

    const live = new Set(jobs.filter((j) => !j.cancelledAt).map((j) => j.id)); // cancelled POs are hidden
    const state = {
      users: [
        { ...user, password: 'local' },
        ...logins.map((l) => ({
          id: l.id, name: l.name, email: l.email, username: toUsername(l.email), role: 'vendor', vendorId: l.vendorId,
          password: '', createdAt: iso(l.created), passwordSetAt: iso(l.updated),
        })),
      ],
      vendors: vendors.map((v) => ({
        id: v.id, name: v.name, contactPerson: opt(v.contactPerson), phone: opt(v.phone), email: opt(v.email),
        address: opt(v.address),
      })),
      salesOrders: orders.map((o) => ({ id: o.id, soNumber: o.soNumber, vendorId: o.vendor })),
      jobs: jobs.filter((j) => !j.cancelledAt).map((j) => ({
        id: j.id, poNumber: j.poNumber, salesOrderId: j.salesOrder, part: j.part, quantity: j.quantity,
        poDate: j.poDate, dispatchDate: j.dispatchDate, originalDispatchDate: j.originalDispatchDate,
        status: j.status, acceptedAt: iso(j.acceptedAt), createdAt: iso(j.created)!,
        reviewedAt: iso(reviewOf.get(j.id) ?? ''),
        specifications: j.specificationsText || j.specificationsFile ? {
          text: opt(j.specificationsText), fileName: opt(j.specificationsFile),
          fileUrl: j.specificationsFile ? fileUrl(j, j.specificationsFile) : undefined,
        } : undefined,
        stages: (stagesOf.get(j.id) ?? []).sort((a, b) => a.position - b.position).map((s) => ({
          id: s.id, name: s.name, position: s.position, status: s.status, startDate: opt(s.startDate), endDate: opt(s.endDate),
        })),
      })),
      updates: updates.filter((u) => live.has(jobOfStage.get(u.stage)!)).map((u) => ({
        id: u.id, jobId: jobOfStage.get(u.stage)!, stageId: u.stage, createdAt: iso(u.created)!, comment: opt(u.comment),
        isCompletion: u.isCompletion,
        media: [{
          id: u.id, url: fileUrl(u, u.media), kind: /\.(mp4|mov|webm|3gp)$/i.test(u.media) ? 'video' : 'photo',
          takenAt: iso(u.takenAt) ?? iso(u.created)!,
          location: u.lat || u.lng ? { lat: u.lat, lng: u.lng } : undefined,
        }],
      })),
      dateRequests: requests.filter((r) => live.has(r.job)).map((r) => ({
        id: r.id, jobId: r.job, currentDate: r.currentDate, requestedDate: r.requestedDate, reason: r.reason,
        comment: opt(r.comment), status: r.status, createdAt: iso(r.created)!, decidedAt: iso(r.decidedAt),
        decisionComment: opt(r.decisionComment),
      })),
      activity: activity.filter((a) => live.has(a.job)).map((a) => ({
        id: a.id, type: a.type, jobId: a.job, text: a.text, createdAt: iso(a.created)!,
        mediaCount: a.mediaCount || undefined, stageName: opt(a.stageName),
      })),
      imports: imports.map((i) => ({
        id: i.id, fileName: i.fileName, importedAt: iso(i.created)!, importedBy: i.importedBy, rowCount: i.rowCount,
        created: i.created_count, updated: i.updated_count, skipped: i.skipped, vendorsCreated: i.vendorsCreated, skippedDetails: opt(i.skippedDetails),
      })),
    } as unknown as MockState;

    const mock = new MockDataService(new MockBackend(state), { delayMs: [0, 0] });
    await mock.signIn(user.email, 'local');
    this.cancelled.set(mock, jobs.filter((j) => j.cancelledAt).map((j) => {
      const so = orders.find((o) => o.id === j.salesOrder);
      return {
        id: `cancel-${j.id}`, type: 'po_cancelled' as const, jobId: j.id, poNumber: j.poNumber, soNumber: so?.soNumber ?? '',
        vendorId: so?.vendor ?? '', vendorName: vendors.find((v) => v.id === so?.vendor)?.name ?? '',
        text: `PO cancelled · ${j.cancelReason}`, createdAt: iso(j.cancelledAt)!,
      };
    }));
    return mock;
  }

  // ---------- purchase team: vendors, logins, edit / cancel PO ----------
  async team<T = { id?: string }>(action: 'saveVendor' | 'listUsers' | 'createUser' | 'resetPassword' | 'deleteUser' | 'editPo' | 'cancelPo' | 'movePo' | 'restorePo' | 'removeVendor', data: object): Promise<T> {
    try {
      const res = await this.pb.send(`/api/vt/${action}`, { method: 'POST', body: { data: JSON.stringify(data) } });
      if (action !== 'listUsers') this.changed();
      return res as T;
    } catch (e: any) {
      throw serverError(e);
    }
  }

  // ---------- vendors and logins (vendor pages) ----------
  // The app's own rules run first on a fresh copy of the data, then the server checks again and saves.
  createVendor = async (input: CreateVendorInput): Promise<Vendor> => {
    const vendor = await (await this.copy()).createVendor(input);
    const { id: _local, login: _login, ...fields } = vendor;
    const res = await this.team('saveVendor', fields);
    return { ...vendor, id: res.id! };
  };

  createVendorLogin = async (vendorId: string): Promise<VendorCredentials> => {
    const check = await this.copy();
    const vendor = await check.getVendor(vendorId);
    const credentials = await check.createVendorLogin(vendorId);
    await this.team('createUser', {
      email: toEmail(credentials.username), password: credentials.password, name: vendor.name, vendorId,
    });
    return credentials;
  };

  resetVendorPassword = async (vendorId: string): Promise<VendorCredentials> => {
    const check = await this.copy();
    const credentials = await check.resetVendorPassword(vendorId);
    const { users } = await this.team<{ users: LoginRow[] }>('listUsers', {});
    const login = users.find((u) => u.vendorId === vendorId && toUsername(u.email) === credentials.username);
    if (!login) throw new DataError('NO_LOGIN');
    await this.team('resetPassword', { userId: login.id, password: credentials.password });
    return credentials;
  };

  removeVendorLogin = async (vendorId: string): Promise<void> => {
    const { users } = await this.team<{ users: LoginRow[] }>('listUsers', {});
    const logins = users.filter((u) => u.vendorId === vendorId);
    if (!logins.length) throw new DataError('NO_LOGIN');
    for (const login of logins) await this.team('deleteUser', { userId: login.id });
  };

  removeVendor = async (vendorId: string): Promise<void> => { await this.team('removeVendor', { vendorId }); };
  movePurchaseOrder = async (jobId: string, soNumber: string, vendorId: string): Promise<void> => {
    await this.team('movePo', { jobId, soNumber, vendorId });
  };
  restorePurchaseOrder = async (jobId: string): Promise<void> => { await this.team('restorePo', { jobId }); };
  changePassword = async (current: string, next: string): Promise<void> => {
    const email = this.user!.email;
    try {
      // not through team(): the old login stops working, so nothing may reload before the new sign-in
      await this.pb.send('/api/vt/changePassword', { method: 'POST', body: { data: JSON.stringify({ current, password: next }) } });
    } catch (e: any) {
      throw serverError(e);
    }
    await this.signIn(email, next);
  };

  // ---------- reading ----------
  listMyJobs: DataService['listMyJobs'] = async () => (await this.data()).listMyJobs();
  getMyVendorProfile: DataService['getMyVendorProfile'] = async () => (await this.data()).getMyVendorProfile();
  listMyAlerts: DataService['listMyAlerts'] = async () => (await this.data()).listMyAlerts();
  getJob: DataService['getJob'] = async (id) => {
    if (this.user?.role === 'vendor') {
      await new Promise((r) => setTimeout(r, 0)); // a list on screen starts a full load first: use that one
      if (!this.cache || Date.now() - this.cache.at > CACHE_MS) return (await this.loadJob(id)).getJob(id);
    }
    return (await this.data()).getJob(id);
  };
  getSalesOrder: DataService['getSalesOrder'] = async (so) => (await this.data()).getSalesOrder(so);
  listAllJobs: DataService['listAllJobs'] = async (filter) => (await this.data()).listAllJobs(filter);
  listActivity: DataService['listActivity'] = async (filter = {}) => {
    // one PO's history is complete; the general log goes back ACTIVITY_DAYS
    const mock = await (filter.jobId ? this.loadJob(filter.jobId) : this.data());
    const list = await mock.listActivity({ ...filter, limit: undefined });
    const extra = (this.cancelled.get(mock) ?? []).filter((a) => (!filter.jobId || a.jobId === filter.jobId)
      && (!filter.soNumber || a.soNumber.toLowerCase() === filter.soNumber.toLowerCase())
      && (!filter.types?.length || filter.types.includes(a.type)));
    const all = [...list, ...extra].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return filter.limit ? all.slice(0, filter.limit) : all;
  };
  listVendors: DataService['listVendors'] = async () => (await this.data()).listVendors();
  getVendor: DataService['getVendor'] = async (id) => (await this.data()).getVendor(id);
  listImports: DataService['listImports'] = async (limit) => (await this.data()).listImports(limit);

  // ---------- saving ----------
  /** 1. the app's own rules (same error texts as the mock), 2. the server, which checks again and saves. */
  private async save(action: string, data: object, check?: (m: MockDataService) => Promise<unknown>, proof?: { uri: string; name: string; type: string }) {
    if (check) await check(await this.copy());
    try {
      const res = await this.send(action, data, proof);
      this.changed();
      return res;
    } catch (e: any) {
      throw serverError(e);
    }
  }

  /** The request itself; proof photos and videos go to the route that accepts large files. */
  private async send(action: string, data: object, proof?: { uri: string; name: string; type: string }): Promise<any> {
    let body: any = { data: JSON.stringify(data) };
    if (proof) {
      body = new FormData();
      body.append('data', JSON.stringify(data));
      if (Platform.OS === 'web') {
        const blob = await (await fetch(proof.uri)).blob(); // the browser knows the real format
        body.append('file', blob, proof.type.startsWith('video') ? videoName(blob.type) : proof.name);
      }
      else body.append('file', proof as any);
    }
    const route = proof && (action === 'progress' || action === 'complete') ? 'vt-upload' : 'vt';
    return this.pb.send(`/api/${route}/${action}`, { method: 'POST', body });
  }

  private media(p: { uri: string; kind: string; mimeType?: string }) {
    if (p.kind !== 'video') return { uri: p.uri, name: 'proof.jpg', type: 'image/jpeg' };
    const type = p.mimeType?.startsWith('video/') ? p.mimeType : 'video/mp4';
    return { uri: p.uri, name: videoName(type), type };
  }

  private async stageSave(action: 'progress' | 'complete', input: Parameters<DataService['completeStage']>[0]) {
    const { proof, stageId, comment } = input;
    const data = { stageId, comment, takenAt: proof?.takenAt, lat: proof?.location?.lat, lng: proof?.location?.lng };
    const check = (m: MockDataService) => (action === 'complete' ? m.completeStage(input) : m.addProgressUpdate(input));
    if (!proof) return this.save(action, data, check); // the rules refuse it with the usual message

    const id = this.uploadIds.get(`${action} ${proof.uri}`) ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    this.uploadIds.set(`${action} ${proof.uri}`, id);
    const file = this.media(proof);
    for (let attempt = 0; ; attempt++) {
      try {
        // after a lost answer the stage may already be saved: only the server can tell, so no app check then
        const res = await this.save(action, { ...data, clientId: id }, attempt ? undefined : check, file);
        await uploadQueue.remove(id).catch(() => {});
        return res;
      } catch (e) {
        if (!(e instanceof DataError) || e.code !== 'OFFLINE') throw e;
        if (attempt < UPLOAD_RETRY_MS.length) {
          await new Promise((r) => setTimeout(r, UPLOAD_RETRY_MS[attempt]));
          continue;
        }
        const userId = this.user?.id;
        if (!uploadQueue.supported || !userId) throw e;
        try {
          await uploadQueue.add({ id, userId, action, data, file });
        } catch (storageError) {
          console.warn('Upload not queued:', storageError);
          throw e;
        }
        this.retryQueueLater();
        throw new DataError('REJECTED', 'No connection. Your proof is saved on this phone and will be sent '
          + 'automatically while the app is open. The stage changes once it has been sent.');
      }
    }
  }

  private retryQueueLater(): void {
    clearTimeout(this.queueTimer);
    this.queueTimer = setTimeout(() => void this.flushUploads(), QUEUE_RETRY_MS);
  }

  /** Sends the waiting uploads of the signed-in user, oldest first. */
  private async flushUploads(): Promise<void> {
    if (this.flushing || !uploadQueue.supported) return;
    this.flushing = true;
    try {
      const mine = (await uploadQueue.list()).filter((q) => q.userId === this.user?.id);
      for (const q of mine) {
        if (!(await this.sendQueued(q))) {
          this.retryQueueLater();
          break;
        }
      }
    } catch (e) {
      console.warn('Upload queue:', e);
    } finally {
      this.flushing = false;
    }
  }

  /** false = not sent, try again later. A refusal by the server is final and is told to the user. */
  private async sendQueued(q: QueuedUpload): Promise<boolean> {
    try {
      await this.send(q.action, { ...q.data, clientId: q.id }, q.file);
    } catch (e: any) {
      if (![400, 403, 413].includes(e?.status)) return false;
      Alert.alert('Saved proof not sent', `${e.response?.message ?? 'The server refused it.'} Please open the job and check.`);
    }
    await uploadQueue.remove(q.id);
    this.changed();
    return true;
  }

  markJobReviewed: DataService['markJobReviewed'] = async (jobId) => {
    await this.save('review', { jobId });
  };
  acceptJob: DataService['acceptJob'] = async (jobId) => { await this.save('accept', { jobId }, (m) => m.acceptJob(jobId)); };
  startStage: DataService['startStage'] = async (stageId, startDate) => {
    await this.save('start', { stageId, startDate }, (m) => m.startStage(stageId, startDate));
  };
  addProgressUpdate: DataService['addProgressUpdate'] = async (input) => { await this.stageSave('progress', input); };
  completeStage: DataService['completeStage'] = async (input) => { await this.stageSave('complete', input); };
  requestDispatchDateChange: DataService['requestDispatchDateChange'] = async (input) => {
    await this.save('requestDate', input, (m) => m.requestDispatchDateChange(input));
    const job = await (await this.data()).getJob(input.jobId);
    return job.dateRequests.find((r) => r.status === 'pending')!;
  };
  withdrawDispatchDateRequest: DataService['withdrawDispatchDateRequest'] = async (requestId) => {
    await this.save('withdraw', { requestId }, (m) => m.withdrawDispatchDateRequest(requestId));
  };
  decideDispatchDateRequest: DataService['decideDispatchDateRequest'] = async (requestId, decision, comment) => {
    await this.save('decide', { requestId, decision, comment }, (m) => m.decideDispatchDateRequest(requestId, decision, comment));
  };
  escalateJob: DataService['escalateJob'] = async (jobId, note) => {
    await this.save('escalate', { jobId, note }, (m) => m.escalateJob(jobId, note));
  };
  createPurchaseOrder: DataService['createPurchaseOrder'] = async (input) => {
    const f = input.specificationsFile;
    const res = await this.save('createPo', { ...input, specificationsFile: undefined }, (m) => m.createPurchaseOrder(input),
      f && { uri: f.uri, name: f.name, type: 'application/pdf' });
    return (await this.data()).getJob(res.id);
  };
  importPurchaseOrders: DataService['importPurchaseOrders'] = async (rows, source) => {
    const result = await (await this.copy()).importPurchaseOrders(rows, source);
    const bad = new Set(result.issues.map((i) => i.rowNumber));
    const good = rows.filter((r) => !bad.has(r.rowNumber));
    // the server has the last word: it also knows the cancelled POs, which the app does not load
    const total = { created: 0, updated: 0, vendorsCreated: 0, newVendors: [] as any[], skippedRows: [] as any[] };
    let importId: string | undefined;
    for (let i = 0; i === 0 || i < good.length; i += IMPORT_CHUNK) {
      const data = { rows: good.slice(i, i + IMPORT_CHUNK), fileName: source?.fileName, rowCount: rows.length, skipped: i ? 0 : bad.size, importId,
        skippedDetails: i ? [] : result.issues.slice(0, 100).map((x) => `Row ${x.rowNumber}: ${x.message ?? x.code}`) };
      let saved: any;
      try {
        saved = await this.pb.send('/api/vt/import', { method: 'POST', body: { data: JSON.stringify(data) } });
      } catch (e: any) {
        const error = serverError(e);
        if (!i) throw error;
        this.changed();
        throw new DataError('REJECTED', `${i} of ${good.length} rows were saved. Import the file again to finish. ${messageFor(error)}`);
      }
      importId = saved.importId;
      total.created += saved.created;
      total.updated += saved.updated;
      total.vendorsCreated += saved.vendorsCreated;
      total.newVendors.push(...saved.newVendors);
      total.skippedRows.push(...saved.skippedRows);
    }
    this.changed();
    const { skippedRows, ...counts } = total;
    return { ...counts, skipped: bad.size + skippedRows.length, issues: [...result.issues, ...skippedRows] };
  };
}
