# DESIGN review r2 — issuance-mode

- Reviewed commit: 14d1cddd8 (delta 34c76e192..14d1cddd8)
- Reviewer: Codex CLI (Orca worker, dispatch `ctx_17e5edad06aa`), model `gpt-6.2-sol`, effort `high`
- Author: Claude Code (`claude-opus-5-5`)
- Review worktree `git status --short` before and after: empty (review valid)

Verdict: REVISE
Summary: [Certain] The shared settings-row lock resolves the original write interleaving. The delta reverses the persisted RM run safety rule and specifies an HTTP 400 for a worker failure. The report permissions, terminal import handling, and some acceptance cases also need correction.

Previous findings (reviewer): F1 fixed (race test gap → F19); F5, F9, F12, F13, F15 fixed; F2, F3, F4, F6, F7, F8, F10, F11, F14 partly open → F16–F27.

## Findings and dispositions

- F16 high (D12) `flow.md:47` — the run snapshot said safety stock is 0 while active; the code computes it while active and stores 0 while inactive (`rm-forecast.run.shared.ts:160,162,429-431,507-508`).
  - Disposition: **accepted** (author error). Verified `:160`: `fgForecastActive ? safetyStockQty(...) : 0`. flow.md now states the persisted rule with the right polarity and separates it from the BR9 read-side safety. AC39 added.
- F17 medium (H05, H06, J05) `api.md:41` — AC35 expected HTTP 400, but the run is queued (202) and the status returns a generic error (`run.service.ts:29,37-40`).
  - Disposition: **accepted**. Verified `run.service.ts:29`. AC35 now expects 202 then `failed`; the global-run skip and the `FG_BOM` source of an included Others RM are covered. The status contract stays unchanged.
- F18 medium (J05) `flow.md:65` — the worker `failed` handler releases the execute lock only after the last attempt (`issuance-import.worker.ts:105`), so a terminal failure keeps the 1,800 s lock.
  - Disposition: **accepted**. Verified `:105`. The handler treats `UnrecoverableError` as final and releases the lock; AC36 asserts it.
- F19 medium (T07) `README.md:169` — AC10 and AC36 toggle before the worker starts, so they do not prove all-or-nothing between chunks.
  - Disposition: **accepted**. AC37 adds a held-lock race after chunk 1 and a rollback on a chunk-3 failure; AC36 uses 1,200 distinct barcodes with an empty baseline.
- F20 medium (FS01, S01) `api.md:26` — print routes need `:read`, CSV routes `:export`; `system:role:read` does not exist.
  - Disposition: **accepted**. Verified `issuance.route.ts:23,30,37,44` and `role.route.ts:17-18`. api.md and the ui.md matrix split print and CSV; the role editor uses "any RBAC read key" and `system:role:manage`.
- F21 medium (FS01, D12) `ui.md:119` — a client-side merge loses a hidden grant made by another admin after the editor loaded (`role.service.ts:202-217` replaces the whole set).
  - Disposition: **accepted**. Verified `role.service.ts:216`. Fix moved to the server: while RM Issuance is off, the update keeps the role's current RM Issuance keys under the role row lock and ignores submitted ones. AC38 added; AC30 now copies a source with a hidden key.
- F22 medium (FD05, FU10, DS-M07) `ui.md:112` — no message after a failed flag refresh; uncertain save missing; conflict between "keep old flag" and "info page on 409".
  - Disposition: **accepted**. Settings shows a warning `Alert` with "Muat Ulang"; Catat lists busy and lost-answer states (existing handling); a 409 sets the flag false at once, then refetches, under the session guard.
- F23 medium (DS-M05, FU10) `ui.md:37` — the import page loses the terminal reason when the info page replaces it, or shows a raw code and a restart button.
  - Disposition: **accepted**. An import in progress keeps a read-only progress panel; `RM_ISSUANCE_DISABLED` maps to an Indonesian message; no restart while off.
- F24 medium (H06) `api.md:38` — detail needs `month` and `year` and has no web consumer; `export_mode=table` and `GET /planning/report` were missing.
  - Disposition: **accepted**. Verified `rm-forecast.route.ts:222-226,256-264`. api.md lists both export modes and the planning report; AC23 uses valid month and year and the `is_others=true` list.
- F25 medium (D10) `flow.md:39` — the reference month applies only to the default demand order; FP_IMPORT, FP_LOCAL, TESTER and explicit sorts differ; active SQL undefined.
  - Disposition: **accepted**. flow.md scopes the change to the default demand order, keeps the other orders, and states BOM-only while active. AC31 adds an RM with both parts that must appear once.
- F26 low (FU10) `api.md:23` — barcode prefix narrows the old picker (contains).
  - Disposition: **accepted**. Search = name or barcode, case-insensitive contains; AC29 uses `box-50`.
- F27 low (DS-F01) `ui.md:30` — floorplans not named.
  - Disposition: **accepted**. The screens table names each floorplan.

Open high/medium after dispositions: 0 unfixed (all fixed in the next commit).
Candidate lessons: a queued route never returns the service status code (F17); a hidden RBAC scope needs a server-side keep, not a client merge (F21).
