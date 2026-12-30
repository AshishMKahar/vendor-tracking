# Requirements – Vendor Tracking App

Status: 22 Dec 2026. Contains every decision made so far. Where something is still open, the
**assumption to implement** is given and marked with *(assumption)*.

## 1. Context

- COIL project (university project, students in Germany and India) for **Synthesis Winding Technologies**
  (manufacturer in India). Prototype phase, 9 weeks; final presentation in India.
- Problem: the company outsources manufacturing jobs (purchase orders, POs) to external **vendors**.
  Today the purchase team tracks progress in an Excel sheet and by phone. They lack visibility of
  where each job is and whether it will be dispatched on time.
- Goal: vendors report progress of their POs in a mobile app (stages, dates, photo/video proof);
  the purchase team sees all POs, delays and actions needed in a web portal.
- Main priority of the company: **visibility of outsourced jobs and expected completion / dispatch dates**.
- Prototype runs on its own database (Supabase) with demo data. Company servers come later (not in scope).

## 2. Users and platforms

| User | Platform | Purpose |
|---|---|---|
| Vendor (supplier company, shop-floor contact) | Android app (also runs on iPhone via Expo Go) | Accept jobs, start/complete stages with photo/video proof, add progress updates, ask for a new dispatch date, see alerts |
| Purchase team (company, "admin") | Web portal (laptop) | See all POs and sales orders, act on late / at-risk jobs, decide date requests, create POs, import/export Excel, see vendor performance |

Testing: the team only has their own phones (Android + one iPhone). No real vendors in the prototype.
Language: English. Region of a hosted database later: Mumbai.

## 3. Core concepts

### Sales order (SO) and purchase order (PO)
- Every **PO belongs to exactly one SO**. An SO can have **several POs**.
- **All POs of one SO go to the same vendor** (decided 22 Dec).
- SO number format e.g. `SO2526/01543`, PO number e.g. `PO2627/03437`.
- An SO has no dates or customer of its own *(assumption – open question)*.
- SO status = **worst status of its POs** (late > at risk > new > on track > done).

### The 13 stages (fixed)
Every PO goes through **all 13 stages, always in this order** (decided 14 Dec):

1. RM (raw material)
2. Pre Machining
3. Heat Treatment
4. Laser Cutting
5. Bending
6. Fitting
7. Milling/Boring
8. Turning
9. SG/CG
10. EDM Process
11. Surface Finish
12. Inspection
13. Dispatch

- **No planned start/end dates per stage** (each vendor plans differently). A stage only has
  **SOP** (start of production = start date) and **EOP** (end of production = end date).
- SOP is set when the vendor starts the stage (default: today). The vendor may pick an earlier date
  if they forgot to start it in the app; not in the future and not before the previous stage's EOP –
  for the first stage (RM) not before the day the job was accepted (decided 22 Dec)
  *(assumption – open question whether backdating is allowed)*.
- EOP is set automatically (today) when the vendor completes the stage. Once set, SOP/EOP are locked;
  corrections only by the purchase team (not designed yet).
- Stages run **strictly in order**: a stage can only be started when all earlier stages are completed
  and no other stage is running. Only the running stage can be completed.
- Every stage has the status `not_started`, `in_progress` or `completed` ("WIP/completed" from the Excel).
- The PO is **completed** when stage 13 (Dispatch) is completed. Its EOP is the actual dispatch date.

### Dispatch date
- Each PO has **one dispatch date**, set by the company (from the PO / Excel / New PO form).
- It is the only target date. There is no separate vendor "expected finish" date anymore
  *(assumption – open question whether a separate target completion date exists)*.
- The original dispatch date is kept for reporting; the current (approved) one drives all status logic.
- **Open:** the company's Excel has no own "dispatch date" column (Dispatch SOP/EOP are stage dates).
  The import maps a new column "Dispatch date"; the source still has to be clarified.

### Status of a PO (health)
Computed from today's date, the dispatch date and the stages (decided 14 Dec, refined 15 Dec):

| Health | Rule | Color |
|---|---|---|
| `new` | not accepted by the vendor yet | blue ("accept") |
| `late` | today is **after** the dispatch date and Dispatch is not completed | red |
| `at_risk` | today ≥ dispatch date − 5 days and **Surface Finish (stage 11) not reached yet** | amber |
| `on_track` | none of the above, not completed | grey |
| `done` | Dispatch completed | green |

- "Reached" Surface Finish = started or completed *(assumption – open question: started or completed?)*.
- Background: typically there are 5 days between Surface Finish and Dispatch.
- Order of checks: done → new → late → at risk → on track.
- **Needs attention (vendor app):** `late`, `at_risk`, `new`.
- **Needs your action (admin portal):** `late`, `at_risk`, and every PO with a **pending dispatch date request**.
- **Awaiting update:** no update for X days. X is not defined yet *(assumption: 3, one constant; shown as
  "No update for X days" filter in the portal; may be dropped)*.

### Reminders and notifications
- **Push notifications only** (no email, no WhatsApp).
- Reminders to the vendor **10 days and 5 days before the dispatch date** (decided 14 Dec).
  Only to the vendor *(assumption – open question: also to the purchase team?)*.
- Other vendor notifications: new job assigned, date request approved/rejected, job late, job at risk.
- In the prototype, notifications are shown in the app's **Alerts** tab (V12). Real push messages need a
  development build and a server job and are a **later/optional** phase (see plan.md).
- Escalation of late jobs to the Purchase/Materials Manager: the purchase team decides ("Escalate" button).
  Who that person is in the system and how they are notified is **open**; in the prototype the button only
  logs an activity entry.

### Proof (photo / video)
- Completing a stage requires **exactly one photo OR one video** (not both required). Video max 10 s.
- **Live camera only** – no picking from the gallery (decided 14 Dec).
- Date/time are stamped automatically; location is stamped if permission is given *(assumption)*.
- Progress updates during a stage also require one photo or video; comment optional *(assumption)*.

### Dispatch date requests (decided 14 Dec, refined 15 Dec)
- Vendors **cannot change dates**. They can only **ask for a new dispatch date** with a reason
  (required) and a comment (optional).
- The purchase team **approves or rejects** (reject with comment). Until then the current date stays valid.
- Approve → dispatch date changes; old date stays in the history; vendor is notified.
  Reject → date stays; vendor sees the comment.
- Only for **accepted** jobs: a job must be accepted before its dispatch date can be questioned (decided 22 Dec).
- **One open request per job** *(assumption)*. The vendor can **withdraw** a pending request *(assumption)*.
- Requested date must be today or later and differ from the current date.
- Reasons (list): Supplier / material delay, Machine breakdown, Capacity / workload, Customer / specification change, Other.

### Accepting a job
- A new PO appears for the vendor as "Accept today". Accepting needs **no date** (the dispatch date is
  given by the company). After accepting, the first stage (RM) can be started.

## 4. Vendor app – features

- Login (email + password in the prototype).
- **My jobs**: one view, **grouped by sales order**. POs that need attention are highlighted inside their SO
  (status strip / label LATE · n DAYS, AT RISK, ACCEPT TODAY, plus a one-line "what to do"). Other POs are
  normal white clickable rows. Completed POs of an SO are collapsed into one row ("2 completed POs").
  Filter at the top: **All | Needs attention** (with counts). Tabs Active / Completed.
- **Job screen**: SO + part, dispatch date as one compact row with "Change ›", stage overview (13 bars),
  current stage card (SOP, last update, add progress update, mark completed), "Up next". Variants: late job,
  request pending, just accepted.
- All 13 stages list; locked future stage; start stage; complete stage (camera); stage completed.
- Progress update (camera).
- Ask for a new dispatch date; request status ("waiting for decision", withdraw).
- Alerts tab grouped: Needs your action / Answers from the purchase team / Reminders. Red badge with count.
- Profile: company details (read-only, managed by the purchase team), login, language, push on/off, log out.
- **Optional** (only if time permits): Chat (V9), Calendar (V10).

## 5. Admin portal – features

- **Overview** (start page; replaces the old dashboard and alerts page):
  red **"Needs your action"** box (late, date request, at risk – with buttons) and the purchase order list
  with SO column, search (PO or SO), filter chips with counts, and a **List | Group by SO** switch.
- **PO detail**: decide a date request (banner), company fields (highlighted yellow; SO link, vendor contact,
  specifications), 13 stages with SOP/EOP/status/proof, proof gallery, date request details and history,
  reminders, other POs in this SO.
- **Sales order detail**: all POs of one SO (one vendor), which PO holds it up, open actions, recent activity.
- **Vendors & performance**: vendor list with contact, **login status**, active/completed jobs, on-time %, average
  delay, late now; vendor profile, login account and performance panel; **"+ Add vendor"**; a **vendor page** with the
  vendor's SOs and POs (29 Dec).
- **Vendor logins** (29 Dec): only the purchase team creates vendors ("+ Add vendor" or the Excel import) and their
  logins ("Create login": generated username + password, shown once). Vendors cannot register. One login per vendor
  for now. Forgotten password → "Set new password" (shown once).
- **Activity log**: history of reminders sent, uploads, stage changes, date requests and decisions; filters
  incl. SO. Open items point to the Overview.
- **New PO** (tab "Enter manually" of the Overview's "+ Add POs" dialog): pick an existing SO (vendor filled in and locked) or create a new SO (pick vendor);
  part, quantity, PO date, dispatch date, specifications (PDF upload / text). All 13 stages are created
  automatically; vendor is notified.
- **Excel import / export** (required): import POs from the company Excel (tab "Import from Excel" of "+ Add POs":
  column mapping, preview with a dispatch date per new PO, errors such as missing PO date or an SO with two different
  suppliers); export in exactly the company format ("Export Excel" dialog: which POs + optional extra columns).
  The format is `docs/company_excel_format.xlsx`.
  A supplier that is not a vendor yet is **created as a new vendor** by the import (contact person from
  "Supplier Contact"; decided 22 Dec).
- **Optional:** Sales order report (C9/C10) – for one SO, or one or more SOs of a vendor; delay rate,
  average/longest delay, open POs, tables per SO and per PO, average days per stage; export PDF/Excel.
- **Optional, outdated:** Calendar timeline (C3) – still based on planned dates; only rebuild if requested.
- Missing (not designed): Edit vendor form, full PO list page, Edit PO, portal login screen
  (use the shared login screen).

## 6. Vendor performance (definitions)
- **On-time delivery** = completed POs whose Dispatch EOP ≤ dispatch date ÷ completed POs.
- **Average delay** = average over completed POs of max(0, Dispatch EOP − dispatch date) in days.
- Compared against the **approved (current)** dispatch date *(assumption – open: or the original date?)*.
- Period: last 3 months *(assumption – open)*.

## 7. Colors (meaning – use consistently)
- Green: done (stage completed, uploads, success)
- Blue: current stage, primary buttons, links, new job to accept
- Grey: not started / locked, on track, reminders, information
- Amber: at risk
- Red: late, and the "Needs your action" box
- Purple: dispatch date requests (pending, approved, rejected)

## 8. Decision log (chronological)

- **Requirements meeting (early Dec):** vendor app + admin portal; stages from the company Excel; photo or
  10-s video as proof; Excel import and export both needed; push notifications only; prototype on own DB.
- **Architecture (Dec):** Expo (React Native + web), Expo Router, TanStack Query, data interface with mock and
  Supabase implementations, local Supabase in Docker for development, hosted Supabase (Mumbai) later.
- **10 Dec:** starter code delivered (now partly outdated – see changes-since-starter.md).
- **14 Dec meeting:** every job goes through all 13 stages; no planned stage dates (only SOP/EOP);
  reminders 10 and 5 days before dispatch; 5-day Surface Finish rule; vendors only *request* a new dispatch
  date; photo or video, live camera only; chat and calendar optional; vendor profile + performance;
  specifications on the PO.
- **14/15 Dec design feedback:** clear "needs your action" in the admin portal; new color system
  (amber instead of dark orange, purple for date requests); fused Overview instead of dashboard + alerts;
  all portal screens same size; categorized vendor alerts; clear date request flow with status screen.
- **22 Dec sync:** sales orders (PO belongs to one SO; SO has several POs, same vendor); SO shown in the app
  and portal; optional sales order report.
- **22 Dec design feedback:** My jobs always grouped by SO with filter All | Needs attention (no urgency/SO
  tabs); attention POs clearly highlighted, other POs clearly clickable; job screen simplified (dispatch date
  as one row with "Change"); screen after accepting a job; full consistency of data and links.
- **22 Dec implementation kick-off (Phase 0):**
  - V3f "Start RM now" **opens V7** (start stage screen) instead of starting directly, so the vendor can set an
    earlier SOP (e.g. yesterday) if they forgot to start the stage in the app.
  - Font: **Inter** is bundled with the app.
  - Company Excel sample: `docs/tracking_doc.xlsx` was the reference layout (replaced 23 Dec by
    `docs/company_excel_format.xlsx`, see below).
  - "Today" in the database uses **India time (Asia/Kolkata)**.
  - Git: private GitHub repo, one branch per phase, merged into `main` after approval.
- **22 Dec Phase 1 review:**
  - Excel import: an unknown supplier is **created as a new vendor** (not skipped).
  - A vendor can only ask for a new dispatch date **after accepting** the job.
  - The SOP of the first stage (RM) cannot be earlier than the day the job was accepted.
- **22 Dec Phase 4 review:**
  - Back from a job screen goes straight to the job list, not through every stage screen visited (design.md §4).
  - The job screen of a late or at-risk PO shows the same LATE / AT RISK warning as the job list, as a box at the
    top; the dispatch row of a late job is no longer red (design.md §2 V3).
- **22 Dec Phase 6 review:**
  - C1 list: POs that are in "Needs your action" are marked (red line on the left, light red row) and listed first,
    in the order of the box (design.md §3 C1). Same marker on the PO rows of an opened SO in C1b.
  - C1b: the PO rows of an opened SO show the mini stage bars like the list, not only text.
  - Demo data: an open sample date request on PO 03401 (Precision Tools), so the portal shows one right after login.
    PO 03437 stays without a request – the vendor creates it live in the demo (design.md §5).
- **23 Dec Phase 7 review:**
  - C7: a missing required field is named in the error and marked red in the form.
  - C2: photos/videos are shown as thumbnails in the row of their stage; click opens a large preview.
  - C1: new column "Last update" (when + what the vendor last did) and a filter chip "Not reviewed".
    A PO counts as **reviewed when someone of the purchase team opens it** (C2); this is **shared by the whole team**,
    not per person. Vendors don't see it. Demo data: all POs reviewed D−1 12:00, so 03437 (photo D−1 16:10) and
    03401 (request D 07:55) start as "Not reviewed".
- **23 Dec Phase 7b:**
  - C2: what the vendor changed since the last review is marked NEW **in place** (stage row, photo, date request card,
    history entry); the marks stay **while the admin is on the page** and are gone on the next visit.
  - C2: a **History** tab next to the stage table (Stages | History): timeline of everything on the PO – vendor updates
    and photos, stage starts/completions, date requests and decisions, dispatch date changes, reminders, late / at risk,
    escalations – with filter chips All · Vendor · Dates · Team & system.
  - Activity events carry the stage name (data-interface.md §1).
  - C2 layout simplified (design.md §3 C2): the "Needs your action" panel is the only place for a date request
    (all details + Approve / Reject); compact company strip incl. the other POs of the SO; stages table; one
    **Timeline** side panel = Upcoming (dispatch date, 5-day rule, planned reminders) · Now · latest 8 history entries,
    "Show all" with filters. The Proof gallery, date request card, reminders card and "Other POs" card are removed
    (proof is in the stage rows and the timeline). The Stages | History tab is gone.
  - C1: vendor filter as a dropdown chip directly on the overview (not only via C5 "Orders →").
  - Admin portal: the status of a PO the vendor hasn't accepted yet is called **"Not accepted"** (badge + filter chip),
    not "New" – "NEW" is only the pill for unreviewed vendor updates. The vendor app keeps "NEW JOB" / "ACCEPT TODAY".
- **23 Dec Phase 8:**
  - C4 "Recent imports" are stored in the data layer, shared by the whole purchase team (file name, time, user,
    counts) – data-interface.md `ImportRecord`.
  - SheetJS 0.20.3 is installed from cdn.sheetjs.com and used only in the web-only file `src/platform/excel.web.ts`
    (the phone bundle doesn't contain it).
  - **New source of truth for the Excel: `docs/company_excel_format.xlsx`** (`tracking_doc.xlsx` deleted). Export and
    import use exactly this format: SL No, SO, Supplier, Supplier Contact, PO No, PO Date, Part ID, Qty + SOP / EOP of
    the 13 stages. No dispatch date column, no wip/completed or photo columns.
  - The export is configurable: the company format is always included; optional extra columns at the end are the
    planned (original) + current dispatch date and the dispatch date change history. The import recognizes the optional
    dispatch date columns (an earlier export) but doesn't need them.
  - **New POs get their dispatch date in the import preview** (per row or "Set for all new POs"). **An import never
    changes the dispatch date of an existing PO** – date changes go through date requests (Q11, Q27).
  - One way in for everything: Overview buttons **"+ Add POs"** (dialog: Enter manually | Import from Excel) and
    **"Export Excel"** (dialog: status, vendor, sales order, dispatch date range). The Excel page, its sidebar entry,
    the New PO page and the other "Export Excel" buttons (C2, C5, C6, C8) are removed. "Links to photos" is dropped.
  - Every PO goes through all 13 stages in order – no skipping for now (may change later, Q16).

- **29 Dec (colleagues' feedback):**
  - Bug fixes from the colleague's test report (24 Dec): nested "Accept job" button, quantities with thousands
    separators (`1,000`, Indian `1,00,000`; ambiguous values are errors), huge numbers in date cells, contrast,
    accessibility roles, web dialogs without fade. **Escalate twice within 3 s = one escalation** (no error;
    "2–4 s is fine" – 3 s chosen).
  - **Only the purchase team creates vendors** – "+ Add vendor" (C5) or the Excel import (unknown supplier name, case
    and spaces ignored). Vendors don't register themselves (agreed in the group). A new vendor has no login.
  - **Logins**: the admin creates one per vendor ("Create login"): username generated from the vendor name, password
    generated, shown once. Forgotten password → admin "Set new password" (shown once). More logins per vendor: later.
  - C5 shows which vendors have a login (badges, "n without login" filter); new **vendor page** with SOs and POs.
  - C4 import redesigned: one review page (ready / skipped / new vendors) instead of 3 steps; the result names the
    created vendors with "no login yet" and "Go to vendor →".
  - Overview: vendor names link to the vendor page; SO / vendor / specification links look like secondary links
    (underlined, "↗"), the PO number stays the main (bold) link. "Yellow in Excel" texts removed (yellow = highlight).
  - "Needs your action": hide an item for 1 hour or until tomorrow – **only for me** (this browser, no database);
    it comes back earlier when it gets worse or the vendor does something. With the mock data (fresh on every reload)
    hiding is kept in memory only, so a reload also shows everything again.
  - Excel file chooser: no file type filter anymore (macOS greyed out real .xlsx files); the app checks the ending.
  - Overview: **"New from vendors"** – unreviewed vendor updates as a second part of the "Needs your action" card (one
    card, not two boxes; newest first, max 5 + "n more", "Mark all as seen" = the same as opening each PO). The PO list puts POs with unreviewed
    updates right after the "Needs your action" POs.
  - Vendor names link to the vendor page also on the PO page (header + "Supplier") and the SO page header.
  - **Escalate** (best for the demo): the app has no manager account, so it does not notify anyone. The dialog says so
    ("inform the Purchase/Materials Manager yourself"), the button is "Record escalation"; afterwards the PO shows
    "↑ Escalated today 10:12" and "Escalate again" (from the activity log, `lastEscalationAt` – no database change).
  - **Dispatch date plausibility**: a dispatch date more than **2 years** away is rejected as a typo (New PO form
    and Excel import – the row is skipped). The date pickers stop at that day.
  - PO page company fields: "editing a PO is not supported yet" (no edit function in the prototype).
  - Import: an existing PO listed under **another SO** is skipped ("a PO cannot move to another sales order") – before,
    the file's SO was silently ignored. Stage dates in the file are still not imported; the review page says so.
  - Vendor app: no "you get a push" texts any more – the answer to a date request shows in Alerts and on the job.
  - Phase 9 (sales order report) dropped for the prototype – the Excel export covers it.
- **30 Dec – demo spike** (details and all decisions: `docs/spike-plan.md`): demo mode with five scenarios
  (`EXPO_PUBLIC_DEMO_MODE`, always off with Supabase), calendars, insights page, forecast of the dispatch date (an estimate,
  it does not change the status rules), decision help, quick search, live messages. No change of the data interface.

## 9. Open questions (implement the assumption, keep it easy to change)

1. SOP: automatic on "Start stage" or may the vendor backdate? Can SOP/EOP be corrected? *(assume backdating allowed, no corrections)*
2. 5-day rule: Surface Finish started or completed by dispatch − 5? *(assume started)*
3. Reminders also to the purchase team? *(assume vendor only)*
4. Photo/video also required for progress updates? *(assume yes)*
5. One open date request per job? Withdraw allowed? *(assume yes, yes)*
6. Vendor performance against original or approved dispatch date? Period? *(assume approved, 3 months)*
7. "Awaiting vendor update" after how many days – or drop it? *(assume 3)*
8. Escalation: who, when, how? *(assume button logs activity only – 29 Dec: the dialog says the admin informs the manager)*
9. What are "specifications": PDF, text, both? *(assume PDF upload + optional text)*
10. Any target completion date besides the dispatch date? *(assume no)*
11. Where does the dispatch date come from in the company Excel? *(decided 23 Dec: the company format has none – new
    POs get it in the import preview; an app export can add "Planned / Current dispatch date" as optional columns)*
12. Should vendors see SO numbers? *(assume yes)*
13. Does an SO have own dates or a customer? *(assume no)*
14. Report: recipients, format, period? *(assume purchase team only, PDF + Excel, chosen period)*
15. Company side also as Android app? *(assume no – web portal)*
16. Can real jobs skip stages? The row in `docs/company_excel_format.xlsx` has dates only for some stages.
    *(decided 23 Dec: no – every PO goes through all 13 stages in order for now; may change later)*
17. When is the Surface Finish deadline "near" for the amber hint on V7? *(assume ≤ 7 days before it –
    `SURFACE_FINISH_HINT_DAYS` in rules.ts)*
18. Login with phone number (V1 says "Phone number or email")? *(assume email only in the prototype)*
19. Should vendors see a history of their uploaded photos/videos? Today the app shows only the latest update of the
    running stage (V3) and proof counts per stage (V3c). *(decided 22 Dec: not in the prototype for now; options: one
    "Updates" list per job on V3, and/or per stage from V3c)*
20. C2 "Reminders (push to vendor)": when is a reminder "sent"? *(assume: a `reminder_sent` activity for the PO exists
    on that day; date still ahead → "planned"; date passed without one → "not sent" – `reminderSchedule` in rules.ts)*
21. Which buttons does an AT RISK PO get? C1 shows only "Call vendor"; the C2 text says "Call vendor / Escalate".
    *(assume like C1 everywhere: late → Call vendor + Escalate, at risk → Call vendor – `AdminActionButtons`)*
22. "Escalate": does it need a note? *(assume a dialog with an optional note; it is logged in the activity log – Q8)*
23. When is vendor performance "bad" (amber / red in C5)? *(assume on-time below 80% amber, below 60% red; average delay
    above 1 day amber, above 2 days red – `ON_TIME_*` / `AVG_DELAY_*` in rules.ts)*
24. C6 "State": when is an activity still "open"? *(assume only the newest Late / At risk / Date request event of a PO,
    and only while the PO is still late / at risk / has a pending request – `openActivityIds` in rules.ts)*
25. C4 export "Date range": which date? *(assume the dispatch date – `inDispatchRange` in excel.ts)*
26. ~~C4 export "Links to photos / videos"~~ *(dropped 23 Dec – not part of the company format)*
27. Does a C4 import of an existing PO change its dispatch date? *(decided 23 Dec: no – it keeps its dispatch date;
    changes only through date requests)*
