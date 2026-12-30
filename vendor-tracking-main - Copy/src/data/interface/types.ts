/**
 * DATA INTERFACE – the contract between frontend and database (docs/data-interface.md §1–3).
 * -----------------------------------------------------------------------------------------
 * The frontend only imports from `@/data` (this folder + the configured service).
 * It never imports supabase-js or database types.
 *
 * Every implementation (MockDataService, SupabaseDataService, later e.g. a company API)
 * implements `DataService`, returns these types and throws `DataError` with these codes.
 * Switching implementations changes only `.env`.
 *
 * Dates are ISO date strings ("2026-12-08"), timestamps ISO date-times ("2026-12-08T07:55:00.000Z").
 */

// ---------- basic enums ----------
export type Role = 'vendor' | 'admin';

/** The 13 fixed stages, always in this order (decided 14 Dec). */
export const STAGE_NAMES = [
  'RM (raw material)', 'Pre Machining', 'Heat Treatment', 'Laser Cutting', 'Bending', 'Fitting',
  'Milling/Boring', 'Turning', 'SG/CG', 'EDM Process', 'Surface Finish', 'Inspection', 'Dispatch',
] as const;
export type StageName = (typeof STAGE_NAMES)[number];
export const STAGE_COUNT = STAGE_NAMES.length; // 13
export const SURFACE_FINISH_POSITION = 11;
export const DISPATCH_POSITION = 13;

export type StageStatus = 'not_started' | 'in_progress' | 'completed';
export type JobStatus = 'new' | 'accepted' | 'in_progress' | 'completed';
//   new         = assigned, not accepted by the vendor yet
//   accepted    = accepted, no stage started yet
//   in_progress = at least one stage started, Dispatch not completed
//   completed   = Dispatch (stage 13) completed
export type Health = 'new' | 'late' | 'at_risk' | 'on_track' | 'done';
export type MediaKind = 'photo' | 'video';
export type DateRequestStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn';
export type DateRequestReason =
  | 'supplier_material_delay' | 'machine_breakdown' | 'capacity_workload' | 'customer_spec_change' | 'other';

/** Reasons shown in the V8 "Reason" select, in this order (requirements.md §3). */
export const DATE_REQUEST_REASONS: readonly { value: DateRequestReason; label: string }[] = [
  { value: 'supplier_material_delay', label: 'Supplier / material delay' },
  { value: 'machine_breakdown', label: 'Machine breakdown' },
  { value: 'capacity_workload', label: 'Capacity / workload' },
  { value: 'customer_spec_change', label: 'Customer / specification change' },
  { value: 'other', label: 'Other' },
];

/** Color meaning (design.md §1). Defined here because rules return tones; `src/ui/theme.ts` maps them to colors. */
export type Tone = 'green' | 'blue' | 'grey' | 'amber' | 'red' | 'purple';

// ---------- entities ----------
export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  vendorId?: string; // only for vendor users
}

export interface Vendor {
  id: string;
  name: string; // "Vestal"
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
  /** The vendor's app login (admin view only; absent = "No login yet"). One per vendor for now (decided 29 Dec). */
  login?: VendorLogin;
}

/** A vendor's login account as the admin sees it – never the password. */
export interface VendorLogin {
  username: string; // what the vendor types on the login screen ("samplefabw")
  createdAt: string; // timestamp
  passwordSetAt: string; // timestamp of the last generated password (= createdAt until "Set new password")
}

/** Returned once by createVendorLogin / resetVendorPassword. The password is never stored or shown again. */
export interface VendorCredentials {
  username: string;
  password: string;
}

export interface SalesOrderRef {
  id: string;
  soNumber: string; // "SO2526/01543"
  vendorId: string;
  vendorName: string;
}

export interface Stage {
  id: string;
  name: StageName;
  position: number; // 1..13
  status: StageStatus;
  startDate?: string; // SOP – locked once set
  endDate?: string; // EOP – locked once set
  proofCount: number; // photos/videos attached to this stage (completion + progress)
}

export interface Media {
  id: string;
  url: string; // signed/public URL (Supabase) or local URI (mock)
  kind: MediaKind;
  takenAt: string; // timestamp
  location?: { lat: number; lng: number };
}

export interface Update {
  id: string;
  stageId: string;
  stageName: StageName;
  createdAt: string;
  comment?: string;
  isCompletion: boolean; // true = the update that completed the stage
  media: Media[]; // exactly one in practice
}

export interface DateRequest {
  id: string;
  jobId: string;
  currentDate: string; // dispatch date when the request was made
  requestedDate: string;
  reason: DateRequestReason;
  comment?: string;
  status: DateRequestStatus;
  createdAt: string;
  decidedAt?: string;
  decisionComment?: string; // required when rejected
}

/** One purchase order as shown in lists. */
export interface Job {
  id: string;
  poNumber: string; // "PO2627/03437"
  salesOrder: SalesOrderRef;
  vendorId: string;
  vendorName: string;
  part: string; // "511172001300 GUARD;SOCKET" (Part ID + description)
  quantity: number;
  poDate: string;
  dispatchDate: string; // current (approved) dispatch date – drives all status logic
  originalDispatchDate: string;
  status: JobStatus;
  acceptedAt?: string;
  stages: Stage[]; // always 13, ordered by position
  lastUpdateAt?: string; // latest progress/completion update
  /** Latest thing the VENDOR did on this PO (accept, stage start/complete, progress update, date request / withdraw). */
  lastVendorActivityAt?: string;
  /** When the purchase team last opened this PO in the portal (C2) – team-wide. Admin only (undefined for vendors). */
  reviewedAt?: string;
  pendingDateRequest?: DateRequest;
  /** The newest date request of this PO, any status (29 Dec: "My jobs" shows the purchase team's answer). */
  latestDateRequest?: DateRequest;
  specifications?: { fileUrl?: string; fileName?: string; text?: string };
}

export interface JobDetail extends Job {
  vendor: Vendor; // contact details (C2 company fields, V14)
  updates: Update[]; // newest first
  dateRequests: DateRequest[]; // history incl. pending, newest first
}

export interface SalesOrderDetail {
  salesOrder: SalesOrderRef;
  vendor: Vendor;
  jobs: Job[]; // all POs of this SO (active + completed)
}

export type AlertType = 'late' | 'at_risk' | 'new_job' | 'date_request_answered' | 'reminder';
/** Vendor app alerts (V12) and the content of push messages. */
export interface Alert {
  id: string;
  type: AlertType;
  jobId: string;
  poNumber: string;
  soNumber: string;
  title: string; // "PO2627/03498 · 1 day late"
  body: string; // "Dispatch date 07 Dec has passed. …"
  createdAt: string;
  needsAction: boolean; // late, at_risk, new_job → "Needs your action" section
  dateRequestStatus?: 'approved' | 'rejected';
}

export type ActivityType =
  | 'job_created' | 'job_accepted' | 'stage_started' | 'stage_completed' | 'progress_update'
  | 'date_request_created' | 'date_request_approved' | 'date_request_rejected' | 'date_request_withdrawn'
  | 'reminder_sent' | 'became_late' | 'became_at_risk' | 'escalated'
  | 'po_edited' | 'po_cancelled';
/** Admin activity log (C6), SO "recent activity" (C8). Append-only. */
export interface ActivityEvent {
  id: string;
  type: ActivityType;
  jobId: string;
  poNumber: string;
  soNumber: string;
  vendorId: string;
  vendorName: string;
  text: string; // "Progress photo · Bending"
  createdAt: string;
  mediaCount?: number;
  stageName?: StageName; // stage_started / stage_completed / progress_update – links the event to its stage row (C2 history)
}

export interface VendorSummary {
  vendor: Vendor;
  activeJobs: number;
  completedJobs: number; // in the period
  onTimeRate: number | null; // 0..1, null if no completed jobs
  avgDelayDays: number | null;
  lateNow: number;
  dateRequests: { total: number; pending: number; approved: number; rejected: number };
}

// ---------- inputs ----------
/** A photo or video captured with the camera, ready to upload. */
export interface ProofFile {
  uri: string;
  kind: MediaKind;
  mimeType: string;
  base64?: string; // native picker may provide it
  durationSec?: number; // video only, must be ≤ 10
  takenAt: string;
  location?: { lat: number; lng: number };
}

export interface CompleteStageInput { stageId: string; proof: ProofFile; comment?: string }
export interface ProgressUpdateInput { stageId: string; proof: ProofFile; comment?: string }

export interface DateRequestInput {
  jobId: string;
  requestedDate: string;
  reason: DateRequestReason;
  comment?: string;
}

export interface CreatePurchaseOrderInput {
  poNumber: string;
  soNumber: string; // existing SO → vendor taken from it; new SO → vendorId required
  vendorId?: string;
  part: string;
  quantity: number;
  poDate: string;
  dispatchDate: string;
  specificationsText?: string;
  specificationsFile?: { uri: string; name: string; mimeType: string; base64?: string };
}

/** C5 "+ Add vendor" (decided 29 Dec: only the purchase team creates vendors – here or by Excel import). */
export interface CreateVendorInput {
  name: string; // required, unique (case and surrounding spaces ignored)
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
}

/** One row of the company Excel after column mapping (C4). */
export interface ImportRow {
  rowNumber: number;
  soNumber?: string;
  supplier?: string; // vendor name
  supplierContact?: string;
  poNumber?: string;
  poDate?: string;
  part?: string;
  quantity?: number;
  dispatchDate?: string;
}
/** The cell of a row that caused an import issue (C4 highlights it, 29 Dec). */
export type ImportIssueField = 'poNumber' | 'poDate' | 'soNumber' | 'supplier' | 'part' | 'quantity' | 'dispatchDate';
/** `field` is optional: without it the C4 table shows the message but highlights no cell. */
export interface ImportIssue { rowNumber: number; code: DataErrorCode; message: string; field?: ImportIssueField }
export interface ImportResult {
  created: number; // new POs
  updated: number; // existing POs updated
  skipped: number; // rows with issues
  vendorsCreated: number; // suppliers that were not vendors yet (decided 22 Dec: create them; contact from "Supplier Contact")
  /** The vendors this import created (same count as vendorsCreated) – shown with "no login yet" (decided 29 Dec). */
  newVendors: { id: string; name: string }[];
  issues: ImportIssue[];
}

/** Where the imported rows came from (C4) – stored with the import record. */
export interface ImportSource { fileName?: string }

/** One finished Excel import, shared by the whole purchase team (C4 "Recent imports", decided 23 Dec). */
export interface ImportRecord {
  id: string;
  fileName: string; // "Vendor_tracking_Dec.xlsx" ("Excel import" when unknown)
  importedAt: string; // timestamp
  importedBy: string; // user name
  rowCount: number; // rows handed to the import (filled rows of the sheet)
  created: number;
  updated: number;
  skipped: number;
  vendorsCreated: number;
  /** one line per skipped row: why */
  skippedDetails?: string;
}

export interface JobFilter {
  vendorId?: string;
  soNumbers?: string[];
  includeCompleted?: boolean; // default true
  completedSince?: string; // for performance / report periods
}

export interface ActivityFilter {
  soNumber?: string;
  jobId?: string;
  types?: ActivityType[];
  limit?: number;
}

export type Unsubscribe = () => void;

// ---------- the interface ----------
export interface DataService {
  /** Only a server that loads the recent activity has this. */
  loadOlderActivity?(): void;
  setSpecificationFile?(jobId: string, file: { uri: string; name: string }): Promise<void>;
  // ---------- session ----------
  /** `login`: email (purchase team) or the generated vendor username; case ignored. */
  signIn(login: string, password: string): Promise<User>; // INVALID_LOGIN
  signOut(): Promise<void>;
  getCurrentUser(): Promise<User | null>;
  onAuthChange(cb: (user: User | null) => void): Unsubscribe;

  // ---------- vendor app (only the logged-in vendor's data) ----------
  listMyJobs(): Promise<Job[]>; // active + completed
  getMyVendorProfile(): Promise<Vendor>; // V14
  listMyAlerts(): Promise<Alert[]>; // V12, newest first
  acceptJob(jobId: string): Promise<void>; // NOT_ALLOWED, ALREADY_ACCEPTED
  startStage(stageId: string, startDate?: string): Promise<void>; // default today
  addProgressUpdate(input: ProgressUpdateInput): Promise<void>;
  completeStage(input: CompleteStageInput): Promise<void>; // EOP = today
  requestDispatchDateChange(input: DateRequestInput): Promise<DateRequest>;
  withdrawDispatchDateRequest(requestId: string): Promise<void>;

  // ---------- both (RLS: vendor only own) ----------
  getJob(jobId: string): Promise<JobDetail>; // NOT_FOUND
  getSalesOrder(soNumber: string): Promise<SalesOrderDetail>; // NOT_FOUND

  // ---------- admin portal ----------
  listAllJobs(filter?: JobFilter): Promise<Job[]>;
  decideDispatchDateRequest(requestId: string, decision: 'approve' | 'reject', comment?: string): Promise<void>;
  escalateJob(jobId: string, note?: string): Promise<void>; // logs 'escalated' activity (prototype)
  /** C2 opened → all vendor updates of this PO so far count as reviewed, for the whole purchase team. No activity event. */
  markJobReviewed(jobId: string): Promise<void>; // NOT_ALLOWED (vendor), NOT_FOUND
  listActivity(filter?: ActivityFilter): Promise<ActivityEvent[]>;
  listVendors(): Promise<VendorSummary[]>; // C5
  getVendor(vendorId: string): Promise<Vendor>; // NOT_FOUND
  /** C5 "+ Add vendor". MISSING_FIELD (no name), DUPLICATE_VENDOR (name exists). Starts without login. */
  createVendor(input: CreateVendorInput): Promise<Vendor>;
  /** Generates username + password; the password is returned only here. NOT_FOUND, LOGIN_EXISTS. */
  createVendorLogin(vendorId: string): Promise<VendorCredentials>;
  /** "Set new password": generates a new password, the old one stops working. NOT_FOUND, NO_LOGIN. */
  resetVendorPassword(vendorId: string): Promise<VendorCredentials>;
  /** Deletes the vendor's login; the vendor and its orders stay. NOT_FOUND, NO_LOGIN. */
  removeVendorLogin(vendorId: string): Promise<void>;
  /** only a vendor without orders */
  removeVendor(vendorId: string): Promise<void>;
  movePurchaseOrder(jobId: string, soNumber: string, vendorId: string): Promise<void>;
  restorePurchaseOrder(jobId: string): Promise<void>;
  /** the signed-in user's own password */
  changePassword(current: string, next: string): Promise<void>;
  createPurchaseOrder(input: CreatePurchaseOrderInput): Promise<Job>; // C7
  importPurchaseOrders(rows: ImportRow[], source?: ImportSource): Promise<ImportResult>; // C4 – also stores an ImportRecord
  listImports(limit?: number): Promise<ImportRecord[]>; // C4 "Recent imports", newest first; admin only

  // ---------- live updates ----------
  /** Fires whenever a job, stage, update, date request or activity changes (any user, any device). */
  onDataChanged(cb: () => void): Unsubscribe;
}

// ---------- errors ----------
export type DataErrorCode =
  | 'NOT_ALLOWED' // wrong role / not your vendor's data
  | 'NOT_FOUND'
  | 'INVALID_LOGIN'
  | 'JOB_NOT_ACCEPTED' // start stage before accepting
  | 'ALREADY_ACCEPTED'
  | 'STAGE_OUT_OF_ORDER' // earlier stage not completed / another stage running
  | 'STAGE_ALREADY_STARTED'
  | 'STAGE_NOT_RUNNING' // complete / progress on a stage that is not in progress
  | 'INVALID_DATE' // SOP in the future or before previous EOP; requested date in the past or unchanged
  | 'PROOF_MISSING' // no photo/video
  | 'PROOF_INVALID' // video longer than 10 s, wrong type
  | 'REQUEST_ALREADY_OPEN' // second pending date request for the same job
  | 'REQUEST_NOT_PENDING' // decide/withdraw a request that is not pending
  | 'COMMENT_REQUIRED' // reject without comment
  | 'SO_VENDOR_MISMATCH' // PO for an existing SO with another vendor; Excel SO with two suppliers
  | 'DUPLICATE_PO'
  | 'MISSING_FIELD' // import / new PO / new vendor
  | 'DUPLICATE_VENDOR' // a vendor with this name exists (case and spaces ignored)
  | 'LOGIN_EXISTS' // the vendor already has a login (one per vendor for now)
  | 'NO_LOGIN' // new password for a vendor without login
  | 'OFFLINE'
  | 'TOO_MANY_ATTEMPTS'
  | 'SERVER_ERROR'
  | 'REJECTED' // the server refused; its message says why
  | 'UNKNOWN';

export const DATA_ERROR_CODES: readonly DataErrorCode[] = [
  'NOT_ALLOWED', 'NOT_FOUND', 'INVALID_LOGIN', 'JOB_NOT_ACCEPTED', 'ALREADY_ACCEPTED', 'STAGE_OUT_OF_ORDER',
  'STAGE_ALREADY_STARTED', 'STAGE_NOT_RUNNING', 'INVALID_DATE', 'PROOF_MISSING', 'PROOF_INVALID',
  'REQUEST_ALREADY_OPEN', 'REQUEST_NOT_PENDING', 'COMMENT_REQUIRED', 'SO_VENDOR_MISMATCH', 'DUPLICATE_PO',
  'MISSING_FIELD', 'DUPLICATE_VENDOR', 'LOGIN_EXISTS', 'NO_LOGIN', 'OFFLINE', 'UNKNOWN', 'TOO_MANY_ATTEMPTS', 'SERVER_ERROR', 'REJECTED',
];

export class DataError extends Error {
  constructor(
    public code: DataErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'DataError';
  }
}

/** One user-facing English sentence per error code. */
export const errorMessages: Record<DataErrorCode, string> = {
  NOT_ALLOWED: 'You are not allowed to do this.',
  NOT_FOUND: 'Not found. This item does not exist (anymore).',
  INVALID_LOGIN: 'Username / email or password is wrong.',
  JOB_NOT_ACCEPTED: 'Please accept the job first.',
  ALREADY_ACCEPTED: 'This job has already been accepted.',
  STAGE_OUT_OF_ORDER: 'Stages are done in order. Finish the current stage first.',
  STAGE_ALREADY_STARTED: 'This stage has already been started.',
  STAGE_NOT_RUNNING: 'This stage is not in progress.',
  INVALID_DATE: 'Please check the date.',
  PROOF_MISSING: 'Please take one photo or record one video as proof.',
  PROOF_INVALID: 'This proof cannot be used. Take one photo or a video of at most 10 seconds.',
  REQUEST_ALREADY_OPEN: 'There is already an open date request for this job.',
  REQUEST_NOT_PENDING: 'This request has already been decided or withdrawn.',
  COMMENT_REQUIRED: 'Please add a comment.',
  SO_VENDOR_MISMATCH: 'All POs of one sales order must go to the same vendor.',
  DUPLICATE_PO: 'This PO number already exists.',
  MISSING_FIELD: 'Please fill in all required fields.',
  DUPLICATE_VENDOR: 'A vendor with this name already exists.',
  LOGIN_EXISTS: 'This vendor already has a login.',
  NO_LOGIN: 'This vendor has no login yet.',
  OFFLINE: 'No connection. Please try again.',
  TOO_MANY_ATTEMPTS: 'Too many attempts. Please wait a minute and try again.',
  SERVER_ERROR: 'The server has a problem. Please try again later.',
  UNKNOWN: 'Something went wrong. Please try again.',
  REJECTED: '',
};

/**
 * Text for an error, for the user: the plain message of its code, plus the detail when the rule gave one
 * ("Please fill in all required fields. Missing: PO number, quantity.").
 */
export function messageFor(error: unknown): string {
  if (!(error instanceof DataError)) return errorMessages.UNKNOWN;
  const base = errorMessages[error.code];
  const detail = error.message && error.message !== error.code ? error.message.trim() : '';
  if (!base) return detail || errorMessages.UNKNOWN;
  if (!detail) return base;
  return `${base} ${/[.!?]$/.test(detail) ? detail : `${detail}.`}`;
}
