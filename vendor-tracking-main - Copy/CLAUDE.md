# Notes for Claude Code (and other coding agents)

Read AGENTS.md (Expo rules) and README.md first.

## Architecture rules – keep them
- Screens (`src/app`, and `src/screens` for hook-using parts of screens such as the C1 dialogs) only use hooks from `src/hooks` and types/rules from `@/data`. They never import `src/data/supabase` or `@supabase/supabase-js`.
- The data interface (`src/data/interface/types.ts`) is the contract. When adding a feature that needs data:
  1. add types + a method to `DataService`,
  2. implement it in `MockDataService` AND `SupabaseDataService`,
  3. add SQL (tables / RLS / function) as a NEW file in `supabase/migrations`,
  4. add a hook in `src/hooks`, then build the screen.
- Business rules (stage order, locked dates, proof required) are enforced in SQL functions and mirrored in the mock. Errors use the `DataErrorCode` names.
- Platform-specific code goes to `src/platform` or `*.web.tsx` files.
- UI components live in `src/ui` and mirror the Figma components; colors follow `src/ui/theme.ts` (green done, blue current, grey not started / on track, amber at risk, red late, purple date requests).

## Commands
- `npx expo start` (press w for web) · `npm run typecheck` · `npm test`
- `./scripts/check.sh` = type check + all tests at the same time (run it after every change) · `npm run demo:excel` writes the demo Excel files again
- Local DB: `npx supabase start` · `npx supabase db reset` (re-runs migrations + seed) · `npx supabase stop`
- Always use `npx expo install <pkg>` for Expo/React Native packages.

## Demo mode
`EXPO_PUBLIC_DEMO_MODE` (see `docs/spike-plan.md`). Scenarios and simulated vendors live in `src/data/mock/` and are reached through `demo` in `src/data/index.ts`, which is null without the mock. They are not part of `DataService`; nothing of the demo may show in the real app.

## Next features
Built since the starter: Excel import/export, calendars, insights, forecast. Open: chat (V9, needs new tables – agree with the database colleague first), push reminders (Supabase cron + Edge Function + expo-notifications), video compression.
