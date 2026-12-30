# Implementation plan – phases with approval points

**Rule for every phase:** work in small steps, keep the app running, then **stop** and report:
what was done, changed files, how to check it (commands, screens, login), test results
(`npm run typecheck`, `npm test`), open questions. **Wait for approval** before the next phase.
Commit after each approved phase (message starts with the phase number, e.g. `P4: V2 My jobs grouped by SO`)
and **remind the user to push to GitHub** (ask "Shall I push now?" – push only after a yes). Suggest extra
commits + pushes after bigger working steps inside a phase. Never commit `.env` or other secrets.

The order is: **frontend first on mock data (phases 1–9), Supabase last (phase 10), then the cross-device demo (11).**
Switching to Supabase must not require any change in `src/app`, `src/ui` or `src/hooks`.

---

## Phase 0 – Repository and understanding (no code changes)
- **GitHub first** (see `github-setup.md`): check that the user has created a private GitHub repo; check
  `.gitignore` (no `.env`, `node_modules`, `supabase/.temp`); with approval: `git init`, first commit
  "P0: starter code (10 Dec) + docs", add the remote, push. Agree with the user: commits on `main` or one branch per phase.
- Read all docs, the PNGs and the existing code. Run the starter once (`npm install`, `npx expo start`, press `w`).
- Report: short summary of the product and the changes, the planned file/route structure, packages you want to add,
  and questions. **Approval needed.**

## Phase 1 – Data interface, rules, unit tests
- Replace `src/data/interface/types.ts` with the contract in data-interface.md (types, `DataService`, error codes, messages).
- Rewrite `src/data/interface/rules.ts` (all functions and constants in data-interface.md §4). Make "today" injectable.
- Set up tests: Jest with `jest-expo` (`npx expo install jest-expo jest @types/jest -- --save-dev`, script `npm test`).
- Unit tests for every rule: stage order, start/complete checks, proof validation (video > 10 s), health
  (late / at risk boundaries: dispatch − 5 days exactly, dispatch date = today, Surface Finish started vs not),
  needs attention / needs action, SO grouping + worst status, date request validation, import validation
  (missing PO date, SO with two suppliers, duplicate PO), vendor performance (on-time, average delay).
- It's fine if screens don't compile against the new types yet – keep them out of the typecheck temporarily
  (e.g. move old screens to `src/_old/` excluded in tsconfig) and delete them as they get rebuilt.
- **Done when:** typecheck passes for `src/data`, all rule tests green. **Approval.**

## Phase 2 – Mock implementation, demo data, contract tests
- Rewrite `src/data/mock/MockDataService.ts` to implement the full interface: same checks and errors as the table in
  data-interface.md §5, activity events, alerts, delays (150–400 ms), `onDataChanged` listeners, vendor isolation
  (a vendor only gets their own data, admin-only functions throw `NOT_ALLOWED`).
- Rewrite `src/data/mock/seed.ts` with the **demo data story** (design.md §5), dates relative to today.
- Contract test suite `src/data/__tests__/contract.test.ts`: a function `runContractTests(makeService)` that tests the
  `DataService` behaviour (logins, vendor isolation, accept, start out of order, complete without proof, date request
  flow incl. one-open-request, approve changes dispatch date, reject needs comment, create PO for existing SO with wrong
  vendor, expected demo counts on day D). Run it against the mock now; Phase 10 runs it against Supabase.
- **Done when:** contract tests green on the mock. **Approval.**

## Phase 3 – UI foundation and navigation
- `src/ui/theme.ts` with the tones from design.md §1 (amber, purple; no dark orange). Components from design.md §1.
- Routes (Expo Router, suggestion):
  - vendor: `(vendor)/(tabs)/jobs` (V2/V2b via filter state), `alerts` (V12), `profile` (V14), optional `calendar`, `chat`;
    `(vendor)/job/[id]/index` (V3 family), `stages` (V3c), `stage/[stageId]` (V4/V7), `complete` (V5, modal),
    `done` (V6), `progress` (V11), `date-request` (V8/V8c), `date-request/status` (V8b)
  - admin: `admin/index` (C1/C1b via `?view=so`; C7 New PO and C4 Excel are dialogs on it since 23 Dec, in
    `src/screens/admin/`), `admin/orders/[id]` (C2),
    `admin/sales-orders/[so]` (C8), `admin/vendors` (C5), `admin/activity` (C6),
    optional `admin/reports`, `admin/reports/result` (C9/C10), `admin/calendar` (C3)
- Hooks in `src/hooks` (TanStack Query) for every interface function; mutations invalidate the right queries;
  `onDataChanged` invalidates everything relevant (live updates).
- Feature flags from `.env` (`EXPO_PUBLIC_FEATURE_CHAT`, `_CALENDAR`, `_REPORTS`, default false).
- Role guards: vendor routes only for vendors, admin routes only for admins (web).
- **Done when:** app starts, login works for all demo users, empty screens reachable via tabs/sidebar. **Approval.**

## Phase 4 – Vendor app A (lists and job screen)
- V1 Login, V2/V2b My jobs (SO groups, attention rows, filter, completed row, Active/Completed tabs, Alerts tab badge),
  V3 job screen with all variants (normal, request pending, late, just accepted, completed), V3c all stages, V4 locked stage.
- Accept job from V2 (→ V3f state).
- Component tests (React Native Testing Library) for: PO row variants, DispatchRow variants, StageStepper caption/outline.
- **Done when:** the screens match the PNGs for the demo data, and other data renders correctly (try another vendor).
  **Approval.**

## Phase 5 – Vendor app B (actions)
- V7 start stage (SOP default today, earlier date allowed per rules), V5 complete stage (**camera only**:
  `expo-image-picker` `launchCameraAsync`, photo or video ≤ 10 s, one proof; date/time + optional location via
  `expo-location`), V6 completed, V11 progress update, V8/V8c ask for a new dispatch date, V8b request status
  (withdraw), V12 alerts (grouped, tap → job), V14 profile + log out.
- Web fallback for camera: the vendor app is for phones; on web use a file input with `capture` – acceptable for dev only.
- All errors shown with `messageFor()`; buttons disabled using `rules.ts` (no forbidden action reachable).
- **Done when:** the full vendor flow works on the mock in Expo Go on a phone: accept → start RM … complete with photo →
  next stage; ask for new date → pending state; alerts. **Approval.**

## Phase 6 – Admin portal A (overview and details)
- Sidebar with counts, C1 Overview (Needs your action, PO list, search, chips, List | Group by SO), C1b,
  C2 PO detail (decide request: approve / reject with comment dialog; escalate; call vendor), C8 SO detail.
- **Done when:** approve/reject works on the mock and changes the vendor side data (same device). **Approval.**

## Phase 7 – Admin portal B
- C5 Vendors & performance (computed), C6 Activity log (filters incl. SO), C7 New PO (existing SO → locked vendor;
  new SO → pick vendor; 13 stages created; vendor alert).
- **Done when:** a PO created in C7 appears for the vendor in V2 as ACCEPT TODAY (same device, mock). **Approval.**

## Phase 8 – Excel import / export (web only)
- C4: read `.xlsx` with SheetJS (install as documented on cdn.sheetjs.com; the npm `xlsx` package is outdated),
  column mapping to `ImportRow`, `validateImportRows`, preview, `importPurchaseOrders`; export with the company layout.
  Keep SheetJS in web-only files so the phone bundle doesn't include it.
- Add a sample Excel file to `docs/samples/` (generated from the demo data) for testing.
- **Done when:** import of the sample file shows the expected issues; export opens in Excel. **Approval.**
- *Changed 23 Dec:* the format is exactly `docs/company_excel_format.xlsx`; C7 and C4 are dialogs on C1
  ("+ Add POs": Enter manually | Import from Excel; "Export Excel" with optional extra columns).

## Between 8 and 9 – Colleagues' feedback (29 Dec, done)
- Bug fixes from the colleague's test report (branch `bugfixes`, merged).
- Vendors and logins (branch `vendor-accounts`): "+ Add vendor", "Create login" / "Set new password" (shown once),
  login badges + "without login" filter in C5, vendor page `/admin/vendors/[id]`, C4 import as one review page with
  the created vendors. New interface methods `createVendor`, `createVendorLogin`, `resetVendorPassword` → Phase 10
  needs them in SQL + Edge Functions (data-interface.md §5–6).

## Phase 9 – Optional: sales order report – *dropped for the prototype (29 Dec); the Excel export covers it*
- C9/C10 behind `EXPO_PUBLIC_FEATURE_REPORTS`, built with `buildSalesOrderReport`; PDF export via print stylesheet
  or a small PDF library on web; Excel export with SheetJS.

## Phase 10 – Local Supabase (Docker)
- New init migration matching data-interface.md §6 (tables, indexes incl. one pending request per PO, helper functions,
  RLS, SQL functions with the same checks/errors as the mock, storage buckets + policies, realtime publication).
- `supabase/seed.sql` with the same demo data story (dates relative to `current_date`, demo users with password).
- Rewrite `SupabaseDataService` (reads + RPCs + uploads + realtime → `onDataChanged`, `toDataError` mapping).
  Optionally generate types with `npx supabase gen types typescript --local`.
- Run the contract tests against local Supabase (`npm run test:contract:supabase`, needs `npx supabase start` +
  `npx supabase db reset`).
- **Done when:** contract tests green on Supabase **and** on the mock; switching only via `.env`. **Approval.**

## Phase 11 – Cross-device demo and handover
- Run the demo script (design.md §6) with the laptop's Wi-Fi/hotspot: portal in the laptop browser, app in Expo Go on
  the phone, `.env` with the laptop's network IP (not localhost), firewall allowed for ports 8081 and 54321.
- Write `docs/demo.md` (step-by-step demo + troubleshooting) and update `README.md` and `CLAUDE.md`
  (setup, commands, architecture, how the database side can replace/extend the Supabase part and verify it with the
  contract tests).
- **Done when:** a change on the phone appears live in the portal and the other way round. **Approval.**

## Later / optional (only on request)
- Real push notifications (needs a development build instead of Expo Go, at least on Android; Expo push tokens,
  `push_tokens` table, scheduled Supabase job for 10/5-day reminders and late/at-risk events).
- Chat (V9), calendar (V10, C3 – needs a new design), add/edit vendor, edit PO, hosted Supabase (Mumbai).

## Definition of done (whole project)
- Every screen in design.md exists (optional ones behind flags) and follows the PNGs and the logic described there.
- All navigation from design.md §4 works and always opens the screen for the same PO.
- Rules only in `rules.ts` (+ mirrored in SQL); no business logic duplicated in screens.
- `npm run typecheck` clean, unit + component + contract tests green (mock and Supabase).
- Mock ↔ Supabase switch only via `.env`. Demo works on laptop + phone in the laptop's local network.
