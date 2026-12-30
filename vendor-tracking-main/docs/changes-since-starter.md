# What changed since the starter code (10 Dec 2026)

The starter code in this repo has the right **architecture** (Expo + Expo Router, data interface with
Mock and Supabase implementations, TanStack Query hooks, local Supabase with migrations/RLS/SQL
functions). Its **content** is from before the 14 Dec and 22 Dec decisions. Use this list to update it.

## Keep

- Folder structure and architecture rules (`src/app`, `src/data/interface`, `src/data/mock`,
  `src/data/supabase`, `src/hooks`, `src/ui`, `src/platform`, `supabase/`).
- `DataService` + `DataError` pattern, `messageFor()`, env switch in `src/data/index.ts`
  (`EXPO_PUBLIC_DATA_SOURCE=mock|supabase`), mock delays, SessionProvider, TanStack Query setup.
- Pattern: rules in `rules.ts` (used by UI + mock), enforcement again in SQL functions.
- Supabase setup (`supabase/config.jsonc`, local Docker workflow), storage bucket `proof`, realtime.

## Data model / interface – change

| Starter | New |
|---|---|
| Stages per PO are a **subset** (4–6 stages) | **Always all 13 stages**, fixed order (see requirements.md) |
| `Stage.plannedStart / plannedEnd` | **Remove.** Only `startDate` (SOP) and `endDate` (EOP) |
| `Stage.isReminderStage` (Surface Finish reminder) | **Remove.** Reminders are 10 / 5 days before dispatch |
| `Job.expectedFinish` (vendor's promise) | **Remove.** Only `dispatchDate` (current) + `originalDispatchDate` |
| `acceptJob(jobId, expectedFinish)` | `acceptJob(jobId)` – no date |
| `changeExpectedDate(jobId, newDate, reason)` | **Remove.** Replaced by `requestDispatchDateChange`, `withdrawDispatchDateRequest`, `decideDispatchDateRequest` |
| `DateChange` type | Replaced by `DateRequest` (pending/approved/rejected/withdrawn) |
| `soNumber` on Job only | **SalesOrder** concept: `salesOrderId`, grouping helpers, `getSalesOrder`, `listSalesOrders` |
| `Health = on_track/due_soon/overdue/done/new` | `Health = new/late/at_risk/on_track/done` (dispatch-date + 5-day rule) |
| `STALE_AFTER_DAYS = 3` used as hard rule | Keep as one constant, marked as open question |
| `completeStage({ proof: ProofFile[] })` multiple files, `endDate` from UI | Exactly **one** proof file; EOP set to today by the service |
| `startStage(stageId, startDate)` | `startStage(stageId, startDate?)` – default today; validation rules |
| Error `DATE_LOCKED` used for "already started" | New codes (see data-interface.md): `STAGE_ALREADY_STARTED`, `JOB_NOT_ACCEPTED`, `REQUEST_ALREADY_OPEN`, `SO_VENDOR_MISMATCH`, … |
| `onJobsChanged(cb)` | Renamed to `onDataChanged(cb)` (also fires for date requests and activity) |
| No alerts / activity / vendors / create PO / import | New: `listMyAlerts`, `listActivity`, `listVendors`, `getVendor`, `getMyVendorProfile`, `createPurchaseOrder`, `importPurchaseOrders`, `escalateJob` |

Full contract: **data-interface.md**.

## Rules (`rules.ts`) – change

- `computeHealth`: new logic (late = after dispatch date; at risk = 5-day Surface Finish rule; no planned dates).
- Remove all planned-date logic (`due_soon`, "Ends in n days", expected finish).
- Add: `STAGE_NAMES`, `RISK_DAYS_BEFORE_DISPATCH = 5`, `REMINDER_DAYS_BEFORE_DISPATCH = [10, 5]`,
  `needsVendorAttention`, `needsAdminAction`, `groupBySalesOrder`, `worstHealth`, `daysLate`,
  `daysUntilDispatch`, `reminderDates`, `surfaceFinishDeadline`, `validateDateRequest`,
  `computeVendorPerformance`, `validateImportRows`, (optional) `buildSalesOrderReport`.

## Demo data – change

- Replace `src/data/mock/seed.ts` and `supabase/seed.sql` with the **demo data story** in design.md
  (vendors, SOs, POs 03437/03498/03512/03530/03409/03415/03420/03401/03388, all 13 stages each,
  updates, date requests, activity). Dates relative to today.

## Screens – change

Colors: dark orange (`#c2410c`) is **replaced by amber** (`#b45309` text, `#d97706` strong); **purple** added
for date requests; reminders are grey. Update `src/ui/theme.ts` and the "tone" mapping.

| Starter route | Status | New (see design.md) |
|---|---|---|
| `login.tsx` | update | V1 (shared login; vendor → app, admin → portal) |
| `(vendor)/(tabs)/jobs.tsx` (Active/Completed, "Needs your action"/"In progress" groups) | **rebuild** | V2 / V2b: grouped by SO, filter All / Needs attention, highlighted attention rows |
| `(vendor)/(tabs)/alerts.tsx` (derived list) | rebuild | V12: grouped alerts from `listMyAlerts()` |
| `(vendor)/(tabs)/profile.tsx` | rebuild | V14 |
| `(vendor)/(tabs)/calendar.tsx` | optional | V10 – hide behind feature flag (default off) |
| `(vendor)/job/[id]/index.tsx` | **rebuild** | V3 family (current stage, request pending, late, just accepted) |
| `(vendor)/job/[id]/stage/[stageId].tsx` | rebuild | V7 (start stage) / V4 (locked) |
| `(vendor)/job/[id]/complete.tsx` (gallery allowed, multiple files) | rebuild | V5 (camera only, one photo or video) |
| `(vendor)/job/[id]/done.tsx` | update | V6 |
| `(vendor)/job/[id]/change-date.tsx` | **replace** | V8 / V8c (ask for new dispatch date) + V8b (request status) |
| `(vendor)/job/[id]/chat.tsx` | optional | V9 – feature flag (default off) |
| – | **new** | V3c all 13 stages, V11 progress update |
| `admin/index.tsx` (KPI dashboard + alerts) | **rebuild** | C1 / C1b Overview (Needs your action + PO list, List / Group by SO) |
| `admin/orders/[id].tsx` (planned dates, yellow fields) | rebuild | C2 |
| `admin/excel.tsx` (placeholder) | build | C4 |
| `admin/calendar.tsx` | optional | C3 – feature flag (default off), outdated design |
| – | **new** | C5 vendors, C6 activity log, C7 new PO, C8 sales order detail, C9/C10 report (optional) |
| `src/ui/StageStepper.tsx` (labels under bars) | rebuild | 13 bars + caption, "viewing" outline, "All 13 stages ›" |
| `src/ui/JobCard.tsx` | replace | PO row (normal / attention) inside SO group |

## Supabase – change (last phase)

- New migration(s) instead of editing the old one is fine for the prototype; simplest: replace
  `20261210000000_init.sql` with a new init migration that matches data-interface.md (the DB has no real data yet).
- Tables: add `sales_orders`, `date_requests`, `activity_events`; change `purchase_orders`
  (`sales_order_id`, `original_dispatch_date`, `accepted_at`, `specifications_path`, `specifications_text`,
  remove `expected_finish`), `po_stages` (remove planned dates; `start_date`, `end_date`), `stage_types`
  (13 rows, no reminder flag), drop `date_changes`.
- SQL functions: `accept_job`, `start_stage`, `add_progress_update`, `complete_stage`,
  `request_dispatch_date_change`, `withdraw_dispatch_date_request`, `decide_dispatch_date_request`,
  `create_purchase_order`, `import_purchase_orders`, `escalate_job`. Remove `change_expected_date`.
- RLS: vendor sees only own vendor's SOs/POs/stages/updates/media/requests/activity; admin sees all.
- Seed: same demo story as the mock.

## Docs / config

- Update `CLAUDE.md` (architecture rules, new colors, screen IDs, commands) and `README.md` at the end.
- `.env.example`: keep `EXPO_PUBLIC_DATA_SOURCE`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY`;
  add feature flags `EXPO_PUBLIC_FEATURE_CHAT=false`, `EXPO_PUBLIC_FEATURE_CALENDAR=false`,
  `EXPO_PUBLIC_FEATURE_REPORTS=false`.
