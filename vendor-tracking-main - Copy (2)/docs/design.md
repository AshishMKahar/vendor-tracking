# Design – screens, states, navigation, demo data

Visual reference: `docs/screens/*.png` (Figma export, 22 Dec 2026). This file explains the logic behind each
screen. Build the screens so that their content comes **from data + rules**, not from hard-coded text: the PNGs
show one demo state; other data must render correctly too (other stage, other dates, other counts).

## 1. Design system

**Font:** Inter (fall back to system font if not loaded). Sizes used: 26 bold (portal page title), 22 bold
(screen title on phone), 15–16 semibold (card titles, PO numbers), 13–14 regular (body), 11–12 (meta, labels),
10–11 bold uppercase (tags).

**Sizes:** phone frames 390 × 844 (Android). Portal frames 1440 × 1200, sidebar 240 px, content padding 32 px.

**Colors (tones) – meaning must stay consistent:**

| Tone | Text / strong | Background | Used for |
|---|---|---|---|
| green | `#15803d` | `#dcfce7` / `#f0fdf4` | completed stages, uploads, success, "completed POs" |
| blue | `#2563eb` (strong), `#1d4ed8` (text on light) | `#dbeafe` / `#eff6ff` | current stage, primary buttons, links, new job to accept |
| grey | `#6b7280` / `#4b5563`, lines `#d1d5db` / `#e5e7eb` | `#f3f4f6` / `#f9fafb` | not started/locked, on track, reminders, info |
| amber | `#b45309` (text), `#d97706` (strong) | `#fef3c7` / `#fffbeb` | at risk |
| red | `#b91c1c` | `#fee2e2` / `#fef2f2` | late, "Needs your action" box, alert badges |
| purple | `#6d28d9` (text), `#7c3aed` (strong) | `#ede9fe` / `#f5f3ff` | dispatch date requests (pending/approved/rejected) |

Ink `#111827`, page background `#f3f4f6`, cards white with 1 px `#d1d5db` border, radius 12 (cards), 8–10 (buttons,
inputs), 6 (tags). The old dark orange `#c2410c` must not be used anymore.

**Components (`src/ui`)** – build once, reuse:
- `Button` (primary blue / secondary white / success green / disabled grey), `TextField`, `DateField`
  (native picker on phone, `input type=date` on web – already exists), `Select`.
- `Tag` – small uppercase pill with a tone (e.g. LATE · 1 DAY, AT RISK, DATE REQUEST, NOT STARTED).
- `Badge` – status pill in tables (On track, Late, At risk, New, Completed, Date request).
- `CountBadge` – red circle with number (sidebar "Overview 3", bottom tab "Alerts 3", filter counts).
- `StageStepper` – 13 equal bars (green completed, blue running, grey not started); caption below
  ("Stage 5 of 13 · Bending") and "All 13 stages ›" link; optional **viewing outline** (dark 2 px outline on the
  bar of the stage the screen is about, caption "Viewing Fitting (6) · current stage: Bending (5)").
- `MiniStages` – thin 13-bar progress used in lists.
- `DispatchRow` – compact one-line row "Dispatch 18 Dec 2026 · in 10 days · Change ›" with variants:
  normal (white), **request pending** (purple bg, tag "21 DEC REQUESTED", action "View ›"), **late**
  (white, red date, red "1 day late", action "Change ›" – changed 22 Dec; the warning itself is a box on V3).
- `SalesOrderGroup` + `PoRow` (vendor My jobs): see V2.
- `AttentionRow` / `ActionList` (portal "Needs your action"): see C1.
- `FilterChips`, `SegmentedSwitch` (All | Needs attention; List | Group by SO).
- `Sidebar` (portal), `BottomTabs` (app: Jobs, Alerts, Profile; Calendar/Chat only with feature flag).
- `EmptyState`, `Loading`, `ErrorText` (uses `messageFor(error)`).

## 2. Vendor app screens

Bottom tabs: **Jobs**, **Alerts** (red count badge = number of alerts that need action), **Profile**.
Calendar and Chat tabs exist in the design but are **optional** → only shown when the feature flag is on.

### V1 Login – `V1_login.png`
Title "Vendor Portal", subtitle company, fields ("Username or email": vendors log in with the username the purchase
team created in C5, the team and the demo vendors with their email – 29 Dec; design says "Phone number or email"),
password, "Log in", "Forgot password? Contact the purchase team." (text only), language (English only).
Shared login for both roles: vendor → V2, admin → C1 (on web). Show demo logins in dev builds.

### V2 My jobs – all – `V2_my-jobs_all.png`
- Header "My jobs", tabs **Active (n)** / **Completed (n)**.
- Segmented filter **All (n) | Needs attention (n)** (red count). Default: All.
- List of **sales order groups** (`groupBySalesOrder`), SOs with attention first:
  - SO header (light grey): SO number; right side red pill "**n needs attention**" (only if > 0) and "3 POs · 2 done" / "1 PO · new".
  - **Attention PO rows** (`needsVendorAttention`): tinted background in the tone, 5 px colored stripe left,
    solid tag (LATE · n DAY(S) red / AT RISK amber / ACCEPT TODAY blue), PO number bold, "part · current stage (n/13)",
    mini stages, one-line **what to do** in the tone color (`attentionLabel().todo`), chevron ›.
    New job: "part · Qty · dispatch date" and a full-width **Accept job** button (accepts directly, then opens V3f).
  - **Normal PO rows**: white, dark text (not grey!), PO number + "Dispatch 18 Dec" right, "part · stage (n/13) · on track",
    mini stages, chevron › – clearly clickable.
  - Completed POs of the SO collapsed into one green row "2 completed POs ›" (opens the Completed tab filtered by SO).
- Red count badge on the Alerts tab.
- Tap a PO → its job screen (V3 family; which variant depends on data).

### V2b My jobs – needs attention – `V2b_my-jobs_needs-attention.png`
Same screen, filter "Needs attention" selected: only attention POs, still inside their SO;
footer row per SO "2 more POs without action are hidden".

### V3 Job screen – `V3_job_current-stage.png` (and variants V3b, V3d, V3e, V3f)
One screen (`/job/[id]`) whose content depends on the job state:
- App bar: back, PO number. Line: "SO2526/01543 · GUARD;SOCKET · Qty 2".
- **DispatchRow**: normal / pending request (V3b, V3e) / late (V3d). Tap: normal/late → V8 (ask for new date);
  pending → V8b (request status).
- **StageStepper** with caption; tap → V3c.
- **Current stage card** (blue border): "CURRENT STAGE · 5 OF 13", status badge "In progress", stage name,
  "Started (SOP)" with lock icon + date, last update (thumbnail, time, comment) or "No progress updates yet –
  Take a photo or video while you work.", button "+ Add progress update (camera)" → V11, green button
  "Mark <stage> as completed" → V5.
- **Up next** card (lock icon): "Up next: Fitting (6 of 13) – Can be started once Bending is completed." → V4.
- No EOP placeholder row, no chat link (chat optional), no reminder banner (reminders are in Alerts).
- **V3b** `V3b_job_fitting_request-pending.png`: after starting Fitting; DispatchRow pending (purple).
- **V3d** `V3d_job_late.png`: late job PO 03498 (Turning 8/13); DispatchRow late → V8 for this PO.
  Since 22 Dec: red warning box on top instead of the red DispatchRow (see "Late / at risk warning box" below).
- **V3e** `V3e_job_bending_request-pending.png`: Bending with a pending request (where V8b "Back to job" leads).
- **V3f** `V3f_job_just-accepted.png`: right after accepting (PO 03530): green note "Job accepted on 08 Dec.
  The purchase team has been notified.", DispatchRow, stepper all grey with RM outlined ("Not started · first
  stage: RM (1 of 13)"), card "FIRST STAGE · 1 OF 13 · RM (raw material) · NOT STARTED" with explanation and
  primary button **Start RM now** (opens V7 for stage 1, so an earlier SOP can be picked – decided 22 Dec), then
  "Then: Pre Machining (2 of 13)".
- Job completed (no design): show all stages green, "Dispatched <date>", no actions.
- **Late / at risk warning box** (decided 22 Dec Phase 4 review – replaces the red DispatchRow of V3d): a tinted box at
  the top with colored stripe, the same tag and text as the V2 row, and one explanation line:
  - late (red): "LATE · 1 DAY" · "Dispatch was 07 Dec – update or change date" · "The dispatch date has passed and the
    job is not dispatched yet. Finish the remaining stages, or ask for a new dispatch date."
  - at risk (amber): "AT RISK" · "Dispatch 11 Dec – Surface Finish is overdue" · "Surface Finish (stage 11) should
    have been reached by <dispatch − 5>, 5 days before dispatch. Speed up, or ask for a new dispatch date."
  - with a pending request the last sentence becomes "Your request for a new dispatch date is waiting for the purchase team."
  The DispatchRow of a late job stays white: red date, red "1 day late", "Change ›".
- **Answer to the date request** (29 Dec, test feedback: a rejection was only visible in Alerts; first version was a
  box on V3, moved after feedback): for 7 days after the decision (`DATE_ANSWER_SHOWN_DAYS`, `recentDateRequestAnswer`)
  - **V2 My jobs row**: a tinted line "✕ Date request for 01 Jan rejected – 28 Dec stays" + "Purchase team: “Please
    call us”" (green "✓ Date request approved – new dispatch date 01 Jan"),
  - **V3 DispatchRow**: tag "Request rejected" / "Request approved"; "Change ›" opens V8,
  - **V8** (and V8b below the current request): card **YOUR EARLIER REQUESTS** – per request a tag REJECTED / APPROVED /
    WITHDRAWN, "Answered 26 Dec, 14:30", "Asked for 01 Jan on 26 Dec · Machine breakdown", the vendor's comment and
    "Purchase team: “…”" (replaces the one line "Earlier request: …").
  Not shown while a newer request is pending or after it was withdrawn. Demo: 03498 (rejected 2 days ago).
  Data: new `Job.latestDateRequest` (newest request, any status) + `JobDetail.dateRequests`.

### V3c All 13 stages – `V3c_all-13-stages.png`
Header line SO · PO · part · Qty · Dispatch. List of 13 rows: number, status dot, stage name,
sub-line (completed: "28 Nov – 29 Nov · 1 photo", running: "started 07 Dec · in progress" in blue,
next: "next – can start after Bending", others: "locked"; Surface Finish adds "reach by <dispatch − 5>",
Dispatch adds "dispatch date <date>"), right icon ✓ / › / lock. Footer explanation.
Tap a not-started stage → V4/V7; running → back to V3.

### V4 Next stage (locked) – `V4_next-stage-locked.png`
App bar stage name; line SO · PO · part. StageStepper with **viewing outline** on the selected stage, caption
"Viewing Fitting (6) · current stage: Bending (5)". Card: name, "Not started", Position "Stage 6 of 13",
Started (SOP) "— not started". Blue info: "Stages are done in order. Fitting can be started once the current stage,
Bending (5 of 13), is completed." Disabled "Start stage (locked)", secondary "Go to current stage: Bending".

### V7 Start stage – `V7_start-stage.png`
Shown when the selected stage **can** start (`canStart`). Stepper with viewing outline (bar grey – not started yet),
green note "Previous stage Bending completed 08 Dec – Fitting can now be started.", card (Status Not started,
Position, Finished (EOP) "set when completed"), amber hint only if the job is at risk or Surface Finish deadline is near
(e.g. "Dispatch 18 Dec · Surface Finish should be reached by 13 Dec"), **Start date (SOP)** field default today
(earlier date allowed, see rules), helper text, primary **Start stage** → back to V3 (now V3b state).

### V5 Complete stage (bottom sheet) – `V5_complete-stage.png`
"Complete “Bending”", Started (SOP) locked, Finished (EOP) "Today, 08 Dec 2026 (set automatically)",
**Proof – photo or video required**: thumbnail + "Take photo" / "Record video" (camera only, max 10 s video),
green confirmation "1 photo taken with the camera … Choosing from the gallery is not possible.",
Comment (optional), amber note "After confirming, the stage is locked. Corrections only via the purchase team.",
green **Confirm completion** (disabled until a proof exists), Cancel. → V6.

### V6 Stage completed – `V6_stage-completed.png`
Check icon, "Bending completed", "The purchase team has been notified.", card SOP/EOP (locked) + proof count,
grey note about corrections, "Next stage" card ("Fitting · Stage 6 of 13 · ready to start"), primary
**Start Fitting now** → V7, secondary "Back to my jobs" → V2. After Dispatch (13): "Job completed", no next stage.

### V11 Progress update – `V11_progress-update.png`
App bar "Progress update · <stage>", card current stage + PO + SO, camera preview area ("Camera – live capture only"),
"Take photo" / "Record video", captured confirmation (thumbnail, time, "location stamped"), field "What was done? (optional)",
note "One photo or one video (max 10 s) is required – not both.", **Send update** → back to V3.
**Changed 22 Dec (Phase 5 review):** the big dark camera area is dropped (too big, unclear). V11 uses the same proof block
as V5: thumbnail + dashed "Take photo" / "Record video" tiles + one line ("… with the camera. Choosing from the gallery
is not possible." / after capture: "1 photo taken · 08 Dec, 11:42 · location stamped. Taking a new one replaces it.").

### V8 Ask for a new dispatch date – `V8_ask-new-dispatch-date.png`, late variant `V8c_ask-new-date_late-job.png`
Top card: "PO… · SO… · current dispatch date", date (red + "· n day(s) late" when late), helper text.
Fields: Requested dispatch date (date picker), Reason (select, list in requirements), Comment (optional).
Purple info: "This does not change the date yet. The purchase team approves or rejects your request – you see the
answer in Alerts and on the job (29 Dec: no push in the prototype). Until then, <date> stays valid." Line "Earlier requests: none" or the last decided request
("asked for 10 Dec on 06 Dec – rejected ("Please call us")"). Primary **Send request to purchase team** → V8b.
If a request is already pending, don't show the form – open V8b.

### V8b Request sent – waiting for decision – `V8b_request-sent_waiting.png`
Purple status card: tag WAITING FOR DECISION, "18 Dec → 21 Dec", reason, comment, sent time.
"What happens now": ✓ Request sent · ● Purchase team decides (now) · ○ You see the answer in Alerts and on the job (29 Dec – no push in the prototype);
approved/rejected explanation. Grey info about "pending". Secondary **Withdraw request**, primary **Back to job** → V3.
When decided, the same screen can show APPROVED (green/purple) or REJECTED with the comment.

### V12 Alerts – `V12_alerts.png`
Sections with counts: **NEEDS YOUR ACTION** (late, at risk, new job), **ANSWERS FROM THE PURCHASE TEAM**
(date request approved/rejected), **REMINDERS** (10/5 days before dispatch). Card: colored stripe, tag
(LATE red, AT RISK amber, NEW JOB blue, DATE REQUEST purple, REMINDER grey), time right, title "PO · …",
body starting with the SO. Tap → the job screen of that PO.
- *29 Dec (test feedback):* each **Needs your action** card has the buttons **Hide 1 h** · **Until tomorrow** (tomorrow
  08:00), like the admin's C1 hiding: only on this device, no database (`useHiddenAlerts`, rule `splitHiddenAlerts`,
  shared store `src/hooks/hiddenStore.ts`; mock: memory only). A hidden alert comes back when the time is up, or at once
  when it changes (at risk → late is a new alert). Grey line "2 hidden for now (only on this device) · Show" → list
  with tag, PO, "back 30 Dec, 08:00", **Show again**. The tab badge leaves hidden alerts out. Answers and reminders
  cannot be hidden.
- *29 Dec (test feedback):* **answers from the purchase team count in the tab badge** until the vendor taps them; then
  they leave the Alerts list (remembered on this device only – `isOpenedAnswer`, `alertsBadgeCount`, store
  `seenAlerts`; mock: memory only, so a reload shows them again). The answer stays visible on the job: My jobs line for
  7 days and the request history on V8. Badge = "Needs your action" (not hidden) + answers not opened. Reminders don't count.

### V13 Push notification examples – `V13_push-examples.png`
Reference for the push texts (not a screen to build): Dispatch in 10 days, Dispatch in 5 days, Request rejected,
New job assigned. Push only, tapping opens the job.

### V14 Profile – `V14_profile.png`
"YOUR COMPANY" card (vendor name, contact person, phone, email, address – read-only), blue info
"These details are managed by the purchase team.", "ACCOUNT" card (login, language, push notifications on/off),
**Log out**.

### Optional: V9 Chat (`V9_chat_OPTIONAL.png`), V10 Calendar (`V10_calendar_OPTIONAL.png`)
Only behind feature flags. Not part of the core phases.

## 3. Admin portal screens (web, 1440 wide)

**Sidebar** (all portal screens): "Vendor Tracking / Synthesis Winding – Purchase", items:
**Overview** (red count = `needsAdminAction` count), **Vendors & performance**, **Activity log**,
**Reports (optional)** (feature flag), **Calendar (optional)** (feature flag).
Active item: blue background. PO detail and SO detail belong to "Overview". Excel import / export and New PO are dialogs
on C1 (decided 23 Dec), not pages.

### C1 Overview – `C1_overview.png`
- Title "Overview", subtitle "<weekday, date> · n active purchase orders · status is based on the dispatch date";
  buttons "Export Excel" (export dialog, C4) and primary "+ Add POs" (dialog with the tabs "Enter manually" = C7 and
  "Import from Excel" = C4 import). Decided 23 Dec: one place to add POs, one place to export – the same everywhere.
- **Needs your action** box: red 2 px border, light red header with count pill and "– only the purchase team can do this".
  One row per item (`needsAdminAction`): tag (LATE red / DATE REQUEST purple / AT RISK amber), PO number (link) +
  "Vendor · SO", one-line description, buttons: late → "Call vendor" + "Escalate"; date request → primary
  "Review & decide" (→ C2); at risk → "Call vendor". "Call vendor" shows the phone number (tel: link).
  *29 Dec:* after an escalation the row shows "↑ Escalated today 10:12" and the button reads "Escalate again"; the
  Escalate dialog says that the admin informs the Purchase/Materials Manager and the app only records it
  ("Record escalation").
  *29 Dec:* small links **"Hide 1 h" · "Until tomorrow"** per row – only for me (stored in this browser). Hidden items
  leave the box and the sidebar count; a grey line below says "n hidden for now (only for you) · Show" (list with "back
  09 Dec, 08:00" and "Show again"). An item comes back when the time is up, when it gets worse (at risk → late, new date
  request) or when the vendor does something on the PO (`isActionHidden`).
- **New from vendors** *(29 Dec, own design – not in the PNG; ONE card with "Needs your action", not a second box)*:
  under the action rows a thin light-blue band "NEW FROM VENDORS · n – not opened by the team yet · Mark all as seen",
  then one short line per PO with a vendor update nobody on the team has opened (`latestVendorUpdates`, newest first):
  NEW pill, PO link, vendor, what happened ("Vestal accepted the job"), time. The red header adds "· n new from vendors".
  POs already in "Needs your action" are left out (no duplicates). At most 5 lines, then "+ n more · show all not
  reviewed" (→ "Not reviewed" filter). Opening a PO marks it reviewed (team-wide), so it leaves the list. Nothing to act
  on but updates → the same card with a thin blue border, header "(n) New from vendors – nothing needs your action right now".
- **Purchase orders** card: title, switch **List | Group by SO**, search "Search PO or SO number",
  vendor dropdown chip "Vendor: all vendors ↓" (+ "✕ clear"; same `?vendor=` filter as C5 "Orders →") *(23 Dec Phase 7b)*,
  filter chips with counts (All, Not reviewed, Late, At risk, Date request, Not accepted, On track, No update for X days – from `overviewCounts`).
  Table: PO (link → C2, bold = the main click), SO (link → C8) and Vendor (link → C5b vendor page) as *secondary links*
  – normal weight, underlined, "↗" (29 Dec; same style as the SO in the C2 company fields) –, Part, Stage (mini stages + "Bending · 5/13"),
  **Last update** (time + what the vendor did, e.g. "Yesterday 16:10 / Progress photo · Bending"; blue **NEW** pill when
  nobody on the team has opened the PO since – `lastVendorUpdate`, `hasUnreviewedUpdate`) *(23 Dec Phase 7 review – not in the PNG)*,
  Dispatch (date + "in 10 days" / "1 day late" in red / "today"), Status (badges; date request as extra purple badge).
  Footer "Showing n of N · Show all". Link "Reminders sent, uploads and past decisions → Activity log".
- Rows of POs that are in "Needs your action": 4 px red line on the left + light red background, listed first in the
  box's order (late → date request → at risk), then POs with an unreviewed vendor update (newest first, 29 Dec),
  then new → on track → done (`sortForAdminList`). Legend in the table
  footer: "▌ = in “Needs your action”". *(22 Dec Phase 6 review – not in the PNG)*
- No KPI cards (removed on purpose – the page must stay simple).

### C1b Overview – grouped by SO – `C1b_overview_grouped-by-so.png`
Same page, "Group by SO" active: rows per SO with ▸/▾, SO number (link → C8), vendor, "3 POs · 2 done",
progress bar + %, latest dispatch date (+ relative), status = worst PO (+ date request badge).
Expanded SO shows its PO rows indented (PO link, mini stages + "Turning · 8/13" or "Dispatched 06 Dec (2 days late)",
dispatch date, status), with the same red "Needs your action" marker as the list *(22 Dec Phase 6 review)*.

### C2 PO detail – `C2_po-detail.png`
*Layout changed in the 23 Dec Phase 7b review (differs from the PNG): one action panel, a compact company strip,
stages + one timeline side panel. Proof gallery, date request card, reminders card and "Other POs" card were removed –
their content is in the stage rows, the action panel, the company strip and the timeline.*
- "← Overview", title PO number, badges (health; purple "Date request – decide" if pending), buttons
  "Edit PO" (not designed – disabled or later), "Export Excel", "Call vendor".
- **Needs your action** panel (red border) – the only place to decide a date request: purple tag DATE REQUEST (+ NEW),
  "Vendor asks to move the dispatch date", boxes **Now 18 Dec → Requested 21 Dec** + "+3 days" badge, Asked / Reason /
  Comment (quote) one per line, "Until you decide, 18 Dec stays valid. Approve → … Reject → …", primary
  **Approve 21 Dec**, secondary **Reject with comment** (dialog, comment required).
  Late/at-risk POs show the panel with "Call vendor" / "Escalate" instead. No panel when nothing is needed.
- **Company fields** strip (yellow `#fefce8`, border `#facc15`, compact): SO (link → C8), Supplier, Supplier contact,
  PO date, Part ID, Qty, Dispatch date (+ "originally …"), Specifications; below a line "Other POs in SO…: 03437 Bending ·
  on track …" (links → C2) + "Open sales order →".
  Head line *(29 Dec)*: "Company fields · from “+ Add POs” or the Excel import · editing a PO is not supported yet"
  (the "Edit PO" button stays disabled). Supplier is a secondary link → C5b vendor page.
- Main column: **Process stages** table: 13 rows – Stage, Started (SOP), Finished (EOP), Status (✓ Completed green /
  In progress blue badge / Not started grey badge), Proof (thumbnails of that stage's photos/videos, up to 3 + "+n";
  click → large preview with caption and the vendor's comment). Footer explanation.
- Side column: **Timeline** panel:
  - UPCOMING (open POs only, furthest first): Dispatch date ("in 10 days" / Late), "Surface Finish reached (5-day rule)"
    (Open / Reached ✓ / Missed), planned reminders (10 / 5 days before dispatch – Planned) – hollow dashed dots
    (`upcomingItems`).
  - Blue line **NOW · 23 Dec**.
  - History, newest first, the latest 8 (`SIDE_HISTORY_LIMIT`, decided 23 Dec): colored dot (green done/photo, blue
    started/accepted, purple dates, amber at risk, red late/escalated, grey created/reminder), "time · Vendor / Purchase
    team / System", title, detail, comment, photo thumbnails (click → preview) (`poHistory`).
  - "Show all n entries & filters →" opens the full history (time column, filter chips All · Vendor · Dates ·
    Team & system) in a wide dialog.
- Opening the page marks the PO as reviewed for the whole team (`markJobReviewed`). What the vendor did since the previous
  review is marked **NEW** where it is: blue row + NEW pill on the stage, blue ring on the photo, NEW on the date
  request panel, highlighted timeline entries. A blue note on top: "n new vendor updates since the team last opened
  this PO – marked NEW below: …". The marks stay while the admin is on the page and are gone on the next visit.

### C8 Sales order detail – `C8_sales-order-detail.png`
"← Overview", title SO number + badges (worst status, date request), line "Sales order · vendor <name> (all POs of
an SO go to the same vendor) · contact · phone", buttons "Report for this SO (optional)" (→ C9 prefilled), "Export Excel".
Summary strip: POs, Completed (x of y), At risk, Late, Latest dispatch date, **Holding up this SO** (the worst open PO
and why). Table of POs (PO link → C2, part, stage, dispatch, status). Side: **Needs your action in this SO**
(same items as C1 filtered), **Recent activity in this SO** (`listActivity({ soNumber })`).

### C5 Vendors & performance – `C5_vendors-performance.png`
KPI cards (vendors, on-time delivery, average delay, late right now), vendor table (vendor, contact, active,
completed, on-time %, avg delay, late now – amber/red when bad), side panel for the selected vendor: profile
(contact person, phone, email, address, buttons "Open vendor page →" / Orders →), **Login account** card and
performance (on-time, average delay, date requests, late right now, definitions text). Figures come from
`computeVendorPerformance` – the numbers in the PNG are illustrative. Click a vendor name to show it in the side panel.
"Orders →" opens the Overview with the Purchase orders card limited to that vendor (`/admin?vendor=<id>`, removable
"Vendor: … ✕" chip; the Needs your action box stays complete). "Edit vendor" is not built (not designed).

*Vendors and logins (decided 29 Dec, own design – not in the PNG):* only the purchase team creates vendors – **"+ Add
vendor"** (dialog: name required and unique, contact person, phone, email, address; then the vendor page opens) or the
Excel import (unknown supplier). Vendors cannot register. A new vendor has **no login**:
- table column **Login**: green badge "Login active · username" / orange "No login yet" (orange = needs your attention);
- line above the table "5 vendors · 2 without login" + chips **All n | ● No login yet n** (filters the table);
- **Login account** card (side panel and vendor page): without login orange border, text and **"Create login"**; with
  login username, created, password last set and **"Set new password"** (forgotten password; the old one stops working);
- both actions show a dialog **once** with username + generated password, note "shown only once", **Copy** and Done.
  Username from the vendor name ("Sample Fab Works" → `samplefabwor`, unique), password 10 characters without look-alikes.

### C5b Vendor page – `/admin/vendors/[id]` (29 Dec, own design)
"← Vendors & performance", title = vendor name with the login badge, subtitle "n sales orders · n active POs".
Main: one card per sales order (SO number, "n of m POs dispatched", "Open sales order →") with its POs (PO link → C2,
part · qty, stage, dispatch, status) – active POs first, then completed. Side: profile, Login account, performance.
Opened from C5 ("Open vendor page →"), after "+ Add vendor" and from the C4 import result ("Go to vendor →").

### C6 Activity log – `C6_activity-log.png`
Title "Activity log", subtitle "Everything that happened … open actions are on the Overview", button Export Excel.
Filter chips with counts (All, Late, At risk, Date requests, Reminders sent, Uploads, "SO: all ↓").
Table newest first: When, Type badge (Late red, At risk amber, Reminder sent grey, Date request / Request rejected purple,
Upload green), PO link, Vendor, What happened, State ("open → Overview" blue link when still open, else "done").
Side card "Rules (from meeting 14 Dec)" (reminders, at risk, late, date requests, uploads, awaiting update).
New PO / accepted / stage started / escalated events appear under "All" only. C8 "Full activity log →" opens C6
with the SO filter set (`/admin/activity?so=`).

### C7 New PO – `C7_new-po.png` → tab "Enter manually" of the C1 "+ Add POs" dialog
Since 23 Dec a tab of the "+ Add POs" dialog (`src/screens/admin/AddPosDialog.tsx`), not a page. Buttons Cancel /
primary "Create & notify vendor" in the dialog footer. Yellow form: PO number,
**Sales order** (pick existing or create new), **Vendor** (taken from an existing SO and locked; selectable for a new SO),
vendor contact (from profile), Part ID / description, Quantity, PO date, Dispatch date, Specifications
(upload PDF + optional text). Below: "What happens next" (13 stages created automatically, vendor gets "New job assigned"
and must accept, reminders 10/5 days before dispatch with the computed dates, only the vendor can request a new date).
Validation via `validateCreatePurchaseOrder`. SO field: type a number; existing SOs are offered as chips below it.
The PDF upload uses the browser's file chooser (portal is web only). After "Create & notify vendor" the dialog closes and
the new PO opens in C2 with a green "created" note.

### C4 Excel import / export – `C4_excel-import-export.png` (web only) → two dialogs on C1
Changed 23 Dec: the PNG's page is replaced by the import tab of "+ Add POs" and the "Export Excel" dialog (one way in,
no different filter options depending on where you came from). **The Excel format is exactly
`docs/company_excel_format.xlsx`**: row 1 SL No, SO, Supplier, Supplier Contact, PO No, PO Date, Part ID, Qty, then the
13 stage names (RM … Dispatch, each merged over two columns); row 2 SOP / EOP per stage. No dispatch date column, no
wip/completed or photo columns.

*Implementation (Phase 8, `src/data/interface/excel.ts` + web-only `src/platform/excel.web.ts` with SheetJS):*
- **Import** (tab "Import from Excel"). *Redesigned 29 Dec: no stepper – choose the file, then ONE review page, then
  the result on the same page.* Review page from top: file box; **columns line** "✓ All required columns found" with
  *no column mapping table any more (29 Dec, test feedback: the Excel column → app field table was confusing – the rows
  table shows every row and its problem). A missing column: orange "2 required columns missing: PO date, Quantity" +
  "rename the headers in Excel or use “Download empty template”"*;
  *29 Dec (test feedback): ONE table with ALL rows of the file instead of "ready" and "skipped" blocks* – heading
  "11 rows in the file: 5 new · 1 update · 4 skipped", one explanation line, "Dispatch date for all n new POs", filter
  chips **All rows · New PO · Update · Skipped**, table Row · PO · SO · Vendor · Part · Qty · PO date · Dispatch date ·
  Result · Comment in file order. A **skipped** row is tinted light red, the cell that caused it is marked red (an empty
  cell says "empty") and the comment says why ("Required – the cell is empty", "“1.000” – 1 or 1000? …", "More than 2
  years away – probably a typo", "PO… belongs to SO… in the app …" – `importProblemComment`, cell = `ImportIssue.field`).
  *29 Dec: EVERY bad cell of a skipped row is marked, not only the first one the rules report; the comment names each
  column ("PO date: no such column in the file", "Part: empty – required") – `importRowProblems`.* A file that cannot be
  used (not Excel, no "PO No" header, no rows) replaces the previous one: back to "Choose Excel file" with the message.
  An **update** row shows what it changes: an update only overwrites Part, Qty and PO date (dispatch date "8 Jan 🔒
  stays", stages, status and SO stay); the changed cells are marked blue and the comment says "Changes: Qty 2 → 3"
  (result: "Changed: …") or grey "No changes – same as in the app" (`importUpdateChanges` / `importChangesText`);
  blue block **NEW VENDORS · n** ("Sample Fab Works – will be created · No login yet"). Footer: "n new POs need a dispatch
  date" · Cancel · "Import n POs". Result: green "Import finished: n POs imported (n new · n updated) · n rows skipped",
  the same table (Created / Updated / Skipped, no date fields), orange **NEW VENDOR CREATED** block ("no login yet – create it on the vendor page", "Go to vendor →" per vendor);
  footer "Import another file" / "Close". "Recent imports" collapsed at the bottom ("▸ Recent imports (5)").
  The details below still apply:
  - Choose the file: "Choose Excel file" (.xlsx/.xls/.csv), first sheet, + "Download empty template" (the two header rows).
    Header row 1 = the row with "PO No" (first 15 rows); the SOP/EOP row below it and empty rows are skipped; row numbers
    are Excel row numbers. Columns are matched by name (case, dots and spaces ignored; e.g. "PO Number", "Quantity",
    "Vendor" also work). Dates: Excel serials, ISO, day-first (05.12.2026, 05/12/2026) or "05-Dec-2026".
  - Columns (matched by name, no table shown since 29 Dec): **mandatory** SO, Supplier, Supplier Contact, PO No, PO Date,
    Part ID, Qty (Supplier Contact may be empty); **optional** "Planned dispatch date", "Current dispatch date" (from an
    app export); the stage SOP/EOP columns are not imported (vendor fields).
  - Rows table: "Dispatch date for all n new POs" + "Set for all new POs"; first 50 rows (+ "n more rows"). **New PO**: date field (prefilled from "Current",
    else "Planned dispatch date" if the file has it; "Required" after a failed import). **Update**: shows the PO's
    dispatch date with a lock and "stays" – an import never changes it (date changes go through date requests, Q27).
  - **Recent imports** below (collapsed) (team-wide, `listImports`): file name, "01 Dec, 09:30 · 35 rows · 30 new, 3 updated,
    2 skipped · user".
- **Export** ("Export Excel" dialog, `src/screens/admin/ExportDialog.tsx`):
  - Which POs: Status Active · Completed · All; Vendor (all / one); Sales order (all / one, narrowed by the vendor);
    Dispatch date from – to (Q25) + "Clear dates". Live line "n POs match: Active POs · Vestal · SO… · dispatch 01 Dec –
    31 Dec".
  - Columns: "Company format (always included)" shown locked. Optional, added after Dispatch EOP:
    ☐ **Dispatch dates** → "Planned dispatch date" (original) + "Current dispatch date";
    ☐ **Dispatch date change history** → "Dispatch date changes" (one line per request: "05 Dec: 16 Dec → 18 Dec ·
    reason · decision (comment)"). An export with these columns can be imported again (they are the optional columns).
  - Dates as real Excel dates (dd-mmm-yyyy). File `Vendor_tracking_<date>.xlsx`. Footer Cancel / "Download Excel (n POs)".

### Insights – `/admin/reports` (30 Dec, own design, flag `EXPO_PUBLIC_FEATURE_REPORTS`)
Replaces C9 / C10 in the menu. Cards (early warnings, on-time delivery, slowest stage) → table "Early warnings" (looks fine
by the rules, forecast at least 2 days after the dispatch date) → "Dispatched POs per week" (on time grey, late red, also
as table) → "Average days per stage" → "On time per vendor". Rules: `src/data/interface/insights.ts`.

### Forecast, decision help, quick search, live messages (30 Dec, own design)
- **Forecast** (estimate, purchase team only): line on the PO page; C1 dispatch cell when it is a warning.
- **Decision help** in the date request box of C2: forecast, effect on the sales order, vendor on-time, earlier requests.
- **Quick search**: button in the sidebar or Cmd/Ctrl + K; vendors, sales orders, POs; arrows + Enter.
- **Live messages** bottom right when a vendor does something; click opens the PO.

### Not built: C9 / C10 Sales order report – `C9_report-create_OPTIONAL.png`, `C10_report-result_OPTIONAL.png`
Feature flag. C9: card A "Report for one sales order" (SO number → found vendor + PO counts, Generate),
card B "Report for a vendor" (vendor, period, SO checkboxes, Generate), "Include in the report" options,
recent reports. C10: summary KPIs (POs, completed, on time, delay rate, average delay, longest delay),
"Open right now" strip, table per SO, table per PO (SO, PO, part, dispatch date, dispatched, delay, status),
"Average days per stage" bars (longest highlighted amber), definitions; Export PDF / Excel.

### Calendar – `/admin/calendar` (30 Dec, own design, flag `EXPO_PUBLIC_FEATURE_CALENDAR`)
Month with one entry per PO on its dispatch date (status colour), requested dates dashed purple, vendor filter, dispatches
per week. The old timeline `C3_calendar_OPTIONAL_outdated.png` is not used (planned stage dates).

## 4. Navigation (what each tap opens)

**Back behaviour (decided 22 Dec, Phase 4 review):** the job screen (V3) is the hub of a job.
"Back" on V3 returns straight to the list it was opened from (V2 My jobs or V12 Alerts), however many
stage screens were visited. Links that lead "to the job" (V4 "Go to current stage", running stage in V3c,
V6 / V8b "Back to job") go back to the V3 already open instead of opening a second copy.

| From | Element | To |
|---|---|---|
| V1 | Log in | vendor → V2 · admin → C1 |
| V2 / V2b | filter All / Needs attention | V2 / V2b |
| V2 / V2b | PO row | job screen of that PO (V3 family) |
| V2 / V2b | Accept job | accept → job screen in "just accepted" state (V3f) |
| V2 | "n completed POs" | Completed tab filtered by SO |
| V3 family | DispatchRow | normal/late → V8 for this PO · pending → V8b |
| V3 family | StageStepper / "All 13 stages" | V3c |
| V3 family | + Add progress update | V11 for the running stage |
| V3 family | Mark … as completed | V5 for the running stage |
| V3 family | Up next | V4 (locked) |
| V3f | Start RM now | V7 for stage 1 |
| V3c | stage row | not started → V4 / V7 · running → V3 |
| V4 | Go to current stage | V3 |
| V5 | Confirm completion | V6 · Cancel → V3 |
| V6 | Start <next> now | V7 for the next stage · Back to my jobs → V2 |
| V7 | Start stage | V3 |
| V8 | Send request | V8b |
| V8b | Back to job | V3 (shows pending DispatchRow) · Withdraw → V3 |
| V11 | Send update | V3 |
| V12 | alert card | job screen of that PO |
| Tabs | Jobs / Alerts / Profile | V2 / V12 / V14 |
| C1 / C1b | List / Group by SO | C1 / C1b |
| C1 | PO link / row | C2 · SO link → C8 · Review & decide → C2 · + Add POs → dialog (C7 / C4 import; created PO → C2) · Export Excel → dialog · Activity log link → C6 |
| C2 | SO link / Open sales order | C8 · Approve / Reject → stays on C2, banner disappears, vendor gets alert |
| C8 | PO row | C2 · Report for this SO → C9 (optional) |
| C9 | Generate | C10 (optional) |
| Sidebar | items | C1, C5, C6, C9, C3 |

## 5. Demo data story (seed for mock AND Supabase)

`D` = today. The Figma screens show D = Tue 08 Dec 2026. Create all dates as `D ± n` so the demo always looks the same.
Password for all users: `demo1234`.

**Users / vendors**
- `vendor@demo.local` → vendor **Vestal** (contact person "Contact person", phone +91 00000 00001, email, address placeholder)
- `vendor2@demo.local` → vendor **Precision Tools** (phone +91 00000 00002)
- `admin@demo.local` → purchase team (role admin)

**Sales orders and POs** (all POs always have 13 stages; stages not listed are `not_started`)

| SO | PO | Vendor | Part | Qty | PO date | Dispatch date | State on day D |
|---|---|---|---|---|---|---|---|
| SO2526/01543 | PO2627/03437 | Vestal | 511172001300 GUARD;SOCKET | 2 | D−10 | D+10 | accepted D−10; stages 1–4 completed (RM D−10→D−9 1 photo, Pre Machining D−8→D−7 1 video, Heat Treatment D−6→D−4 1 photo, Laser Cutting D−3→D−2 2 photos); **Bending running since D−1**, progress update D−1 16:10 "First piece bent, second in progress" (1 photo). Health on track. **No pending request** (created live in the demo). |
| SO2526/01543 | PO2627/03512 | Vestal | 740020 COIL HOLDER | 10 | D−12 | D+3 | stages 1–2 completed, **Heat Treatment running since D−5** → **at risk** (Surface Finish not reached, ≤ 5 days to dispatch) |
| SO2526/01543 | PO2627/03409 | Vestal | 511172001290 HOUSING | 4 | D−25 | D−8 | completed, Dispatch EOP D−8 (on time) |
| SO2526/01555 | PO2627/03498 | Vestal | 512330 SHAFT | 4 | D−14 | D−1 | stages 1–7 completed, **Turning running since D−5**, last update D−4 15:20 "Turning started, 1 of 4 pieces done" → **late 1 day**. Date request created D−2 10:00 (requested D+2, reason machine breakdown), **rejected** D−2 14:30, comment "Please call us." |
| SO2526/01555 | PO2627/03420 | Vestal | 512331 SHAFT SLEEVE | 6 | D−20 | D−4 | completed, Dispatch EOP D−2 (**2 days late**) |
| SO2526/01555 | PO2627/03415 | Vestal | 512332 SHAFT COLLAR | 8 | D−22 | D−8 | completed, Dispatch EOP D−9 (on time) |
| SO2526/01571 | PO2627/03530 | Vestal | 880115 BRACKET | 1 | D−1 | D+14 | **new** (assigned D−1, not accepted) |
| SO2526/01520 | PO2627/03401 | Precision Tools | 330210 SPINDLE | 6 | D−14 | D (original D−2) | stages 1–11 completed, Inspection running; date request approved D−2 11:20 (D−2 → D); **open sample request** created D 07:55 (D → D+3, machine breakdown, "Measuring machine under repair – inspection takes 3 days longer") *(added 22 Dec Phase 6 review, so the portal shows a DATE REQUEST right after login)* |
| SO2526/01502 | PO2627/03388 | Precision Tools | 220019 COVER PLATE | 3 | D−18 | D−4 | completed on time |
| SO2526/01502 | PO2627/03389 | Precision Tools | 220020 COVER GASKET | 3 | D−18 | D−4 | completed on time |

Spread the completed stage dates of completed POs evenly between PO date and Dispatch EOP.

**Activity events** (examples, newest first): D 08:00 became_late 03498 · D 08:00 reminder_sent 03437 (10 days before
dispatch) · D 07:55 date_request_created 03401 · D−1 16:10 progress_update 03437 (Bending, 1 photo) · D−1 job_created 03530 · D−2 15:20 stage_completed 03437
Laser Cutting (2 photos) · D−2 14:30 date_request_rejected 03498 · D−2 11:20 date_request_approved 03401 ·
D−2 10:00 date_request_created 03498 · D−2 08:00 reminder_sent + became_at_risk 03512 (5 days before dispatch) ·
D−5 08:00 reminder_sent 03401 · D−6 08:00 reminder_sent 03498.

**Vendor alerts for Vestal on day D** (V12): LATE 03498 (D 08:00), AT RISK 03512 (D−2 08:00), NEW JOB 03530 (D−1),
DATE REQUEST rejected 03498 (D−2 14:30), REMINDER 03437 dispatch in 10 days (D 08:00).

**Expected results on day D:** Vendor (Vestal) My jobs: Active 4 (03498, 03512, 03437, 03530), needs attention 3.
Admin Overview: Needs your action 3 (late 03498, date request 03401, at risk 03512) – becomes 4 when the demo creates
the date request for 03437. Counts: all active POs, late 1, at risk 1, date request 1, new 1.

## 6. Demo script (phone + laptop, laptop's Wi-Fi/hotspot)

1. Laptop: portal (admin) on C1. Phone: app (vendor@demo.local) on V2. Show highlighted attention POs.
2. Phone: open PO 03437 → "Change ›" → ask for 21 Dec (D+13), reason supplier/material delay → V8b.
   Laptop: request appears live in "Needs your action" (count 3), Review & decide → C2 → **Approve**.
   Phone: DispatchRow shows the new date; Alerts shows "Date request approved".
3. Phone: Mark Bending as completed with a camera photo → V6 → Start Fitting. Laptop: C2 shows Bending completed with the
   photo, Fitting running; Activity log shows the upload.
4. Phone: Accept PO 03530 → V3f → Start RM. Laptop: status changes from New to On track.
5. Laptop: + Add POs → Enter manually, SO2526/01543 → Phone: new job appears with ACCEPT TODAY and a new alert.
6. Optional: PO 03498 (late) → ask for a new date → laptop rejects with a comment → phone shows the rejection.
