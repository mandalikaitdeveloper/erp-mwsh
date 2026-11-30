# DESIGN review r1 — issuance-mode

- Reviewed commit: 34c76e192
- Reviewer: Codex CLI (Orca worker, dispatch `ctx_8cc1e24753c3`), model `gpt-6.2-sol`, effort `high`
- Author: Claude Code (`claude-opus-5-5`)
- Target: `docs/modules/forecast/issuance-mode/` (README, ui, api, flow)
- Review worktree `git status --short` before and after: empty (review valid)

Verdict: REVISE
Summary: [Certain] The AC17–AC20 numbers match, and the user decision to sum both sources is recorded. The design still has to fix the transaction boundary when the mode changes, the Others RM scope, the demand order, and the storage of hidden permissions.

## Findings and dispositions

- F1 high (D03, D12, D14, T07) `flow.md:36` — Serializable alone does not force a conflict between a save and a settings toggle; lock does not lock the setting; the worker commits per chunk (`bulk.upsert.ts:38,71`), so a toggle between chunks leaves a partial import.
  - Disposition: **accepted**. Verified: `bulk.upsert.ts:38` loops chunks of 500, `:71` commits each. Fix: every RM Issuance write transaction first reads the singleton with `SELECT … FOR SHARE`; the settings save updates that row, so the two serialize. The worker runs the whole import in one transaction under that lock (all or nothing; max 5,000 rows). A missing row counts as active and rejects. Preview and execute check without a lock; the worker is the binding gate.
- F2 medium (H05, J05) `README.md:99` — the worker has no HTTP status; `IMPORT_FAILED` for every final failure; 3 attempts (`issuance-import.queue.ts:13`) let a rejected job retry after the mode turns inactive again.
  - Disposition: **accepted**. Fix: a mode rejection in the worker is terminal (BullMQ `UnrecoverableError`, no retry). The status endpoint returns `failedReason: "RM_ISSUANCE_DISABLED"` (the field is a string, `import.schema.ts:76`, so no shape change). The import page shows the disabled message.
- F3 high (D10) `flow.md:30` — the default order picks the latest FG month and the latest RM month separately (`rm-planning.scope.shared.ts:156-167`), and the `is_others=true` branch also orders by the latest RM issuance month (`rm-forecast.read.shared.ts:270-278,386-395,440-472`).
  - Disposition: **accepted**. Fix: one reference month for every default order: the month before the read period (the run anchor). Both sources use that month. No fallback month; an RM without usage sorts last by id. Applies to the scope list, reports, and the `is_others=true` branch.
- F4 high `README.md:107` — BR11 does not define the `is_others=true` list, report, detail, targeted run, or the mode snapshot of a run; anchor groups already reject Others RM (`anchor-group.read.shared.ts:29`).
  - Disposition: **accepted**. Fix: BR11 is narrowed to "an Others RM outside every BOM-eligible recipe". Per path in active mode: scope list and the `is_others=true` list apply the same filter; detail of an excluded RM → 404; targeted run → the existing 400 "tidak ada pemakaian" (`rm-forecast.run.shared.ts:301`); global run → skipped with `NO_ANCHOR_ISSUANCE`. The run reads the mode once, before eligibility, and uses it for usage, metric, and safety. New ACs cover an Others RM with a recipe of a DISCONTINUE FG and one with an ACTIVE FG.
- F5 medium (FU10) `README.md:105` — BR9 does not separate the average input from the effective safety formulas; the FormulaHint (`columns.tsx:309-323`) still says BOM only.
  - Disposition: **accepted**. Fix: BR9 names the input (BR8 average); the effective formulas stay (regular inactive = average; Others = average × % Safety; anchor group = FG path). The FormulaHint text changes to "RM Issuance + BOM".
- F6 medium (FS01) `ui.md:92` — the role editor sends the whole permission set (`use.permission-editor.ts:176-187`) and copy-role replaces the selection (`:193-205`); hiding a scope can drop or copy hidden grants.
  - Disposition: **accepted**. Fix: while the flag is false, the save payload = visible selection ∪ the target role's current RM Issuance keys; copy-role never copies the source's RM Issuance keys and keeps the target's; the diff ignores hidden keys. ACs added.
- F7 medium (FD01, FD05, FS01) `flow.md:49` — refreshing `/api/auth/me` does not say how the store is updated; stale tabs and a failed refresh are undefined.
  - Disposition: **accepted**. Fix: after a settings save, fetch `/api/auth/me` fresh and hydrate the flag through the same session guard as the shell bootstrap (`auth.shell.ts:87-96`). Before the flag arrives, the web treats RM Issuance as disabled. A 409 `RM_ISSUANCE_DISABLED` in a stale tab shows the message and refetches the flag. A failed refresh keeps the old flag; the next bootstrap corrects it.
- F8 medium (FS01) `ui.md:26` — the screens table merges list, rekap, and import with one read key; import uses `inventory:rm-issuance:import`; settings and role keys are wrong; the menu is "Issuance → Raw Material".
  - Disposition: **accepted**. Fix: one row per route with its real guard; the permission matrix covers direct URL, print/export, FG picker, settings (`forecast:read` read, `forecast:settings` save), role editor (`system:role:manage`); menu label as in `sidebar.config.ts:484`.
- F9 medium `ui.md:66` — the RM Issuance list searches `rm.name` only (`issuance.service.ts:154-156`); the old picker also searched barcode.
  - Disposition: **accepted**. Fix: the RM Issuance list and rekap `search` match the name (contains) or the barcode (prefix), as Master RM does (`rm.service.ts:92-99`).
- F10 medium (H01, H05, H06, FD01) `api.md:7` — one row merges several formats; run permission is `forecast:rm:run`; GET detail and GET export have unclear consumers; the legacy CSV has no usage.
  - Disposition: **accepted**. Fix: api.md lists each path with its permission, format, and consumer; the legacy GET export keeps its format; the run row names `forecast:rm:run`; the `/api/auth/me` schema is canonical in `@erp/shared` and the web imports it.
- F11 medium (T07) `README.md:117` — AC23 puts an active run on a screen that hides the button; missing ACs for the order, lock/unlock of a regular RM, active reads of rekap/print/CSV, FINALIZED after a rerun; targeted vs global outcomes.
  - Disposition: **accepted**. ACs added or split (API vs screen).
- F12 low `README.md:113` — fixtures lack FG status, horizon, base vs final M1, non-anchor RM, report columns; AC15 passes an ACTIVE-only filter.
  - Disposition: **accepted**. Common data and AC15 extended (FAVOURITE and NEW_LAUNCHING).
- F13 low (S11) `README.md:155` — AB5 overstates "one effect".
  - Disposition: **accepted**. AB5 now states the invariant: one row per RM, channel, and month with the last qty.
- F14 low (FU10, DS-F01, DS-M07) `ui.md:26` — only the info page has a floorplan; Catat and Kunci share one row; missing states.
  - Disposition: **accepted**. Separate rows for Catat and Kunci with the real lock fields; Settings elements; states for "flag not loaded", uncertain save, failed refresh.
- F15 low `README.md:33` — missing `path:line` on two findings; `../../plans` links resolve to `docs/modules/plans`; no SOP decisions table; BR12/BR13 status.
  - Disposition: **accepted**. Links fixed to `../../../plans`, evidence added, SOP decisions table added, BR13 marked planned.

Open high/medium after dispositions: 0 unfixed (all accepted, fixed in the next commit).
Candidate lessons: chunked import commits break an all-or-nothing gate (F1); a hidden RBAC scope must be merged back into the full-set PUT (F6).
