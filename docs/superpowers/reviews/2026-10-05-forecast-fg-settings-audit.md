# Forecast FG and Forecast Settings audit — 2026-10-05

Status: RESOLVED — authorized remediation and fresh local gates complete. Original findings retain audit-time evidence; current closure and verification follow.

Reviewed branch `feature/forecast-percentages`, HEAD `a301d043`, including the existing uncommitted General FG print changes. Scope: MODEL and PERCENTAGE engines, active/inactive FG forecasting, General/Others views, run queue, overrides, safety, finalize/reset, CSV/PDF, global settings, groups, monthly growth, history, shared contracts, permissions, and documentation. RM/Recipe were inspected where they affect FG flow; no new RM feature was implemented.

Applied `backend-dev-flow`, `frontend-dev-flow`, `backend-code-review`, `frontend-code-review`, `backend-security-review`, `frontend-security-review`, `systematic-debugging`, feature-context loading, RBAC/testing policies, and Postman API engineering/testing guidance. Review-only workflow does not require implementation-mode selection. At the original audit, no fixes to the findings below were applied. Existing user-requested print changes were preserved.

Priorities describe impact: P1 = possible loss of another user's saved data; P2 = reproducible or source-confirmed functional/security defect. The review skills' “critical/urgent” headings are output categories; they do not mean every finding is P1.

# Code Review Summary

Found 5 critical issues need to be fixed:

## 🔴 Critical (Must Fix)

### 1. [P2] CSV text permits spreadsheet formula execution

FilePath: `apps/api/src/modules/application/forecast/forecast.service.ts` line 41

#### Explanation
CSV escaping handles quotes, delimiters, and line breaks, but does not neutralize formula prefixes in text fields. FG names accept values such as `=1+1`; exported FG_NAME uses this serializer in default and selected-column exports. A spreadsheet may interpret the cell as a formula. Source and schema acceptance were checked; spreadsheet execution was not performed.

#### Suggested Fix
Neutralize formula-leading textual cells (`=`, `+`, `-`, `@`, and relevant control prefixes) before RFC 4180 escaping. Preserve actual numeric cells. Add a CSV regression covering default and selected-column exports.

### 2. [P2] Queue preflight errors leak the global run lock

FilePath: `apps/api/src/modules/application/forecast/run/run.service.ts` line 79

#### Explanation
After acquiring the Redis lock with a 3,600-second expiry, `getJob`, `getState`, and `remove` execute outside the cleanup `try/catch` at line 92. A rejected preflight leaves the lock behind without enqueueing a new job, blocking subsequent global runs. Injected `getJob` rejection against isolated test Redis produced `lockTtl: 3600`.

#### Suggested Fix
Put every operation after lock acquisition inside guarded cleanup. Release only the acquired token on unsuccessful enqueue. Test each rejecting preflight operation.

### 3. [P2] Growth precision produces inaccurate and duplicate history

FilePath: `packages/shared/src/forecast/settings/percentage.schema.ts` line 18; `apps/api/src/modules/application/forecast/settings/settings.service.ts` line 1378

#### Explanation
The request accepts arbitrary decimal precision, while `ForecastPercentage.value` is `Decimal(7,2)` (`apps/api/prisma/schema.prisma`, line 456). History records the unrounded request. Test DB probe saved `1.234` twice: persisted value was `1.23`, both history.after values were `1.234`, and two history records were created despite no persisted change on the second save.

#### Suggested Fix
Define one two-decimal boundary policy. Reject excess precision or normalize before comparison, persistence, and history generation. History must describe persisted values; a repeated equal save must remain a no-op.

### 4. [P2] Concurrent first Growth saves can record the wrong before value

FilePath: `apps/api/src/modules/application/forecast/settings/settings.service.ts` line 1271

#### Explanation
Transactions read existing rows before the conflict-upsert at line 1364. Two first writers can both read a missing period and build `before: null`. If the first inserts 11 and the second updates it to 22, the second history says null→22 instead of 11→22. This is a source-confirmed transaction interleaving, not a live concurrency reproduction. Existing tests explicitly permit both concurrent upserts to succeed; that last-writer policy is not itself a finding.

#### Suggested Fix
Serialize the period's before-read/write/history sequence, including missing rows, while retaining approved upsert semantics. Test the history chain for simultaneous first writes.

### 5. [P2] Accepted horizons can cross the database's maximum year

FilePath: `packages/shared/src/forecast/forecast.schema.ts` line 27; `apps/api/src/modules/application/forecast/internal/forecast.mutation.shared.ts` line 172

#### Explanation
Start year 2100 is accepted independently of horizon. December 2100 plus two periods produces January 2101. Others manual propagation adds eleven months and can cross the same boundary. Database checks cap forecast/safety years at 2100 (`20260728000000_harden_forecast_database_contract/migration.sql`, lines 35 and 38). Schema acceptance and period derivation were checked; database rejection was not separately reproduced.

#### Suggested Fix
Validate the final generated period at the request/domain boundary, including Others propagation. Return a clear Indonesian validation error before work begins.

Found 3 suggestions for improvement:

## 🟡 Suggestions (Should Consider)

1. Group pagination orders by updated_at/id without a matching composite ordering index. Measure plans before adding an index; no performance failure established.
2. Others safety updates perform repeated settings/issuance/stock work per period inside a transaction. Consolidate reads where equivalent; no measured timeout established.
3. Run jobId validation is inline in the route instead of a canonical shared parameter contract; Growth duplicate-month validation is English (`Months must be unique`). Align shared-contract and Indonesian-validation SOPs.

Found 0 optional nits.

# Code Review

Found 7 urgent issues:

## 1. [P1] Group draft can overwrite another user's changes

FilePath: `apps/web/src/features/forecast/settings/components/group-workspace.tsx` line 97

The draft initializes once from version 1 (lines 49–55). After another user saves version 2 and a query refresh arrives, the old draft remains, but Save submits the refreshed `selectedGroup.version`. Backend optimistic locking accepts version 2 with old content. Temporary regression reproduced version 2 submitted alongside the version-1 draft.

### Suggested Fix
Capture the version with the draft. Refresh it only on an explicit reload or successful own save. A conflicting save must preserve the draft and show the server conflict.

## 2. [P2] Polling errors trap the run dialog

FilePath: `apps/web/src/features/forecast/components/run-dialog.tsx` line 50

`isRunning` remains true for a job without terminal status, even when `runStatus.isError` is true. Closing remains blocked (lines 95–108); no polling error/retry/dismissal is shown. Temporary regression with rejected status query reproduced the missing error state and close control.

### Suggested Fix
Distinguish transport failure from active job state. Show retry and dismiss controls without claiming the underlying job was cancelled.

## 3. [P2] Settings pagination deep links reset on mount

FilePath: `apps/web/src/features/forecast/settings/use.settings.ts` line 325; line 363

Group and history debounce effects unconditionally patch `page: 1` on mount. Opening or refreshing a URL for page 3 therefore resets the page despite unchanged filters. URL-driven input changes also need synchronization. Source-confirmed; browser was excluded by the user.

### Suggested Fix
Reset pagination only after an actual user filter change. Preserve initial URL values and handle external navigation separately.

## 4. [P2] Others search rewrites back/forward navigation

FilePath: `apps/web/src/features/forecast/others/use.others.ts` line 62; line 68

URL changes update the input, but the next effect writes the old debounced search back before the debounce catches up. Navigating from search A to search B can restore A. General FG already guards external navigation. Source-confirmed.

### Suggested Fix
Apply equivalent external-navigation suppression and synchronize URL/input/debounce without echoing stale state.

## 5. [P2] Others PDF loses monthly columns when the first item has no periods

FilePath: `apps/web/src/features/forecast/components/forecast-print.ts` line 198

Period headers derive only from `items[0]?.monthly_data`. An empty first row with populated later rows removes every monthly forecast column, while totals still contain those quantities. Temporary regression reproduced a missing February 2026 header.

### Suggested Fix
Use the selected horizon or an ordered union of period keys from all rows. Match cells by year/month.

## 6. [P2] Settings refresh discards unsaved global edits

FilePath: `apps/web/src/features/forecast/settings/components/global-settings-panel.tsx` line 142

Each changed query result unconditionally calls `form.reset`. A concurrent update or reconnect/refetch can replace an unsaved user's draft without a conflict prompt. Source-confirmed.

### Suggested Fix
Preserve dirty fields and their baseline. Offer explicit reload/conflict handling when server settings change.

## 7. [P2] General CSV failures have no handled UI state

FilePath: `apps/web/src/features/forecast/components/index.tsx` line 142

The export promise calls `.then(downloadCsv)` without a rejection handler. Network/server failures produce an unhandled rejection and no user-visible feedback. Others export already handles its error state. Source-confirmed.

### Suggested Fix
Handle rejection through the existing user error mechanism and expose pending/retry state.

Found 1 suggestion for improvement:

Replace misleading Settings safety formula text alongside the documentation corrections below. This is a product explanation defect, separate from the seven functional findings above.

## Documentation and business-flow synchronization

| Source | Drift / required correction |
| --- | --- |
| `apps/api/docs/application/forecast/percentage/README.md`, lines 31, 48–49 | Describes persisted net final and already-net M1. Current implementation persists gross demand and projects stock allocation in the read path. Document persisted versus returned quantities and the approved M1 allocation sequence. |
| `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, line 4450 | Describes stored net final; align it with the same persistence/read distinction. JSON validity alone does not verify this description or examples. |
| `apps/api/docs/application/forecast/others/README.md`, line 42 | Says need_produce considers safety reserve; current approved formula separates reserve and excludes it from production need. |
| `apps/web/src/features/forecast/settings/components/operational-settings-section.tsx`, lines 61, 75–79 | Displays `SS = Z × σ × √LT` and standard deviation language. MODEL uses MAE and `sqrt(lead_time_days / 30)`; PERCENTAGE uses average projected net demand × FG safety percentage and does not use lead time. Explain each engine separately. |
| Original FG implementation specs and August MAE-only plans | Fixed three-month history, persisted need_produce truth, disabled Percentage/MAE-only claims are historical. Label superseded sections and point to current contracts. Do not silently rewrite approved historical design records. |
| Forecast / Settings feature-context API docs | General Forecast and Settings README/frontend-integration entrypoints are missing. Consolidate current endpoint contracts, field permissions, history, concurrency, engine behavior, errors, and examples; link existing Percentage/Others/Recipe/RM docs. |

Checked intentional rules; do not change these as incidental “bug fixes”:

- PERCENTAGE engine is implemented now. Earlier configuration-only history does not describe this checkout.
- General stock allocation consumes M1 for production, then allocates surplus beginning at M1 again: explicitly approved October 5 legacy rule.
- Missing later Growth leaves existing later rows untouched; targeted Percentage run expands eligible grouping members; MB/VIAL use independent pools and ATOMIZER derives from MB.
- MODEL reruns preserve ratios, replace direct overrides, and preserve FINALIZED records. General finalize includes Others by approved design.
- Mirroring metadata does not implement Hampers mirroring; that capability is outside the current engine scope.
- FG→RM derives RM demand from actual FG issuance through recipes, not directly from FG forecast rows.
- Stored need_produce sorting versus projected current-stock results is an explicitly documented limitation, not a newly inferred requirement.
- Initializing null ACUAN requires ACUAN permission even when saving EDAR; approved field authorization, not a defect.

## Security review

Backend: permission middleware and field-specific structure/ACUAN/EDAR checks were reviewed; group transactions/version checks, parameterized SQL, finalized guards, actor-owned job status, and worker activity logging are present. Frontend: route/action gates, SSR-safe service handling, and escaped print user data were reviewed. No additional auth bypass, unsafe raw SQL, secret embedding, or print XSS finding was established in scope. At the original audit CSV formula injection remained open. Current remediation security re-review is PASS; see the security evidence linked below.

## Original audit verification

| Gate | Result |
| --- | --- |
| Shared conventions/typecheck/tests | PASS; 441 tests, 28 files |
| API conventions/architecture/typecheck | PASS; 0 convention errors/warnings; 21 architecture tests |
| API Forecast tests | PASS; 681 tests, 40 files; real isolated PostgreSQL/Redis |
| Web conventions/architecture/typecheck | PASS on rerun; 9 architecture tests. First concurrent run hit a 30-second architecture timeout; rerun passed. |
| Web logic | PASS; 835 tests, 121 files |
| Web UI | PASS; 788 tests, 109 files |
| API production build | PASS |
| Web production build | PASS |
| Added temporary regression probes | Three expected failures establish group lost update, polling-error trap, and Others PDF missing columns. Removed from the repository after execution; evidence under `/private/tmp/flamboyan-audit-repros/`. They are not included in the existing suite pass counts. |
| Growth/queue fault probes | Expected incorrect history and 3,600-second leaked lock observed. Probe teardown emitted `Connection is closed`; do not call that command a passing suite. State restoration verified separately. |
| Postman | Local collection JSON validation PASS. Postman CLI/callable plugin tools unavailable; no live collection execution or cloud operation. |
| Browser | SKIPPED: user answered no. No rendered-browser proof claimed. |
| Remote CI | NOT RUN |

Test environment guard established `flamboyan_test` and Redis DB 1, isolated from development targets. PostgreSQL and Redis were backed up before destructive test setup. Both were restored after tests/probes. `pg_restore` succeeded; the first post-restore verification queried the wrong history table and failed. Corrected verification passed: audit history rows 0, Redis keys 0. No development database changes were made. Backup: `/private/tmp/flamboyan-forecast-audit-backup-2026-10-05/` (restricted permissions).

CodeGraph `explore` was unavailable in the installed CLI; source navigation used `rg`. `RTK.md` and two referenced convention/context documents were missing; no behavior was inferred from unavailable files.

## Remediation TODO

- [x] Fix group draft version and add concurrent-edit regression.
- [x] Guard queue preflight cleanup; add failure-path tests.
- [x] Define Growth precision and accurate serialized history.
- [x] Validate generated final period year bounds.
- [x] Neutralize textual CSV formula prefixes.
- [x] Fix run polling-error recovery and export feedback.
- [x] Preserve Settings deep links, external Others search navigation, and dirty settings drafts.
- [x] Build Others PDF periods from the full report horizon.
- [x] Correct engine formula explanations and current API/Postman docs; label historical contracts.
- [x] Add current General Forecast/Settings context entrypoints.
- [x] Run fresh scoped regressions and mandatory gates after authorized remediation.

Audit artifact does not change API contracts, architecture, environment variables, or scripts. Existing print change documentation remains in the working tree. No commit, push, merge, or deployment was performed during the original audit. Remediation includes two mandatory shared prerequisite commits; consumer changes remain reviewable in the working tree.


## Remediation closure — 2026-10-05

Full execution authorized by user. All twelve original defects are implemented, independently reviewed and verified by fresh local gates. Browser declined, no remote CI, publication or deployment.

| Original finding | Resolution / regression evidence |
| --- | --- |
| CSV formula execution | Text-only neutralization before RFC4180 escaping; numeric negatives preserved; both export projections covered. |
| Queue preflight lock leak | All operations after acquisition guarded; four failure branches and foreign-token preservation covered. |
| Growth precision/history duplication | Strict shared two-decimal validation before writes; equal-value/zero/null no-ops covered. |
| Concurrent first Growth history | One transaction advisory year lock; absent-row refresh; real DB first-write history chain and existing-row CAS rollback covered. |
| Generated year boundary | Shared whole-range validation at request/domain boundaries, including twelve-month Others propagation. |
| Group draft lost update | Captured draft version and async selection/edit guards; old draft still conflicts with server version. |
| Run polling trap | Retry GET and dismiss preserve unknown job; duplicate POST blocked. |
| Settings deep-link page reset | Shared URL/debounce synchronization preserves initial page and filters. |
| Others back/forward search rewrite | External URL changes suppress stale debounce; immediate edits also covered. |
| Others PDF missing periods | Ordered unique year/month union across all rows; sparse cells matched by key. |
| Global dirty draft loss | Baseline/server-change handling and own-save callback guards preserve later edits. |
| General export failures | Explicit export mutation/error feedback, immediate dedup/pending and retry. |

Additional integrity work: Others safety reads/writes batched (9 queries for both one/twelve periods), fresh locked quantities/FINALIZED state, lifecycle deletion recheck, and CSV cap before data fetch. Growth executes eight queries for both one/twelve input months. Approved formulas, permissions and stock allocation remain intact.

[Security and quality evidence](2026-10-05-forecast-remediation-security-evidence.md), [implementation plan](../plans/2026-10-05-forecast-audit-remediation.md), [UIT](../../testing/forecast-fg-settings-remediation-fe-uit.md). Current FG/Settings API/frontend documentation and Postman descriptions synchronized against source; historical designs labeled. No migration/env/script changes required.

### Final local verification

| Gate | Result |
| --- | --- |
| Shared check/typecheck/full suite | PASS;468 tests/30 files |
| API check/typecheck/build | PASS;0 errors/warnings;21 architecture tests |
| API full suite | PASS;2610 tests/196 files; migration suite excluded as package script specifies |
| Web check/typecheck/build | PASS;0 errors/warnings;9 architecture tests |
| Web logic / UI | PASS;854 tests/122 files and803 tests/109 files |
| Workflow/parity/tooling | PASS;0 errors/warnings;75 tooling tests; scripts typecheck0 errors |
| Security scanner/evidence and independent reviews | PASS;0 blocking findings; scans actual committed/working-tree/untracked change scope |
| Local Postman JSON / changed Markdown links / diff whitespace | PASS |
| PostgreSQL/Redis restoration | PASS;pg_restore exit 0,Redis DB 1keys 0,audit actor history 0 |
| Browser / remote CI | SKIPPED user declined / NOT RUN |

Installed Bun 1.3.10 does not support the canonical API script's exclusion option and stopped before running tests. Equivalent non-migration scope ran via an explicit 196-file manifest and passed. First full run 2609/1 exposed an unrelated Supplier Sheet assertion assuming only one eligible fixture; its test-only correction preserves checking exactly one clear after all published data, independently reviewed and focused 22/0. Fresh full rerun 2610/0 is final evidence; failing/overlapping logs excluded. Production Supplier code unchanged.

Restored the fresh pre-remediation backup in `/private/tmp/flamboyan-forecast-remediation-backup-2026-10-05/` after all database tests. Development targets untouched. No new migration/env/project script. Two prerequisite shared commits are local; no push/PR/deployment.

Remaining nonblocking recommendations: measure group pagination ordering before proposing an index; canonical shared job-ID parameter extraction can be considered separately. Neither established a runtime defect in this audit. The measured Others N+1 and Indonesian duplicate-month validation suggestions were addressed.

Exact commands/log paths and corrections are in the completed implementation plan. Browser/Excel/business acceptance remain separate unverified boundaries.
