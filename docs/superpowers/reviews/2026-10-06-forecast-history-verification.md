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
| T2 | shared contract | root | shared history schemas + tests; forecast/rm schema edits; BE re-export | shared 520 pass, check 0 errors, API/FE typecheck | complete (pending commit) |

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
- Contract commit SHA: **PENDING user authorization** (plan states commits are
  not authorized by the plan alone). Codex FE T8/T9 is blocked on this SHA.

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
