# DESIGN review r1 — forecast-percentage-settings

- Reviewed commit: c53be189a
- Reviewer: Codex CLI 0.172.0 on Orca 1.4.290 (dispatch ctx_ea274afec046), model gpt-6.2-sol, effort high
- Author: Claude Code (claude-opus-5-5), positions SA and ARC
- Review worktree: detached `../Forecast-Big-6-review`; `git status --short` empty before and after

Verdict: REVISE
Summary: The design reuses the four existing addition paths and the Top 6 rank. The contract cutover, exact rounding, finalized-sort parity, and downstream verification need revision.

## Findings and dispositions

### F1 — high — H07, L212 — api.md:75
Evidence: The lock only describes an optional response field. data.md drops the old Prisma field in the same migration, while `forecast.read.shared.ts:146`, `recipe-bom.shared.ts:49`, and `settings.service.ts:214` still compile against it. A required request field at the lock breaks the form mapping and defaultValues in `global-settings-panel.tsx`. Final contract removal by BE conflicts with flow §6.2.
Fix: Define each intermediate DB, request, and response shape and owner; keep the lock additive; coordinate final removal with ARC.

**Disposition: accepted.** The lock is now additive: migration 1 adds and fills the six columns and keeps the old column; the request and response get `warehouse_safety` as optional and keep the old field optional. A post-merge contract task owned by ARC (migration 2) drops the old column and CHECK, makes `warehouse_safety` required, and removes the old fields. Both migrations ship in this PR, so the user decision "drop in this change, no dead column" holds (api.md → Contract phases; data.md → Migrations).

### F2 — high — D01, H06 — data.md:37
Evidence: A still-running old API queries the dropped column; an open older web app rejects the new response and sends bodies the new API rejects. Rollback is lossless only before scoped writes.
Fix: Document a coordinated cutover and a rollback boundary.

**Disposition: accepted as a Rollout note.** The user owns the deploy mechanics. data.md now holds the constraints only: one release of API, worker, and web; `migrate deploy` before the new API starts; stop the old API before the migrations; an open old tab gets 422 on save and must reload. Rollback boundary: before the first scoped write, a down script restores the old column from `warehouse_safety_others_percentage` (both scopes equal); after a scoped write, the restore takes the Lainnya value and the Top 6 difference is lost.

### F3 — medium — BR4 — flow.md:23
Evidence: (395 / 3 × 30) / 100 = 39.49999999999999 in JS, so an exact .5 rounds down.
Fix: Keep sum and count through the final rounding; add the 395/3 tie and a premature-rounding case.

**Disposition: accepted.** `fg_issuances.qty` is `Int` (`schema.prisma:2447`). BR4 now computes in integers: Gudang = ⌊(2 × sum × p + count × 100) ÷ (2 × count × 100)⌋, which is half up of sum × p ÷ (count × 100). New AC3 rows: 131, 132, 132 at 30 % → 40; 104, 105, 0 at 10 % → 10 (an early-rounded average 105 would give 11).

### F4 — medium — BR8, BR9 — flow.md:51
Evidence: For a FINALIZED period, the list uses the frozen tab classification (`forecast.read.shared.ts:186-207`, `:500-505`); the sort uses the current `fg.is_others` (`:249-265`). BR9 overstates M1: a MODEL M1 gets no addition (fg-safety-stock AC29).
Fix: One effective classification for list, detail, and sort; qualify BR9.

**Disposition: accepted.** New BR13: the effective classification of an FG for a period is its `is_others_snapshot` when the period is FINALIZED for it, else the current `is_others`; list, detail, and sort use it. BR9 now says "a regular FG with a stored PERCENTAGE M1 row". New AC17 (frozen reclassification in the sort) and AC18 (MODEL M1 with PERCENTAGE M2 in the sort).

### F5 — medium — BR1, BR7 — README.md:43
Evidence: The rank reads live group membership, status, deletion, and the Others flag; a group edit can change Top 6 membership without an issuance change.
Fix: State live membership; cover a FINALIZED period whose scope changes after a group edit.

**Disposition: accepted.** The finding and BR1 now say the scope follows the live rank (group-top6 rule, unchanged). New AC19.

### F6 — medium — D09, S22 — flow.md:54
Evidence: The RM Need Produce sort calls `loadRmPlanningSource` per 1,000 RMs (`rm-planning.scope.shared.ts:363-365`), each can call `loadBomProjection`; the anchor preview can call it twice. The FG sort can load 600,000 FG-month slots at W = 12.
Fix: One settings/rank context per request and period; document the query and row budget.

**Disposition: accepted.** flow.md adds `ForecastSafetyContext` (scopes, ranks, Toko map) loaded once per request and period and passed down as an optional argument, the same pattern as the existing `outletSafetyStock?` argument of `loadBomProjection` (`recipe-bom.shared.ts:93`). The budget table names queries per request and rows per batch for the FG sort, the FG list, the BOM projection, and the RM sort.

### F7 — medium — D14, T07, S02 — flow.md:73
Evidence: Two concurrent PUTs from 20 can write history 20→30 and 20→40. The service loads with an upsert, then updates separately (`settings.service.ts:151-160`, `:203-205`).
Fix: Serialize the before-image read and the write; test the history chain; state the identical-retry behavior.

**Disposition: accepted.** The write first creates the singleton row when absent (`INSERT … ON CONFLICT DO NOTHING`), then locks it with `SELECT … FOR UPDATE` before it reads the before image (corrected in r2: B6, A7). New AC20 (two parallel PUTs give a chained history) and AC21 (an identical PUT writes the activity log and no history row — current behavior, `settings.service.ts:250-251`).

### F8 — medium — H06, FS01 — api.md:9
Evidence: `PUT /forecast/settings/horizon` (`forecast:horizon-settings`) also returns the settings response; the web horizon hook parses it into the settings cache.
Fix: Document the horizon route and its consumer; prove a horizon write keeps the scope values.

**Disposition: accepted.** Added to api.md and ui.md; new AC22.

### F9 — medium — FS01, DS-O03 — ui.md:29
Evidence: The route guard and the sidebar require `forecast:read` (`app/(application)/forecast/settings.tsx:12`, `sidebar.config.ts:285-290`); disabled selects for read-only users conflict with DS-O03.
Fix: Separate screen access, API read, and write; plain text for permanent read-only access.

**Disposition: accepted.** ui.md: screen access `forecast:read` (unchanged); API GET `forecast:read` or `forecast:rm:read`; without `forecast:settings` the scope card shows plain-text values (DS-O03). The RM planner row in the permission matrix now shows `deny` for the settings screen.

### F10 — medium — BR4, BR6, DS-C09 — ui.md:84
Evidence: The month-cell tooltip says "Sales M−1" and "nilai M1" (`forecast-month-cell.tsx:137`, `:151`). The card copy omits "only months with sales", says every M1..Mn gets the addition, and says "6 groups" when fewer can have sales. The highlight token on a settings header.
Fix: Update the tooltip and card copy; use a token consistent with DS-C09.

**Disposition: accepted in part.** Copy accepted: the tooltip, the help texts, and the scope note now name the sales average, the PERCENTAGE months only, and "sampai 6". **Rejected:** the token. DS-C09 (`docs/DESIGN.md:255`) allows `highlight` "only for rank emphasis in the top six forecast groups". The Top 6 column header names exactly those groups, and the user approved the gold header in the mockup (layout D). Superseded in r2 (A3): the user kept the gold header as an explicit, recorded DS-C09 exception (README SOP decisions).

### F11 — medium — BR8, T09 — README.md:109
Evidence: AC8 covers only Recipe BOM and FG readers, with zero stock; no case for materials, Forecast RM, Recommendation, paired gross, PURE versus DISPLAY, the legacy CSV route.
Fix: A non-zero-stock fixture with a recipe multiplier and explicit values for each path.

**Disposition: accepted.** AC8 now uses opening stock 500 and recipe 2 with values for the BOM projection, materials, an `FG_BOM` RM in Forecast RM and Recommendation, and a paired-gross FG. New AC23: the AVG_SALES safety line does not change. AC24: CSV (`GET /forecast/export`, `POST /forecast/report/csv`) and print show the screen values.

### F12 — medium — H06, S02 — api.md:48
Evidence: Old history rows show the global percentage today (`history-snapshot-diff.tsx:58-59`); the new diff names six labels only.
Fix: A legacy render fallback and an AC.

**Disposition: accepted.** api.md and ui.md: a snapshot with `warehouse_safety` shows the six labels; a snapshot with only the old key shows "Safety Stock Gudang (lama)". New AC25 and an Elements row for the history panel.

### F13 — low — Consumer rule — ui.md:25
**Disposition: accepted.** Elements rows added for the settings GET, the FG detail and reports, and the RM screens; AC8 screen fixed; AC13 split into a DB part (`-`) and a read part; exact endpoints and the contract source of the existing fields named.

### F14 — low — D13, D01, A09, D09, H02, T02 — README.md:135
**Disposition: accepted.** SOP rule IDs corrected; the singleton CHECK `forecast_settings_id_check` named in data.md; short constraint names (`fs_wsafety_<scope>_<field>_check`, under 63 bytes); AC12 adds 401 and uses a changed payload; AC21 is the no-op case.

### F15 — low — discovery §5 — README.md:38
**Disposition: accepted.** References fixed (mapper `:123`, `rankOf`, history diff); loaded history versus display window corrected; one index convention (k = 1 for M1; the API text says "the first n months").

## Candidate lessons

- A contract lock that drops a column breaks the callers that the tracks still own; split an additive lock and an ARC removal task (F1).
- A rounding rule on an average needs an exact-tie example in integers; a JS float tie rounds down (F3).
