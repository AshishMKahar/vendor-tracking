/**
 * SupabaseDataService: implements the data interface with Supabase.
 * This is the ONLY file (with ./client.ts) that may import supabase-js.
 * It translates interface calls into Supabase queries / RPC calls and maps
 * database rows to the domain types of the interface.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { decode } from 'base64-arraybuffer';
import {
  CompleteStageInput, DataError, DataErrorCode, DataService, DateChange, Job, JobDetail, Media,
  ProgressUpdateInput, ProofFile, Stage, Unsubscribe, Update, User,
} from '../interface/types';

const KNOWN_CODES: DataErrorCode[] = [
  'NOT_ALLOWED', 'NOT_FOUND', 'STAGE_OUT_OF_ORDER', 'STAGE_NOT_RUNNING', 'DATE_LOCKED', 'INVALID_DATE', 'PROOF_MISSING',
];

/** Turns Supabase/Postgres errors into interface errors. */
function toDataError(err: { message?: string; status?: number } | null | undefined): DataError {
  const msg = err?.message ?? '';
  const code = KNOWN_CODES.find((c) => msg.includes(c));
  if (code) return new DataError(code, msg);
  if (/invalid login credentials/i.test(msg)) return new DataError('INVALID_LOGIN', msg);
  if (/failed to fetch|network/i.test(msg)) return new DataError('OFFLINE', msg);
  return new DataError('UNKNOWN', msg);
}

// ---------- row shapes returned by our select (database language) ----------
type StageRow = {
  id: string; position: number; status: Stage['status'];
  planned_start: string | null; planned_end: string | null; actual_start: string | null; actual_end: string | null;
  stage_types: { name: string; is_reminder_stage: boolean } | null;
  stage_updates?: UpdateRow[];
};
type UpdateRow = {
  id: string; po_stage_id: string; comment: string | null; is_completion: boolean; created_at: string;
  media?: { id: string; storage_path: string; kind: Media['kind']; taken_at: string }[];
};
type PoRow = {
  id: string; po_number: string; so_number: string; vendor_id: string; part: string; quantity: number;
  po_date: string; dispatch_date: string; expected_finish: string | null; status: Job['status'];
  last_update_at: string | null;
  vendors: { name: string } | null;
  po_stages: StageRow[];
  date_changes?: { id: string; old_date: string | null; new_date: string; reason: string; changed_at: string }[];
};

const JOB_SELECT = `
  id, po_number, so_number, vendor_id, part, quantity, po_date, dispatch_date, expected_finish, status, last_update_at,
  vendors ( name ),
  po_stages ( id, position, status, planned_start, planned_end, actual_start, actual_end, stage_types ( name, is_reminder_stage ) )`;

const DETAIL_SELECT = `
  id, po_number, so_number, vendor_id, part, quantity, po_date, dispatch_date, expected_finish, status, last_update_at,
  vendors ( name ),
  po_stages ( id, position, status, planned_start, planned_end, actual_start, actual_end, stage_types ( name, is_reminder_stage ),
    stage_updates ( id, po_stage_id, comment, is_completion, created_at, media ( id, storage_path, kind, taken_at ) ) ),
  date_changes ( id, old_date, new_date, reason, changed_at )`;

const BUCKET = 'proof';

export class SupabaseDataService implements DataService {
  constructor(private sb: SupabaseClient) {}

  // ---------- mapping ----------
  private mapStage = (r: StageRow): Stage => ({
    id: r.id,
    name: r.stage_types?.name ?? 'Stage',
    position: r.position,
    status: r.status,
    plannedStart: r.planned_start ?? undefined,
    plannedEnd: r.planned_end ?? undefined,
    actualStart: r.actual_start ?? undefined,
    actualEnd: r.actual_end ?? undefined,
    isReminderStage: !!r.stage_types?.is_reminder_stage,
  });

  private mapJob = (r: PoRow): Job => ({
    id: r.id,
    poNumber: r.po_number,
    soNumber: r.so_number,
    vendorId: r.vendor_id,
    vendorName: r.vendors?.name ?? '',
    part: r.part,
    quantity: r.quantity,
    poDate: r.po_date,
    dispatchDate: r.dispatch_date,
    expectedFinish: r.expected_finish ?? undefined,
    status: r.status,
    lastUpdateAt: r.last_update_at ?? undefined,
    stages: [...(r.po_stages ?? [])].sort((a, b) => a.position - b.position).map(this.mapStage),
  });

  private publicUrl(path: string): string {
    return this.sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  }

  // ---------- session ----------
  async signIn(email: string, password: string): Promise<User> {
    const { error } = await this.sb.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw toDataError(error);
    const user = await this.getCurrentUser();
    if (!user) throw new DataError('NOT_ALLOWED', 'No profile for this login');
    return user;
  }

  async signOut(): Promise<void> {
    await this.sb.auth.signOut();
  }

  async getCurrentUser(): Promise<User | null> {
    const { data } = await this.sb.auth.getSession();
    const authUser = data.session?.user;
    if (!authUser) return null;
    const { data: p, error } = await this.sb.from('profiles').select('id, full_name, role, vendor_id').eq('id', authUser.id).single();
    if (error || !p) return null;
    return { id: p.id, name: p.full_name, email: authUser.email ?? '', role: p.role, vendorId: p.vendor_id ?? undefined };
  }

  onAuthChange(cb: (u: User | null) => void): Unsubscribe {
    const { data } = this.sb.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') cb(null);
      if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') {
        // Fetch the profile outside the auth callback (recommended by Supabase).
        setTimeout(() => this.getCurrentUser().then(cb), 0);
      }
    });
    return () => data.subscription.unsubscribe();
  }

  // ---------- reads (Row Level Security decides what each user sees) ----------
  async listMyJobs(): Promise<Job[]> {
    const { data, error } = await this.sb.from('purchase_orders').select(JOB_SELECT).order('dispatch_date');
    if (error) throw toDataError(error);
    return (data as unknown as PoRow[]).map(this.mapJob);
  }

  async listAllJobs(): Promise<Job[]> {
    return this.listMyJobs(); // admins see all rows through RLS
  }

  async getJob(jobId: string): Promise<JobDetail> {
    const { data, error } = await this.sb.from('purchase_orders').select(DETAIL_SELECT).eq('id', jobId).maybeSingle();
    if (error) throw toDataError(error);
    if (!data) throw new DataError('NOT_FOUND');
    const row = data as unknown as PoRow;
    const job = this.mapJob(row);
    const stageName = new Map(job.stages.map((s) => [s.id, s.name]));
    const updates: Update[] = row.po_stages
      .flatMap((s) => s.stage_updates ?? [])
      .map((u) => ({
        id: u.id,
        stageId: u.po_stage_id,
        stageName: stageName.get(u.po_stage_id) ?? '',
        createdAt: u.created_at,
        comment: u.comment ?? undefined,
        isCompletion: u.is_completion,
        media: (u.media ?? []).map((m) => ({ id: m.id, kind: m.kind, takenAt: m.taken_at, url: this.publicUrl(m.storage_path) })),
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const dateChanges: DateChange[] = (row.date_changes ?? [])
      .map((d) => ({ id: d.id, oldDate: d.old_date ?? '', newDate: d.new_date, reason: d.reason, changedAt: d.changed_at }))
      .sort((a, b) => b.changedAt.localeCompare(a.changedAt));
    return { ...job, updates, dateChanges };
  }

  // ---------- writes (all through database functions = business rules on the server) ----------
  private async rpc(fn: string, args: Record<string, unknown>) {
    const { error } = await this.sb.rpc(fn, args);
    if (error) throw toDataError(error);
  }

  async acceptJob(jobId: string, expectedFinish: string): Promise<void> {
    await this.rpc('accept_job', { p_po_id: jobId, p_expected_finish: expectedFinish });
  }

  async startStage(stageId: string, startDate: string): Promise<void> {
    await this.rpc('start_stage', { p_stage_id: stageId, p_start_date: startDate });
  }

  async addProgressUpdate(input: ProgressUpdateInput): Promise<void> {
    const media = await this.uploadAll(input.stageId, input.proof);
    await this.rpc('add_progress_update', { p_stage_id: input.stageId, p_comment: input.comment ?? null, p_media: media });
  }

  async completeStage(input: CompleteStageInput): Promise<void> {
    if (!input.proof.length) throw new DataError('PROOF_MISSING');
    const media = await this.uploadAll(input.stageId, input.proof);
    await this.rpc('complete_stage', {
      p_stage_id: input.stageId, p_end_date: input.endDate, p_comment: input.comment ?? null, p_media: media,
    });
  }

  async changeExpectedDate(jobId: string, newDate: string, reason: string): Promise<void> {
    await this.rpc('change_expected_date', { p_po_id: jobId, p_new_date: newDate, p_reason: reason });
  }

  private async uploadAll(stageId: string, files: ProofFile[]) {
    const out: { path: string; kind: string }[] = [];
    for (const f of files) {
      const ext = f.mimeType.split('/')[1]?.split(';')[0] || (f.kind === 'video' ? 'mp4' : 'jpg');
      const path = `${stageId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const body = f.base64 ? decode(f.base64) : await (await fetch(f.uri)).arrayBuffer();
      const { error } = await this.sb.storage.from(BUCKET).upload(path, body, { contentType: f.mimeType, upsert: false });
      if (error) throw toDataError(error);
      out.push({ path, kind: f.kind });
    }
    return out;
  }

  // ---------- live updates ----------
  onJobsChanged(cb: () => void): Unsubscribe {
    const channel = this.sb
      .channel(`jobs-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'purchase_orders' }, cb)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'po_stages' }, cb)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stage_updates' }, cb)
      .subscribe();
    return () => {
      this.sb.removeChannel(channel);
    };
  }
}
