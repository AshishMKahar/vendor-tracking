# Data interface – contract between frontend and database

Status: 22 Dec 2026. This replaces the starter's `src/data/interface/types.ts`.

**Principle:** screens (`src/app`) and UI components (`src/ui`) only use hooks (`src/hooks`) and the types and
rules exported from `@/data`. They never import `src/data/supabase` or `@supabase/supabase-js`.
Every implementation (`MockDataService`, `SupabaseDataService`, later maybe a company API) implements
`DataService`, returns these types and throws `DataError` with these codes. Switching implementations
changes **only `.env`**.

- Dates: ISO date strings `"2026-12-08"`. Timestamps: ISO date-times `"2026-12-08T07:55:00.000Z"`.
- "Today" comes from one function (`todayISO()` in `src/utils/dates.ts`) so tests can fix it.
- All functions are async. The mock waits 150–400 ms per call to behave like a network.
- Rules live in `rules.ts` (pure functions, no I/O). The UI uses them to disable/hide actions instantly;
  every implementation enforces the same rules again (mock: in TypeScript; Supabase: in SQL functions).

---

## 1. Types

```ts
export type Role = 'vendor' | 'admin';

export const STAGE_NAMES = [
  'RM (raw material)', 'Pre Machining', 'Heat Treatment', 'Laser Cutting', 'Bending', 'Fitting',
  'Milling/Boring', 'Turning', 'SG/CG', 'EDM Process', 'Surface Finish', 'Inspection', 'Dispatch',
] as const;
export type StageName = (typeof STAGE_NAMES)[number];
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

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  vendorId?: string;          // only for vendor users
}

export interface Vendor {
  id: string;
  name: string;               // "Vestal"
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
  login?: VendorLogin;        // admin view only; absent = "No login yet" (29 Dec, replaces appUsers)
}

/** A vendor's app login as the admin sees it – never the password. One per vendor for now. */
export interface VendorLogin {
  username: string;           // what the vendor types on the login screen ("samplefabwor")
  createdAt: string;          // timestamp
  passwordSetAt: string;      // last generated password (= createdAt until "Set new password")
}
/** Returned ONCE by createVendorLogin / resetVendorPassword; never stored in plain text or returned again. */
export interface VendorCredentials { username: string; password: string }
/** C5 "+ Add vendor": only the name is required (unique, case and surrounding spaces ignored). */
export interface CreateVendorInput { name: string; contactPerson?: string; phone?: string; email?: string; address?: string }

export interface SalesOrderRef {
  id: string;
  soNumber: string;           // "SO2526/01543"
  vendorId: string;
  vendorName: string;
}

export interface Stage {
  id: string;
  name: StageName;
  position: number;           // 1..13
  status: StageStatus;
  startDate?: string;         // SOP – locked once set
  endDate?: string;           // EOP – locked once set
  proofCount: number;         // photos/videos attached to this stage (completion + progress)
}

export interface Media {
  id: string;
  url: string;                // signed/public URL (Supabase) or local URI (mock)
  kind: MediaKind;
  takenAt: string;            // timestamp
  location?: { lat: number; lng: number };
}

export interface Update {
  id: string;
  stageId: string;
  stageName: StageName;
  createdAt: string;
  comment?: string;
  isCompletion: boolean;      // true = the update that completed the stage
  media: Media[];             // exactly one in practice
}

export interface DateRequest {
  id: string;
  jobId: string;
  currentDate: string;        // dispatch date when the request was made
  requestedDate: string;
  reason: DateRequestReason;
  comment?: string;
  status: DateRequestStatus;
  createdAt: string;
  decidedAt?: string;
  decisionComment?: string;   // required when rejected
}

/** One purchase order as shown in lists. */
export interface Job {
  id: string;
  poNumber: string;           // "PO2627/03437"
  salesOrder: SalesOrderRef;
  vendorId: string;
  vendorName: string;
  part: string;               // "511172001300 GUARD;SOCKET" (Part ID + description)
  quantity: number;
  poDate: string;
  dispatchDate: string;       // current (approved) dispatch date – drives all status logic
  originalDispatchDate: string;
  status: JobStatus;
  acceptedAt?: string;
  stages: Stage[];            // always 13, ordered by position
  lastUpdateAt?: string;      // latest progress/completion update
  lastVendorActivityAt?: string; // newest of acceptedAt, lastUpdateAt and any vendor activity (C1 "Not reviewed")
  reviewedAt?: string;        // admin only: when someone of the purchase team last opened the PO (C2); undefined for vendors
  pendingDateRequest?: DateRequest;
  latestDateRequest?: DateRequest; // 29 Dec: the newest request of this PO, any status ("My jobs" shows the answer for 7 days)
  specifications?: { fileUrl?: string; fileName?: string; text?: string };
}

export interface JobDetail extends Job {
  vendor: Vendor;             // contact details (C2 company fields, V14)
  updates: Update[];          // newest first
  dateRequests: DateRequest[];// history incl. pending, newest first
}

export interface SalesOrderDetail {
  salesOrder: SalesOrderRef;
  vendor: Vendor;
  jobs: Job[];                // all POs of this SO (active + completed)
}

export type AlertType = 'late' | 'at_risk' | 'new_job' | 'date_request_answered' | 'reminder';
/** Vendor app alerts (V12) and the content of push messages. */
export interface Alert {
  id: string;
  type: AlertType;
  jobId: string;
  poNumber: string;
  soNumber: string;
  title: string;              // "PO2627/03498 · 1 day late"
  body: string;               // "Dispatch date 07 Dec has passed. …"
  createdAt: string;
  needsAction: boolean;       // late, at_risk, new_job → "Needs your action" section
  dateRequestStatus?: 'approved' | 'rejected';
}

export type ActivityType =
  | 'job_created' | 'job_accepted' | 'stage_started' | 'stage_completed' | 'progress_update'
  | 'date_request_created' | 'date_request_approved' | 'date_request_rejected' | 'date_request_withdrawn'
  | 'reminder_sent' | 'became_late' | 'became_at_risk' | 'escalated';
/** Admin activity log (C6), SO "recent activity" (C8). Append-only. */
export interface ActivityEvent {
  id: string;
  type: ActivityType;
  jobId: string;
  poNumber: string;
  soNumber: string;
  vendorId: string;
  vendorName: string;
  text: string;               // "Progress photo · Bending"
  createdAt: string;
  mediaCount?: number;
  stageName?: StageName;      // stage_started / stage_completed / progress_update (C2 history, NEW marks)
}

export interface VendorSummary {
  vendor: Vendor;
  activeJobs: number;
  completedJobs: number;      // in the period
  onTimeRate: number | null;  // 0..1, null if no completed jobs
  avgDelayDays: number | null;
  lateNow: number;
  dateRequests: { total: number; pending: number; approved: number; rejected: number };
}

/** A photo or video captured with the camera, ready to upload. */
export interface ProofFile {
  uri: string;
  kind: MediaKind;
  mimeType: string;
  base64?: string;            // native picker may provide it
  durationSec?: number;       // video only, must be ≤ 10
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
  soNumber: string;           // existing SO → vendor taken from it; new SO → vendorId required
  vendorId?: string;
  part: string;
  quantity: number;
  poDate: string;
  dispatchDate: string;
  specificationsText?: string;
  specificationsFile?: { uri: string; name: string; mimeType: string; base64?: string };
}

/** One row of the company Excel after column mapping (C4). */
export interface ImportRow {
  rowNumber: number;
  soNumber?: string;
  supplier?: string;          // vendor name
  supplierContact?: string;
  poNumber?: string;
  poDate?: string;
  part?: string;
  quantity?: number;
  dispatchDate?: string;      // new POs only: entered in the C4 preview (or from an optional dispatch date column);
                              // ignored for existing POs – they keep their dispatch date
}
// 29 Dec: optional `field` = the cell that caused the issue (C4 marks it). Supabase: fill it if easy – without it the
// portal shows the message but marks no cell.
export type ImportIssueField = 'poNumber' | 'poDate' | 'soNumber' | 'supplier' | 'part' | 'quantity' | 'dispatchDate';
export interface ImportIssue { rowNumber: number; code: DataErrorCode; message: string; field?: ImportIssueField }
export interface ImportResult {
  created: number;            // new POs
  updated: number;            // existing POs updated
  skipped: number;            // rows with issues
  vendorsCreated: number;     // suppliers that were not vendors yet (created, contact from "Supplier Contact")
  newVendors: { id: string; name: string }[];  // the vendors this import created (29 Dec) – shown with "no login yet"
  issues: ImportIssue[];
}
export interface ImportSource { fileName?: string }
/** One finished Excel import, shared by the whole purchase team (C4 "Recent imports", decided 23 Dec). */
export interface ImportRecord {
  id: string;
  fileName: string;           // "Excel import" when unknown
  importedAt: string;         // timestamp
  importedBy: string;         // user name
  rowCount: number;           // filled rows handed to the import
  created: number; updated: number; skipped: number; vendorsCreated: number;
}

export interface JobFilter {
  vendorId?: string;
  soNumbers?: string[];
  includeCompleted?: boolean; // default true
  completedSince?: string;    // for performance / report periods
}

export type Unsubscribe = () => void;
```

## 2. The `DataService` interface

```ts
export interface DataService {
  // ---------- session ----------
  signIn(login: string, password: string): Promise<User>;          // INVALID_LOGIN; login = email or vendor username (case ignored)
  signOut(): Promise<void>;
  getCurrentUser(): Promise<User | null>;
  onAuthChange(cb: (user: User | null) => void): Unsubscribe;

  // ---------- vendor app (only the logged-in vendor's data) ----------
  listMyJobs(): Promise<Job[]>;                                     // active + completed (last 3 months)
  getMyVendorProfile(): Promise<Vendor>;                            // V14
  listMyAlerts(): Promise<Alert[]>;                                 // V12, newest first
  acceptJob(jobId: string): Promise<void>;                          // NOT_ALLOWED, ALREADY_ACCEPTED
  startStage(stageId: string, startDate?: string): Promise<void>;   // default today
  addProgressUpdate(input: ProgressUpdateInput): Promise<void>;
  completeStage(input: CompleteStageInput): Promise<void>;          // EOP = today
  requestDispatchDateChange(input: DateRequestInput): Promise<DateRequest>;
  withdrawDispatchDateRequest(requestId: string): Promise<void>;

  // ---------- both (RLS: vendor only own) ----------
  getJob(jobId: string): Promise<JobDetail>;                        // NOT_FOUND
  getSalesOrder(soNumber: string): Promise<SalesOrderDetail>;       // NOT_FOUND

  // ---------- admin portal ----------
  listAllJobs(filter?: JobFilter): Promise<Job[]>;
  decideDispatchDateRequest(requestId: string, decision: 'approve' | 'reject', comment?: string): Promise<void>;
  escalateJob(jobId: string, note?: string): Promise<void>;         // logs 'escalated' activity (prototype)
  markJobReviewed(jobId: string): Promise<void>;                    // C2 opened → reviewedAt = now (whole team)
  listActivity(filter?: { soNumber?: string; jobId?: string; types?: ActivityType[]; limit?: number }): Promise<ActivityEvent[]>;
  listVendors(): Promise<VendorSummary[]>;                          // C5
  getVendor(vendorId: string): Promise<Vendor>;                     // NOT_FOUND
  createVendor(input: CreateVendorInput): Promise<Vendor>;          // C5; MISSING_FIELD, DUPLICATE_VENDOR – starts without login
  createVendorLogin(vendorId: string): Promise<VendorCredentials>;  // C5; NOT_FOUND, LOGIN_EXISTS – password returned only here
  resetVendorPassword(vendorId: string): Promise<VendorCredentials>; // C5; NOT_FOUND, NO_LOGIN – old password stops working
  createPurchaseOrder(input: CreatePurchaseOrderInput): Promise<Job>;   // C7
  importPurchaseOrders(rows: ImportRow[], source?: ImportSource): Promise<ImportResult>; // C4 – also stores an ImportRecord
  listImports(limit?: number): Promise<ImportRecord[]>;             // C4 "Recent imports", newest first

  // ---------- live updates ----------
  /** Fires whenever a job, stage, update, date request or activity changes (any user, any device). */
  onDataChanged(cb: () => void): Unsubscribe;
}
```

Notes:
- **Excel export** and the **sales order report** need no own backend function: they are built in the
  frontend from `listAllJobs(filter)` (+ `getJob` where details are needed) with pure functions in `rules.ts`.
  Excel files are read/written with SheetJS in web-only code (`*.web.tsx` / `src/platform`).
- "Needs your action", "needs attention", SO grouping, health, counts, filter chips and vendor KPIs are
  **computed in the frontend** with `rules.ts` from the returned jobs – one source of logic for mock and Supabase.
- `listMyAlerts()` returns stored alerts (date request answered, new job, reminders) plus current
  late/at-risk alerts. Mock: computed from data + stored events. Supabase: `alerts` view or computed in
  `SupabaseDataService` from jobs + `activity_events`.
- Vendors are created only by the purchase team (decided 29 Dec): `createVendor` (C5 "+ Add vendor") or
  `importPurchaseOrders` (unknown supplier). Vendors cannot register. Logins: `createVendorLogin` /
  `resetVendorPassword` generate username + password; the password is shown once in the portal.
- Not in the interface yet (not designed): edit vendor, edit PO, chat, calendar. Add them the same way
  if requested (interface → mock → SQL → Supabase → hook → screen).

## 3. Error codes

```ts
export type DataErrorCode =
  | 'NOT_ALLOWED'           // wrong role / not your vendor's data
  | 'NOT_FOUND'
  | 'INVALID_LOGIN'
  | 'JOB_NOT_ACCEPTED'      // start stage before accepting
  | 'ALREADY_ACCEPTED'
  | 'STAGE_OUT_OF_ORDER'    // earlier stage not completed / another stage running
  | 'STAGE_ALREADY_STARTED'
  | 'STAGE_NOT_RUNNING'     // complete / progress on a stage that is not in progress
  | 'INVALID_DATE'          // SOP in the future or before previous EOP; requested date in the past or unchanged
  | 'PROOF_MISSING'         // no photo/video
  | 'PROOF_INVALID'         // video longer than 10 s, wrong type
  | 'REQUEST_ALREADY_OPEN'  // second pending date request for the same job
  | 'REQUEST_NOT_PENDING'   // decide/withdraw a request that is not pending
  | 'COMMENT_REQUIRED'      // reject without comment
  | 'SO_VENDOR_MISMATCH'    // PO for an existing SO with another vendor; Excel SO with two suppliers
  | 'DUPLICATE_PO'
  | 'MISSING_FIELD'         // import / new PO / new vendor
  | 'DUPLICATE_VENDOR'      // a vendor with this name exists (case and spaces ignored)      – 29 Dec
  | 'LOGIN_EXISTS'          // the vendor already has a login (one per vendor for now)       – 29 Dec
  | 'NO_LOGIN'              // new password for a vendor without login                        – 29 Dec
  | 'OFFLINE'
  | 'UNKNOWN';
```
Keep `DataError`, `errorMessages` (one user-facing English sentence per code) and `messageFor()`.

## 4. Rules (`src/data/interface/rules.ts`) – pure functions, used by UI, mock and tests

C2 history lives in `src/data/interface/history.ts` (Phase 7b): `poHistory(job, events)` builds one timeline per PO,
newest first, from the PO itself (acceptance, stage SOPs, updates with media, date requests + decisions) plus the
activity events the PO doesn't hold (job_created, reminder_sent, became_late, became_at_risk, escalated) – no duplicates.
A stage start without a logged event shows only its day. `matchesHistoryFilter` / `historyCounts` (All · Vendor · Dates ·
Team & system), `isNewSinceReview(item, reviewedBefore)` (vendor items with a time after the previous review),
`historyTimeText`.

```ts
export const RISK_DAYS_BEFORE_DISPATCH = 5;
export const REMINDER_DAYS_BEFORE_DISPATCH = [10, 5];
export const STALE_AFTER_DAYS = 3;            // open question – "No update for X days"
export const MAX_VIDEO_SECONDS = 10;
export const PERFORMANCE_PERIOD_DAYS = 90;    // open question

currentStage(stages): Stage | undefined         // running stage, else first not started
nextStageAfter(stages, stage): Stage | undefined
completedCount(stages): number
assertCanStart(job, stage, startDate?): void    // JOB_NOT_ACCEPTED | STAGE_ALREADY_STARTED | STAGE_OUT_OF_ORDER | INVALID_DATE
earliestStartDate(job, stage): string | undefined // previous EOP; stage 1: acceptance date (V7 date picker minimum)
canStart(job, stage): boolean
assertCanComplete(job, stage, proof): void      // STAGE_NOT_RUNNING | PROOF_MISSING | PROOF_INVALID
assertValidProof(proof): void

computeHealth(job, today?): Health              // done → new → late → at_risk → on_track
surfaceFinishReached(job): boolean              // stage 11 started or completed (assumption)
daysUntilDispatch(job, today?): number          // negative = late
daysLate(job, today?): number                   // 0 if not late
reminderDates(job): string[]                    // dispatchDate − 10, − 5
surfaceFinishDeadline(job): string              // dispatchDate − 5
needsVendorAttention(job, today?): boolean      // late | at_risk | new
needsAdminAction(job, today?): boolean          // late | at_risk | pendingDateRequest
attentionLabel(job, today?): { label: string; tone: Tone; todo: string } | null
   // e.g. { label: 'LATE · 1 DAY', tone: 'red', todo: 'Dispatch was 07 Dec – update or change date' }
isAwaitingUpdate(job, today?): boolean

worstHealth(jobs): Health                       // late > at_risk > new > on_track > done
groupBySalesOrder(jobs, today?): SalesOrderGroup[]
   // { salesOrder, jobs (active, attention first), completedJobs, attentionCount, worstHealth,
   //   progress (done/total), latestDispatchDate, blockingJob? }
filterNeedsAttention(groups): SalesOrderGroup[] // keeps only attention POs, counts hidden ones

validateDateRequest(job, input, today?): void   // JOB_NOT_ACCEPTED | INVALID_DATE | REQUEST_ALREADY_OPEN
validateCreatePurchaseOrder(input, existingSalesOrders, existingPoNumbers, today?): void
   // 29 Dec: dispatch date more than 2 years after today → INVALID_DATE "Dispatch date is more than 2 years away – check the date"
validateImportRows(rows, existingSalesOrders, existingPoNumbers, { deferDispatchDate?, today?, existingPoSalesOrders? }): ImportIssue[]
   // 29 Dec: EXISTING PO under another SO than in the app → skip row (NOT_ALLOWED, "a PO cannot move to another sales
   //   order"); existingPoSalesOrders = { PO number (upper case) → SO number }. Supabase: same check in the import function.
   // 29 Dec: NEW PO with a dispatch date more than 2 years away → skip row (INVALID_DATE), also with deferDispatchDate
   // missing PO date → skip row; SO with two different suppliers → SO_VENDOR_MISMATCH; duplicate PO
   // NEW PO without a valid dispatch date → skip row (deferDispatchDate: the C4 preview checks it itself)
   // an unknown supplier is NOT an issue: the import creates the vendor
newVendorsInImport(rows, issues, knownVendorNames): string[]   // suppliers the import will create (C4 preview)

// dispatch date plausibility (decided 29 Dec) – a date like 13 Oct 2173 (99999 in an Excel cell) is a typo
MAX_DISPATCH_YEARS_AHEAD = 2
latestAllowedDispatchDate(today?): string       // today + 2 years, same day
isDispatchDateTooFar(dispatchDate, today?): boolean
   // Supabase: the same check in create_purchase_order / the import function (dispatch_date <= current_date + interval '2 years')

// escalation (bug report #2, 29 Dec)
ESCALATION_REPEAT_WINDOW_MS = 3000
isRepeatedEscalation(activity, jobId, nowIso): boolean          // same PO escalated < 3 s ago → ignore, no error

// vendors and logins (C5, 29 Dec)
validateCreateVendor(input, existingNames): CreateVendorInput  // trims; MISSING_FIELD / DUPLICATE_VENDOR
vendorUsername(vendorName, takenLogins): string                // "Sample Fab Works" → "samplefabwor"; taken → "…2"
generatePassword(randomInt?): string                           // 10 chars, no look-alikes, ≥ 1 digit (real backend: server-side)
vendorLoginCounts(vendors): { total; withoutLogin }            // C5 "5 vendors · 2 without login"

computeVendorPerformance(jobs, today?): Omit<VendorSummary, 'vendor'>
buildSalesOrderReport(jobs, period?): SalesOrderReport   // optional (C10)
overviewCounts(jobs, today?): { all; late; atRisk; dateRequest; new; onTrack; awaitingUpdate }
```

`Tone = 'green' | 'blue' | 'grey' | 'amber' | 'red' | 'purple'` (see design.md colors).

## 5. Behaviour per function (both implementations must match)

| Function | Checks (error) | Effect | Activity event |
|---|---|---|---|
| `acceptJob` | own job (NOT_ALLOWED); status new (ALREADY_ACCEPTED) | status → accepted, acceptedAt | job_accepted |
| `startStage` | accepted (JOB_NOT_ACCEPTED); stage not started (STAGE_ALREADY_STARTED); all earlier completed, none running (STAGE_OUT_OF_ORDER); startDate ≤ today and ≥ previous EOP – stage 1: ≥ acceptance date (INVALID_DATE) | stage in_progress, startDate; job in_progress | stage_started |
| `addProgressUpdate` | stage running (STAGE_NOT_RUNNING); one valid proof (PROOF_MISSING/INVALID) | upload media; update (isCompletion false); lastUpdateAt | progress_update |
| `completeStage` | stage running; one valid proof | upload; update (isCompletion true); stage completed, endDate = today; if stage 13 → job completed | stage_completed |
| `requestDispatchDateChange` | own job; accepted (JOB_NOT_ACCEPTED); not completed; no pending request (REQUEST_ALREADY_OPEN); requestedDate ≥ today and ≠ dispatchDate (INVALID_DATE) | request pending | date_request_created |
| `withdrawDispatchDateRequest` | own request; pending (REQUEST_NOT_PENDING) | status withdrawn | date_request_withdrawn |
| `decideDispatchDateRequest` | admin (NOT_ALLOWED); pending; reject needs comment (COMMENT_REQUIRED) | approve → job.dispatchDate = requestedDate; status approved/rejected; vendor alert | date_request_approved / _rejected |
| `escalateJob` | admin | – (prototype). Same PO escalated less than 3 s ago (`isRepeatedEscalation`) → nothing happens, **no error** (double click, 29 Dec) | escalated (once) |
| `markJobReviewed` | admin (NOT_ALLOWED); job exists (NOT_FOUND) | job.reviewedAt = max(now, lastVendorActivityAt) – so a vendor timestamp ahead of the clock can't keep it "not reviewed"; shared by the whole purchase team; `hasUnreviewedUpdate` = lastVendorActivityAt > reviewedAt | – |
| `createPurchaseOrder` | admin; fields (MISSING_FIELD); PO unique (DUPLICATE_PO); existing SO → vendor must match or be empty (SO_VENDOR_MISMATCH); new SO → vendorId required | creates SO if needed, PO (status new, originalDispatchDate = dispatchDate), 13 stages, vendor alert "new job" | job_created |
| `importPurchaseOrders` | admin; same checks per row | create unknown suppliers as vendors (contact person from "Supplier Contact"); create POs; update existing POs (part, quantity, PO date – **never the dispatch date**, decided 23 Dec); result with issues, `vendorsCreated` and `newVendors` (id + name; created **without login**); stores an `ImportRecord` (file name, time, user, counts) for the whole team | job_created per PO |
| `listImports` | admin (NOT_ALLOWED) | – newest first, optional limit | – |
| `signIn` | login = email (purchase team, demo vendors) or generated vendor username, case ignored (INVALID_LOGIN) | session | – |
| `createVendor` | admin; name required (MISSING_FIELD); name unique, case and spaces ignored (DUPLICATE_VENDOR) | vendor with trimmed fields, **no login** | – |
| `createVendorLogin` | admin; vendor exists (NOT_FOUND); no login yet (LOGIN_EXISTS) | user with role vendor + vendor_id; username = `vendorUsername(name, all logins)`; random password; returns both **once** | – |
| `resetVendorPassword` | admin; vendor exists (NOT_FOUND); has a login (NO_LOGIN) | new random password (old one stops working), passwordSetAt = now; returns it **once** | – |
| `listVendors` / `getVendor` | admin | `vendor.login` = { username, createdAt, passwordSetAt } of its login, absent without one; `getMyVendorProfile` never contains `login` | – |

Reminders (`reminder_sent`) and `became_late` / `became_at_risk` events are created by a scheduled job in
Supabase (later phase). The mock seeds them; `listMyAlerts()` also computes current late/at-risk alerts.

---

## 6. Supabase mapping (for the database side)

Implementation lives in `supabase/migrations/*.sql`, `supabase/seed.sql` and `src/data/supabase/SupabaseDataService.ts`.
`SupabaseDataService` only reads tables/views (filtered by RLS) and calls SQL functions (RPC) for every change.
The phone/portal never connect to Postgres directly – always through Supabase's HTTPS API with the user's session.

**Tables**
- `vendors` (id, name, contact_person, phone, email, address)
- `profiles` (id = auth.users.id, full_name, role 'vendor'|'admin', vendor_id)
- `sales_orders` (id, so_number unique, vendor_id not null)
- `purchase_orders` (id, po_number unique, sales_order_id, part, quantity, po_date, dispatch_date,
  original_dispatch_date, status, accepted_at, last_update_at, reviewed_at, specifications_path, specifications_text, created_at)
  – `reviewed_at` is set by the RPC `mark_job_reviewed` (admin only) and must not be readable by vendors (view / column
  privilege); `lastVendorActivityAt` = max(accepted_at, last_update_at, newest vendor activity) is computed in the view
  – vendor_id is taken from the sales order (no own column, or a generated/checked copy)
- `stage_types` (id, name, position 1..13)
- `po_stages` (id, po_id, stage_type_id, position, status, start_date, end_date) – 13 rows per PO, created by `create_purchase_order`
- `stage_updates` (id, po_stage_id, created_by, comment, is_completion, created_at)
- `media` (id, stage_update_id, storage_path, kind, taken_at, lat, lng)
- `date_requests` (id, po_id, current_date, requested_date, reason, comment, status, created_by, created_at, decided_by, decided_at, decision_comment)
  – partial unique index: one `pending` per po_id
- `activity_events` (id, type, po_id, text, media_count, stage_name, created_by, created_at)
- `import_records` (id, file_name, imported_at, imported_by → profiles, row_count, created, updated, skipped,
  vendors_created) – written by `import_purchase_orders`, read by admins only (Phase 8)
- vendor logins (29 Dec): a Supabase Auth user per vendor login + `profiles` row (role 'vendor', vendor_id,
  username unique, password_set_at). Supabase Auth needs an email: e.g. a synthetic `<username>@vendors.invalid`;
  `signIn` with a username maps to it. `vendors.name`: unique index on `lower(trim(name))` (DUPLICATE_VENDOR).
  `createVendorLogin` / `resetVendorPassword` need the service role → an **Edge Function** (admin check, generate
  username + password server-side, create / update the auth user, return the password once). Never the service key in the app.
- later: `push_tokens` (user_id, token), reminder job (pg_cron + Edge Function)

**Helper functions:** `is_admin()`, `my_vendor_id()`, `can_see_po(po_id)`.

**RLS:** select allowed for admin, or for a vendor when the row belongs to their vendor (via sales order).
No direct insert/update/delete for vendors – only through the SQL functions below (security definer,
checking `auth.uid()` and the rules; raising errors whose message is the `DataErrorCode`).

**SQL functions (RPC):** `accept_job(po_id)`, `start_stage(stage_id, start_date)`,
`add_progress_update(stage_id, comment, media jsonb)`, `complete_stage(stage_id, comment, media jsonb)`,
`request_dispatch_date_change(po_id, requested_date, reason, comment)`, `withdraw_dispatch_date_request(request_id)`,
`decide_dispatch_date_request(request_id, decision, comment)`, `escalate_job(po_id, note)`,
`create_purchase_order(...)`, `import_purchase_orders(rows jsonb, file_name text)` (also inserts the `import_records` row
and returns the created vendors), `create_vendor(...)` (29 Dec). `escalate_job` ignores a repeat for the same PO within 3 s.
Edge Functions: `create-vendor-login`, `reset-vendor-password` (29 Dec).

**Storage:** bucket `proof` (photos/videos, path `po_id/stage_id/uuid.ext`), bucket `specifications` (PDFs).
Upload happens in `SupabaseDataService` before calling the RPC with the storage paths.

**Realtime:** publication on `purchase_orders`, `po_stages`, `stage_updates`, `date_requests`, `activity_events`
→ `onDataChanged` invalidates TanStack Query caches.

**Errors:** map Postgres exception messages to `DataErrorCode` in one function (`toDataError`).

**Verification:** the contract test suite (`src/data/__tests__/contract.test.ts`) must pass against the mock
and against local Supabase (`EXPO_PUBLIC_DATA_SOURCE=supabase` + `npx supabase db reset`).
