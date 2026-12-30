# src/_old – parked starter code (temporary)

These files are from the 10 Dec starter and do not match the new data contract
(`docs/data-interface.md`). They were moved here in Phase 1 so the rest of the project
typechecks. This folder is excluded from `tsconfig.json` and from Jest.

Each file is deleted once its replacement is built:

| Parked file(s) | Replaced in |
|---|---|
| ~~`hooks/useJobs.ts`, `app/(vendor)/_layout`, `app/(vendor)/(tabs)/_layout`, `app/admin/_layout`~~ | Phase 3 – deleted |
| ~~`ui/JobCard.tsx`, `ui/StageStepper.tsx`, vendor list / job screens~~ | Phase 4 – deleted |
| ~~`platform/pickProof.ts`, stage / date screens~~ | Phase 5 – deleted |
| ~~`app/admin/index.tsx`, `app/admin/orders/[id].tsx`~~ | Phase 6 (C1, C2) – deleted |
| `app/admin/excel.tsx` | Phase 8 (C4) |
| `app/admin/calendar.tsx` | optional C3 (feature flag) |
| `data/supabase/SupabaseDataService.ts` | Phase 10 |

Delete the whole folder when it is empty.
