# Immutable Forecast History — Verification Ledger

Spec: `docs/superpowers/specs/2026-10-06-forecast-finalized-history-design.md`
Plan: `docs/superpowers/plans/2026-10-06-forecast-finalized-history.md`

## Authorized scope and execution

- Focus: backend scopes (T0–T7, BE portion of T10/T11). FE scopes T8/T9 are out
  of this execution request.
- Execution mode: `FULL EXECUTION` (recorded in plan Execution Context).
- Executor: `opencode` (executing-plans).
- Working branch: `feature/rm-recommendation`; default PR target `main`.
- Worktree already contains approved allocation/sidebar work. Preserve it; do
  not reset, stash or commit all files indiscriminately.
- Browser verification excluded under the user's existing preference.

## Adopted refinement (plan 2026-10-06 21:52 WIB)

- Engine `forecasts` / `rm_forecasts` rows and locked FINALIZED lifecycle state
  are authoritative persisted sources. Migration is additive only: no
  move/delete/update of existing engine rows, no parallel stock calculation.
- Archive captures finalized display results and mutable context not already
  protected (membership/status, labels, configuration/windows, derived
  outputs). Frozen stock is captured as provenance/output; it does not replace
  or mutate locked engine state.
- Legacy migration copies only provable persisted facts (identity, stored
  month/year/model/base/final/ratios, persisted Need Produce and Safety). It
  never recomputes old Need Produce/Sales History/Recommendation from today's
  master/configuration and never labels reconstructed data COMPLETE.
- Codex is FE-only and awaits the T1/T2 handoff: migration/generation
  verification, tested canonical history schemas/DTOs, and the shared-contract
  commit SHA. Backend (OpenCode) owns this handoff.

## T0 — Baseline, contract inventory and test-resource ownership

- Owner: root (foreground).
- Branch: `feature/rm-recommendation` @ `1927ba6009b6931b3c892903dee43ea288d389b9`
  (dirty tree preserved: allocation work + new spec/plan/review docs).
- Baseline evidence (from prior approved allocation work, unchanged by this
  task): 856 Forecast tests / 52 files passed; API typecheck, conventions,
  21 architecture tests and build passed. See
  `2026-10-06-forecast-allocation-fix-verification.md`.
- `git status --short` inspected: modifications limited to the allocation work
  and docs; no archive-history code exists yet.
- `git diff --check`: exit 0 (no whitespace errors).
- `bun run check:bun`: exit 0 (`Bun 1.3.14: sesuai packageManager`).
- Test environment guard: `assertCurrentTestEnvironment()` passed against
  `.env.test` (`flamboyan_test`, Redis DB `1`). Development `.env` targets
  `erp_v1` / Redis DB `0`; guard correctly rejects target collision.
- Connectivity: local PostgreSQL `flamboyan_test` and Redis DB `1` both
  reachable (PG `select 1` = 1; Redis `PING` = PONG).
- No application test process was running at T0.
- Fixture-prefix convention established: `HIST-FG-`, `HIST-RM-`, `HIST-SUP-`,
  `HIST-PO-`. Per-service tests clean only their fixture rows; the global test
  preload additionally clears archive tables child-first.

## Exclusive integration resource slot

- Owner: root (foreground); single runner, no delegated DB runner.
- Targets: local PostgreSQL `flamboyan_test`, Redis DB `1`.
- A runner exits before the next dependent runner starts; typecheck/build gates
  serialize on the host.

## Evidence ledger

| Task | Layer | Owner | Files | Verification | Status |
| --- | --- | --- | --- | --- | --- |
| T0 | baseline | root | this ledger | check:bun / test-env / diff --check | complete |
| T1 | database | root | schema.prisma, setup.ts, migration.sql, forecast-history.test.ts | prisma validate + generate; RED probe; migration test 8 pass | complete |
| T2 | shared contract | root | shared history schemas + tests; forecast/rm schema edits; BE re-export | shared 520 pass, check 0 errors, API/FE typecheck | complete (committed 18a30a1) |
| T3 | service/gate | root | history.transaction.shared.ts, history.db.shared.ts, history.transaction.test.ts | 7 pass; API/FE typecheck clean | complete |
| T4 | service/capture | root | history.capture*.shared.ts + read live entry points + capture test/fixtures | history suite 12 pass; full forecast suite 868 pass, 0 fail; API typecheck clean | core complete (provenance depth deferred) |
| T5 | service/read | root | history.read.shared.ts, history.service.ts, read routing in forecast/rm | history read 4 pass; full forecast suite 872 pass, 0 fail; API typecheck clean | core complete (FG report/PDF export parity deferred) |
| T6 | service/guards | root | history.transaction.shared.ts (`guardHistoryPeriods`), FG mutation + RM planning mutation | guards 2 pass; full forecast suite 882 pass, 0 fail | partial (run/reset/WO/visibility pending) |
| T7 | controller/routes | root | history.controller.ts, history.route.ts, forecast.route mount | history routes 8 pass; route suites 194 pass; API typecheck clean | partial (finalize integration + reviews deferred) |

## T2 — Canonical archive and Finalize contracts (fork point)

- Files created:
  `packages/shared/src/forecast/history/history-meta.schema.ts` (leaf
  scope/state/source/context union; no FG/RM imports),
  `history-payload.schema.ts` (reuses `ResponseForecastSchema` /
  `ResponseForecastRmSchema`; legacy FG/RM variants; provenance with identity,
  raw forecast, stock snapshot, sales periods, recipe lines, per-FG RM
  contributions, PO detail, WO state; `isForecastArchivePayloadCompatible`),
  `history.schema.ts` (Request/Query/Param/Response + stored-row union with
  kind/scope refinement), and `history.schema.test.ts`.
- Files modified: `forecast.schema.ts` (optional `history` metadata on
  `ResponseForecastSchema`, `ResponseForecastListSchema`,
  `ResponseForecastCountSchema`), `rm-forecast.schema.ts` (optional `history` +
  canonical `ResponseForecastRmListSchema` + `history` on count).
- BE re-export: `apps/api/src/modules/application/forecast/history/history.schema.ts`.
- Verification: `packages/shared` history+forecast+rm tests → 125 pass;
  full shared suite → **520 pass, 0 fail**; `bun run check` → 0 errors;
  API `tsc --noEmit` → 0; web `tsc --noEmit` → 0.
- Contract commit SHA: **`18a30a1c22b9b048381eafab95b2da4e7907621f`** (shared
  contract + DB prerequisite). Codex FE T8/T9 may start from this SHA.

## T3 — Period serialization and finalized authority

- Files: `history.transaction.shared.ts` (`HistoryPeriodKey`, `sortHistoryKeys`,
  `acquireHistoryGates`, `assertHistoryWritable`, `withHistoryTransaction`),
  `history.db.shared.ts`, `history.transaction.test.ts`.
- Gate uses a typed `forecastPeriodGate.upsert` (not raw `$executeRaw`): under
  Prisma 7 + `@prisma/adapter-pg`, a raw-query serialization failure surfaces
  as `P2010` + driver `40001`, while the client operation maps to `P2034`.
  `isSerializationFailure` accepts `P2034` and the Postgres `40001` /
  "could not serialize access" driver message, retries up to 3 times, then
  throws `FORECAST_CAPTURE_CONFLICT`.
- Verification (fresh): `bun test --serial src/test/forecast/history/history.transaction.test.ts`
  → **7 pass, 0 fail**. Covers: gate without engine rows, two concurrent
  finalizes → one header, reversed multi-period no deadlock, legacy collision
  rejection, non-serialization error propagates + gate rollback, revision bump.
- API + web typecheck clean after the change.

## T4 — Capture full FG/RM results and provenance atomically

- Files: `history.capture.shared.ts` (`CaptureHistoryRow`, `finalizeHistory`,
  `toInputJson`, `readCapturedSettings`, `markAnchorFinalized`),
  `history.capture-fg.shared.ts`, `history.capture-rm.shared.ts`; live entry
  points `getForecastLive`/`getForecastDetailLive`/`getForecastRmLive`/
  `getForecastRmDetailLive` added with temporary back-compat aliases;
  `history.capture.test.ts` + `history.fixtures.ts`.
- Verification (fresh): `src/test/forecast/history/` → **12 pass, 0 fail**;
  full `src/test/forecast/` → **868 pass, 0 fail, 4510 assertions, 54 files**;
  API typecheck clean.
- Coordinator runs inside the T3 Serializable gate, reuses the live list
  calculation under one snapshot (no second calculation), validates payload and
  provenance with canonical Zod schemas at the JSON boundary, and marks only
  existing anchor engine rows FINALIZED (never fabricates RMForecast rows).
- **Deferred (visible gaps, to be completed in T10/T5):** per-PO detail, recipe
  line and per-FG RM contribution provenance are not yet populated; the deep
  BOM/supplier/reversal fixture matrix and the concurrent-source-snapshot
  barrier test are not yet written. The empty-scope guard is implemented but
  not asserted by a deterministic shared-DB test because archive membership is
  scope-global.

## T5 — Snapshot-only read, search, membership, legacy and export paths

- Files: `history.read.shared.ts` (`findHistoryHeader`, `findScopeHeaders`,
  `parseHistoryContext`, `listArchiveRows`, `readArchiveRow`, `mapStoredRow`,
  `readForecastListFromHistory`, `readRmListFromHistory`,
  `readForecastDetailFromHistory`, `readRmDetailFromHistory`),
  `history.service.ts` (`index`, `detail`, `period`, `rows`, `row`, `exportCsv`).
- Routing: public `getForecast`/`getForecastDetail`/`getForecastRm`/
  `getForecastRmDetail` now resolve the period header first. COMPLETE serves
  captured rows + context; LEGACY returns `items: []` + LEGACY context (list) or
  `FORECAST_HISTORY_INCOMPLETE`/409 (detail); absent falls through to the
  `*Live` calculation. Live responses now carry an explicit `LIVE` context.
- Verification (fresh): `history.read.test.ts` → **4 pass** (rename/status/
  soft-delete/forecast-edit immutability, captured-slug detail, later-period
  live change, legacy incomplete). Full `src/test/forecast/` → **872 pass,
  0 fail**. Two pre-existing constant-call-count assertions were updated from
  9→10 and 1→2 to account for the one added history-header lookup (invariant —
  constant calls for one or many rows — preserved, not weakened).
- Deferred: FG report column-mapper/PDF export parity; supplier/BOM/PO/WO
  mutation matrix (T10).

## T7 — Controllers, routes, Finalize compatibility and permissions

- Files: `history.controller.ts`, `history.route.ts`; mounted
  `forecastRoute.route("/history", historyRoute)` before `/:fg_slug`.
- Endpoints: `GET /history`, `/history/period`, `/history/:archive_id`,
  `/:archive_id/rows`, `/:archive_id/rows/:entity_key`, `/:archive_id/export`.
  Every route uses `requireAnyPerm("forecast:read","forecast:rm:read")`,
  explicit `validate()`, and server-side scope authorization
  (`allowedScopes` from `hasPerm`); cross-scope archive IDs return 403.
- Verification (fresh): `history.routes.test.ts` → **8 pass** (401, 403,
  scope-filtered index, cross-scope denial, RM rows, period context, CSV BOM,
  invalid scope). Combined route suites `forecast.routes` + `rm-forecast.routes`
  + history → **194 pass, 0 fail**.
- **Deferred:** finalize routes still use the legacy `finalizeForecastPeriod`
  path (65 existing references); wiring them to `finalizeHistory` and its
  horizon/po_months defaults plus `logActivity` is not yet done. BE security
  review and code review for the history surface are not yet run.

## T6 — Guard all period writers and delayed workers (partial)

- Helper: `guardHistoryPeriods(tx, keys)` = `acquireHistoryGates` then
  `assertHistoryWritable` — called at the start of an existing mutation
  transaction, before its row locks.
- Wired into: FG `updateManualForecast` and `updateSafetyRatio` (scope from the
  FG's `is_others`), and RM `savePlanningOverride`, `resetPlanningOverride`,
  `setPlanningVisibility` (scope RM).
- Verification (fresh): `history.guards.test.ts` → **2 pass** — RM override and
  reset rejected with `FORECAST_PERIOD_FINALIZED` after finalize (no override
  row written); FG Others manual adjust rejected even though the anchor had no
  engine row. Full `src/test/forecast/` → **882 pass, 0 fail**.
- **Deferred:** run/reset/delete paths, `setPlanningHorizon`/WO mutations,
  multi-period Others propagation target-set guarding, and the queued-run race
  test. `updateOthersSafetyPercentage` (no target period in its request) is not
  yet guarded.

## T1 — Archive storage, period gate and truthful legacy migration

- Files: `apps/api/prisma/schema.prisma` (+`ForecastArchive`,
  `ForecastArchiveRow`, `ForecastPeriodGate`), `apps/api/src/test/setup.ts`
  (child-first archive cleanup in `resetDatabase`),
  `apps/api/prisma/migrations/20261006140000_forecast_history/migration.sql`,
  `apps/api/src/test/migration/forecast-history.test.ts`.
- `bunx prisma validate`: valid. `bunx prisma generate`: generated client v7.9.1.
- RED evidence: scratch-schema probe shows `forecast_archives` = `null` before
  applying the migration SQL, then `forecast_archives` after — the migration
  contract test fails without the migration.
- GREEN evidence: `bun test --serial --timeout 60000
  src/test/migration/forecast-history.test.ts` → **8 pass, 0 fail, 35 assertions**.
- Legacy migration is additive: it only INSERTs archives/rows derived from
  existing FINALIZED `forecasts`/`rm_forecasts` (DRAFT/ADJUSTED excluded,
  RM Others preserved untouched); it never deletes, moves or recomputes engine
  rows. Unknown stock/history/windows/BOM/supplier/PO/WO context stays null;
  `classification_basis = CURRENT_MASTER_AT_MIGRATION` is explicit.
- Master-independent retention verified: renaming/deleting a `finish_goods` row
  after migration leaves captured values intact (no cascading FK).
- Migration applied to the development database: **not** applied (test targets
  only). `resetDatabase()` clears rows → headers → gates before engine cleanup.

## Completion continuation — Codex, 23:35 WIB

User authorized remaining BE+FE implementation in FULL mode. Current base e83e9c77. Root owns exclusive flamboyan_test / Redis 1 integration slot; no active Bun test process observed. Validated PostgreSQL 18 custom backup `/private/tmp/forecast-history-test-backup.dump`, TOC readable. Dev database untouched. Workers may prepare tests but cannot run DB suites. First runner: history export/provenance/contract RED tests; root records process and restores backup after exit.

## Completion verification — 2026-10-07

Latest completion scope supersedes the historical FE-only handoff above. Codex owns remaining BE+FE work under the user’s finish instruction; historical deferred notes describe earlier checkpoints, not the final state.

- Finalize HTTP FG General/Others/RM now publishes immutable history and returns canonical context. Engine transition count remains backward compatible. Horizon and PO windows are validated and retained.
- All period-specific manual, reset/delete, WO and delayed run writes acquire sorted gates. Mixed runs retain archived months and persist only live months without shifting projection indices. Global master maintenance remains available for later anchors; RM Others stays outside regular RM archive scope.
- Capture now records persisted engine facts, per-period BOM inputs/contributions, preferred active supplier parameters, and exact PO ordered/cancelled/net receipt/missing inputs. Missing engine rows stay absent. FG monthly-cell and RM entity caps are 50,000; oversized capture rolls back.
- Original CSV endpoints use captured report mappers, filters, selections and horizons; COMPLETE detail returns canonical history context. Corrupt payload/context returns FORECAST_HISTORY_UNAVAILABLE. General live detail retains its existing General-only contract; archived Others is resolved by captured membership.
- RED evidence: export/provenance/contract 7 fail; Finalize HTTP 3 fail; integrity 6 fail; mixed-run/cap 3 fail. Focused checkpoint: 388 pass, 0 fail.
- Shared check passed; initial full shared suite 521 pass. API check passed: 0 convention errors/warnings, 21 architecture tests. API 4GB typecheck passed before final cap/mixed-run additions; final rerun pending.
- FE check passed; full FE logic 967 pass. UI and builds pending. Root workflow/parity clean after documenting the existing FE-only forecast/lib cache helper; scripts 79 pass and script typecheck passed.
- First full API suite: 2803 pass, 2 test-fixture failures. Fixtures corrected with nonempty captured-material CSV assertions and malformed known provenance source; broad rerun pending.
- Every DB runner uses exclusive flamboyan_test / Redis 1; root restores validated PostgreSQL backup after exit. Development erp_v1 / Redis 0 untouched.

Final gates and reviewed commit range will be recorded below after completion. Browser remains excluded; no remote CI or deployment claim.

## Final local results — 2026-10-07

- Shared: check 0 errors/warnings; 521 tests pass.
- API: conventions 0 errors/warnings; architecture 21 tests pass; 4GB typecheck and production build exit 0. Full suite **2,810 pass, 0 fail, 8,751 assertions, 222 files**. Final capture limits, corruption, exact allocation/BOM988 example, receipt/reversal57 example, mixed-run index retention, direct WO guards and deterministic manual→capture barrier all included.
- Migration suite **95 pass, 3 skip, 0 fail, 288 assertions, 9 files**. Three pre-existing optional measured purchase-planner tests are skipped by their normal runner configuration; all eight history migration tests pass. First migration invocation exposed hardcoded local username guards in unrelated purchase tests; corrected to configured nonempty local account/default port plus shared database-only test-environment guard, retaining exact local/CI target allowlists. Migration rerun passes.
- Web: check/conventions/typecheck and architecture exit 0; logic **967 pass / 142 files**; UI **852 pass / 115 files**; production build exit 0. Browser verification excluded.
- Root: workflow 0 errors; parity 0 errors/warnings; scripts **79 pass, 0 fail**; scripts typecheck exit 0; diff --check clean.
- BE code/security review PASS: 2026-10-07-forecast-history-security-evidence.md. Exported security-quality scanner and evidence validator inspected actual dirty/untracked source relative to base e83e9c77119a62ee55d63ae3157307bb4f03c9b4: 57 paths, zero source findings, zero evidence errors. This is a worktree scan, not a committed-range claim. The delivery commit-range gate remains conditional on commit authorization.
- Every database runner exited; validated backup restored after final API and migration runs. Exclusive database lease released. PostgreSQL development/production and Redis 0 untouched. Test Redis 1 is ephemeral; no Redis baseline restore claim.
- Implementation and local verification complete. No commit, push, remote CI, browser or deployment requested/claimed. Development/production migration not applied by this continuation.

## Authorized local commit — 2026-10-07

User requested commit all uncommitted changes. Implementation commit: `e81bc2ac13b5caa0ea6b29c704346d9e542475f9`. Base: `e83e9c77119a62ee55d63ae3157307bb4f03c9b4`. All 56 changed files committed. Pre-commit parity and affected package checks/build passed; conventional commit hook passed. Fresh `bun run check:security -- --base e83e9c77119a62ee55d63ae3157307bb4f03c9b4 --head e81bc2ac13b5caa0ea6b29c704346d9e542475f9` returned PASS (56 files, one backend security scope). The documentation receipt commit contains only plan/evidence updates and is checked against the same base after commit. Push/PR/deployment remain unrequested.
