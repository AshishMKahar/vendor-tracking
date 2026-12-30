# Vendor Tracking App – starter

One Expo (React Native) codebase for:
- **Vendor app** (Android, also runs on iPhone via Expo Go): My jobs, Job with stage overview, start / complete stages with photo or video proof, change expected date.
- **Admin portal** (web, `/admin`): dashboard with live updates, PO detail with stages, proof and date history.

The UI talks to data **only through the data interface** (`src/data/interface`). Two implementations exist:
- `MockDataService` – in-memory demo data, no database needed.
- `SupabaseDataService` – Supabase (local on your PC via Docker, or cloud later).

Switch with `EXPO_PUBLIC_DATA_SOURCE` in `.env` (see `.env.example`).

## Quick start (mock data)

```bash
npm install
cp .env.example .env          # Windows: copy .env.example .env
npx expo start
```
Press `w` for the web app, or scan the QR code with **Expo Go** on your phone (same Wi-Fi).
Demo logins (password `demo1234`): `vendor@demo.local`, `vendor2@demo.local`, `admin@demo.local`.

**Demo mode** (mock data only, on while developing): the login page starts one of five scenarios with one click; `/demo` shows
the portal and the vendor app side by side. Switch it off with `EXPO_PUBLIC_DEMO_MODE=false`. More: `docs/spike-plan.md`.

## With local Supabase

Requires Docker Desktop running.
```bash
npx supabase start            # first run downloads images (can take 5–15 min)
npx supabase status           # shows API URL and Publishable (anon) key
```
In `.env`: `EXPO_PUBLIC_DATA_SOURCE=supabase`, `EXPO_PUBLIC_SUPABASE_URL=http://<your-PC-IP>:54321`, `EXPO_PUBLIC_SUPABASE_KEY=<publishable key>`.
Then `npx expo start --clear`. Database UI: http://127.0.0.1:54323. Reset demo data: `npx supabase db reset`.

See **Setup guide (PDF)** for the full step-by-step instructions for Windows and macOS.

## Project structure

```
src/
  app/                    Expo Router: one file = one screen
    login.tsx             V1 Login
    (vendor)/             vendor app (tab bar + job screens)
      (tabs)/jobs.tsx     V2 My jobs
      job/[id]/index.tsx  V3 Job: stage overview + current stage
      job/[id]/complete   V5 Complete stage (also "add progress update")
      job/[id]/done       V6 Stage completed
      job/[id]/stage/[stageId]  V7 Start stage / V4 locked next stage
      job/[id]/change-date      V8 Change expected date
    admin/                admin portal (sidebar)
      index.tsx           C1 Dashboard
      orders/[id].tsx     C2 PO detail
  screens/admin/          parts of screens that use hooks (C1 dialogs "+ Add POs", "Export Excel") – same rules as app/
  data/                   DATA INTERFACE + implementations (no UI code)
    interface/types.ts    the contract: types, DataService, error codes
    interface/rules.ts    shared business rules (stage order, health)
    mock/                 MockDataService + demo data
    supabase/             SupabaseDataService (only place using supabase-js)
    index.ts              picks the implementation from .env
  hooks/useJobs.ts        data hooks (TanStack Query) – screens use only these
  session/                logged-in user
  ui/                     UI kit from Figma: StageStepper, JobCard, Button, Badge …
  platform/pickProof.ts   camera / gallery (Android, web)
supabase/
  migrations/             tables, access rules (RLS), stage logic functions, storage, realtime
  seed.sql                demo data (same as mock)
  config.jsonc            local Supabase settings
```

## Rules
- Screens (`src/app`, `src/screens`) never import `@/data/supabase`, `supabase-js` or `@/platform` – only `@/hooks`, `@/data` and `@/ui`.
- Business rules are enforced in the database functions (`supabase/migrations`) and mirrored in the mock.
- Colors follow the Figma legend: green done, blue current, grey not started, orange attention, red problem.

## Not in this starter yet
Calendar, Excel import/export, chat (placeholder screens), push notifications, video compression.

## Useful commands
`./scripts/check.sh` (type check + all tests) · `npm run typecheck` · `npx supabase db reset` · `npx supabase stop` · `npx expo start --clear`
