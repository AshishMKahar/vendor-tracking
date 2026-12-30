# Demo spike – plan and progress

Started 29 Dec 2026. Goal: an impressive demo of the app for Synthesis Winding, on the existing architecture.
**This file is the hand-over:** a new session reads it, takes the first open checkbox and continues.

Check after every chunk: `./scripts/check.sh` (type check and both test groups at the same time).
Rules for this spike: no questions to the user, decisions are noted below · architecture rules of `CLAUDE.md` stay ·
`npm run typecheck` and `npm test` green after every chunk · **the user runs all git commands** ·
the app is not started by Claude (user's wish), so everything visual is listed under "Not checked in a running app".

---

## 1. Demo concept

**Message:** "You see every outsourced job, know today what will be late, and decide in one click."

The company's main priority is *visibility of outsourced jobs and expected dispatch dates*. The demo shows this in
three steps:

1. **See** – portal overview: what needs action now, what is new from the vendors.
2. **Act** – the vendor asks for a new date on the phone, the portal shows it live, the purchase team decides.
3. **Look ahead** – forecast of the real dispatch date, calendar, bottleneck stages; "next day" shows how statuses change.

**One laptop is enough.** The mock data lives in one browser tab, so until now the two sides could not be shown
together. In demo mode the tabs of one browser share the data. The page `/demo` shows portal and phone side by side.

## 2. Scenarios (login page, one click)

| Scenario | Story | Good for |
|---|---|---|
| **Normal day** | the known demo story (design.md §5): 1 late, 1 at risk, 1 date request, 1 new job | the standard demo, test plans |
| **Monday crisis** | many late jobs, three open date requests, several vendors | "Needs your action", decisions, escalation |
| **Full company** | 8 vendors, about 60 POs, 3 months of history | calendar, insights, search, vendor comparison |
| **Import day** | vendors exist, no open POs | Excel import → accept → first stage, from zero |
| **All on track** | nothing to do | calm state; with "Next day" problems appear |

Excel files that fit to the scenarios: built in the app with fresh dates (download or load directly in the import
dialog), and written to `docs/samples/demo/`.

## 3. Feature list (priority order)

### Chunk 1 – Plan
- [x] this file

### Chunk 2 – Demo mode
- [x] switch `EXPO_PUBLIC_DEMO_MODE` (off = nothing of the demo is visible; never on with a real database)
- [x] five scenarios, one click on the login page → portal or vendor app
- [x] demo Excel files: download on the login page, "use demo file" in the import dialog
- [x] tabs of one browser share the demo data; page `/demo` = portal and phone side by side
- [x] demo bar: switch role, next day, simulate a vendor step, live mode, restart
- [x] demo photos instead of grey boxes

### Chunk 3 – Usability
- [x] check of all screens, findings and fixes listed in section 5

### Chunk 4 – Calendar (optional feature V10 / C3)
- [x] vendor calendar (month + list of the day)
- [x] admin calendar (month, vendor filter, workload per week)

### Chunk 5 – Own ideas
- [x] dispatch forecast per PO from the real stage durations
- [x] decision help for a date request (forecast, effect on the sales order, vendor history)
- [x] insights page: on-time trend, bottleneck stages, vendor comparison
- [x] quick search (Cmd/Ctrl + K)
- [x] live messages in the portal when a vendor does something

### Later / not started
- [ ] chat (V9) – needs new tables and interface methods, so it should be agreed with the database colleague first

## 4. Decisions

Demo mode (chunk 2)
- **Switch:** `EXPO_PUBLIC_DEMO_MODE=true|false`. Not set = on while developing, off in a production build. With
  `EXPO_PUBLIC_DATA_SOURCE=supabase` it is always off, so demo buttons can never change real data. Calendar and insights
  follow the demo mode unless their own flag is set.
- **Not part of the data interface:** scenarios, "next day" and simulated vendors live in `src/data/mock/` and are reached
  through `demo` in `src/data/index.ts` (null without the mock). Supabase never needs them.
- **"Normal day" is exactly the old demo data**, so the test plan stays valid.
- **Simulated vendors use a normal vendor session**, so every rule applies. "Next day" writes the same events as the
  planned morning job of the database (`src/data/mock/dailyJob.ts`).
- **Tabs:** every change is sent to the other tabs of the same browser (BroadcastChannel). Each tab has its own login.
  A reload of the only open tab starts again with "Normal day".
- **Demo bar only on the web.** On a real phone the scenarios on the login page work, but the phone has its own data.
- The login form is **empty** now (before: prefilled demo vendor). The one-click start replaces it.
- All vendors are invented ("Demo Heat Treat" …), so no real company looks late. Demo pictures are drawings with a
  "Demo picture" label in the large view.
- The "LOGO" box is now a simple app mark (wound coil) until the company sends its logo (`src/ui/BrandMark.tsx`).

Calendar (chunk 4)
- Built only from data the app already has (`src/data/interface/calendar.ts`). Vendor: dots follow the V10 design; the
  5-day reminder is written as "Reach Surface Finish", because that is what the vendor has to do.
- Portal: one entry per PO on its dispatch date, in the colour of its status; the date a vendor asks for is a dashed purple
  entry, so a decision shows its place in the month. "Dispatches per week" counts late POs in the current week.

Own ideas (chunk 5)
- **Forecast = estimate, never a status.** Usual days per stage from finished stages: the vendor's own pace if it has at least
  3 finished POs for every stage, else the pace of all vendors, else no forecast. Late / at risk stay the agreed rules.
  Only the purchase team sees it. Shown as a warning from 2 days after the dispatch date (`FORECAST_WARN_DAYS`).
- On the demo data the forecast looks good because the data is generated. **How good it is on real orders is unknown** –
  say this to the customer; it can be measured once real POs are finished.
- **Decision help gives facts, no recommendation.** With fewer than 3 finished POs the vendor history stays grey.
- Forecast, decision help, quick search and live messages are always on (they only read loaded data); insights and
  calendar have flags.
- **Insights** replace the planned report pages C9 / C10 in the menu; the Excel export covers the report itself.
- Charts are drawn with views (no new package). "On time" is grey, "late" is red: green next to red failed the check for
  colour-blind people. The weekly chart can be switched to a table.
- **Live messages** come from the activity log, vendor events only, at most three, 8 seconds.

Tests
- `testPlanFiles.test.ts` failed from the day after the files were written (old problem, found at midnight). It uses the
  day of the files as "today" now.

## 5. Usability check

Done by reading every screen (not by watching users). Fixed:

| Where | Finding | Fix |
|---|---|---|
| Login → page | the page could load forever when login and page appear at the same moment (cache was cleared too late) | the cache is cleared before the new user is set (`SessionProvider`) |
| Portal, all lists | a PO opened from far down the list also started far down | a new page starts at the top, back returns to the old place |
| Overview | filter, search, open sales orders and vendor filter were lost after opening a PO | kept until log out / reload |
| Overview | search found only PO and SO numbers | also part and vendor, several words possible |
| Overview | completed POs could not be filtered | new chip "Completed" |
| Overview | empty order book said "try another filter" | says "No open purchase orders" with "Import from Excel" |
| Tables | only the small PO link was clickable | the whole row is clickable (link stays for the keyboard) |
| Sales order page | an escalation was not shown there, late rows were not marked, no way to call the vendor | all three added |
| PO page | grey "Edit PO" button that never works | removed (the company strip still says that editing is not supported) |
| Activity log | "open → Overview" lost the PO | opens the PO |
| Sidebar | no icons, "(optional)" in the names | icons, "Insights", "Calendar" |
| Login | "LOGO" box, password could not be checked, empty form gave a wrong-password message | app mark, "Show password", clear message |
| Vendor app | "Contact the purchase team" in five places, but no phone number anywhere | number + call button in Profile (`EXPO_PUBLIC_PURCHASE_PHONE`) |
| Vendor app, demo | a proof needs a camera, a laptop often has none | "No camera? Use a demo photo" (demo mode only) |

Seen, not changed:
- Editing a PO is still not possible (needs an interface method, see section 6).
- The vendor app is English only. Hindi / Kannada would help on the shop floor – ask the customer.

## 6. Data interface changes – for the database colleague

- Chunk 2: **none.**
- Chunk 4: **none.**
- Chunk 5: **none.** Forecast, insights and search use `listAllJobs`, live messages use `listActivity`. With many finished
  POs a query with averages per stage would be faster later (optional).
- Chunk 3: **none.** Two wishes for later, nothing to do now: a method to edit a PO, and the phone number of the purchase
  team from the database instead of `.env`.

## 7. Not checked in a running app

Screens are rendered in tests (`src/screens/__tests__`), but nobody has looked at them yet. Please look at:
- **Login:** two columns from 1000 px, one column on the phone; each scenario opens portal and vendor app
- **Demo bar:** does it fit in one line, do the messages show; vendor app in the phone outline on a wide window
- **`/demo`:** two iframes with automatic login; a change on one side appears on the other (BroadcastChannel cannot be
  tested in Jest, only the logic behind it)
- **Two normal tabs** next to each other: same effect
- **Demo pictures:** small in tables, large in the preview
- **Portal:** row colour under the mouse, click on a row, click on a link inside a row (must open only the link),
  scroll position when opening a PO and going back
- **Calendars:** height of the month grid in the portal (six-week months), readable entries at 1280 px, dots on the phone
- **Demo files:** "Download" on the login page, "Use this file" in the import dialog
- **Insights:** chart (columns, week labels, hover text), bars per stage, layout below 1200 px
- **PO page:** forecast line, decision help next to Approve / Reject; **Overview:** third line "forecast …" in the dispatch cell
- **Quick search:** Cmd/Ctrl + K in Chrome and Safari (the browser may use the keys itself), cursor in the field, arrow keys
- **Live messages:** place bottom right, do not cover buttons; try "Vendor step" in the demo bar while the portal is open

The PDF test plans were written before this spike: the login form is empty now, the "Edit PO" button is gone, and
"Insights" / "Calendar" are real pages. The data of "Normal day" is unchanged.
