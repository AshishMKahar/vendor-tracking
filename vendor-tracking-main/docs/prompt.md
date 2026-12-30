# Start prompt for Claude Code

Copy everything between the lines into Claude Code, opened in the project folder
(the starter code from 10 Dec with this `docs/` folder inside).

---

You are working on the **Vendor Tracking App**: one Expo (React Native + TypeScript) codebase
that contains a **vendor app** (Android/iPhone) and an **admin portal** (web), with a data interface
that can run on mock data or on a **local Supabase** (Docker).

The existing code is a starter from 10 Dec 2026. Since then, the requirements and the design changed
a lot (13 fixed stages, no planned dates, dispatch date requests with approval, the 5-day rule,
sales orders, new screens, new colors, a simplified admin portal). Everything you need is in `docs/`.
You do **not** have access to earlier conversations – `docs/` is complete.

**First:** read, in this order: `docs/README.md`, `docs/requirements.md`, `docs/changes-since-starter.md`,
`docs/design.md` (and look at the PNGs in `docs/screens/`), `docs/data-interface.md`, `docs/plan.md`, `docs/github-setup.md`,
then `CLAUDE.md`, `AGENTS.md`, `README.md` and the existing code.

**Goal (end result):**
1. The complete vendor app and admin portal as designed in `docs/design.md` / `docs/screens/`,
   implemented against the data interface in `docs/data-interface.md`.
2. Business rules in `rules.ts`, a mock implementation with the demo data story, and unit tests
   (rules + a contract test suite that runs against any `DataService` implementation).
3. At the very end: a working local Supabase (Docker) implementation – migrations, RLS, SQL functions,
   seed with the same demo data, `SupabaseDataService` – so that I can demonstrate the whole use case
   with my laptop (admin portal in the browser + Supabase) and my phone (Expo Go) in the laptop's local
   Wi-Fi/hotspot: a change on the phone appears live in the portal and the other way round.
4. Switching from mock to Supabase must only need `.env` changes – no frontend changes.
   The database side colleague must be able to take over or replace the Supabase part later
   and use my code and the contract tests to verify it.

**How to work:**
- **Step 0 is GitHub:** before any code change, help me put the project (starter code + `docs/`) into my private
  GitHub repository as described in `docs/github-setup.md` (check `.gitignore`, first commit, push).
- **Always remind me to push:** after every approved phase, commit (message starts with the phase, e.g. `P4: …`) and
  ask me whether to push to GitHub now – push only after my yes. Also suggest a commit + push after bigger working
  steps inside a phase. Never commit `.env` or other secrets.
- Follow the phases in `docs/plan.md`, in order. Work in small steps.
- **Stop after every phase** (and before any bigger decision): summarize what you did, list changed files,
  tell me exactly how I can check it (commands, which screens, which login), report test results,
  and list open questions. **Wait for my approval** before you continue.
- Before you start Phase 1, give me a short summary of your understanding and any questions
  (Phase 0 in the plan). Don't write code in Phase 0.
- Keep the architecture rules from `CLAUDE.md` and `docs/data-interface.md`: screens only use hooks;
  nothing in `src/app` or `src/ui` imports Supabase; all data goes through the `DataService` interface.
- Use the screen IDs (V2, C1, …) in commits, file comments and your summaries.
- If the docs and the PNGs disagree, the docs win. If something is unclear or missing, ask me –
  don't invent product decisions. Where the docs list an assumption, implement the assumption and
  keep it easy to change (one constant or one function).
- Run `npm run typecheck` and the tests before you report a phase as done.
- Use `npx expo install` for Expo/React Native packages. Don't upgrade the Expo SDK.
- Update `CLAUDE.md` and `README.md` at the end so they describe the new state.

Start with Phase 0 now (GitHub repo first, then your summary and questions).

---
