# Immutable Forecast History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` or `executing-plans` after execution mode and executor are selected. Implement tasks with checkbox tracking; do not restart approved design.

**Goal:** Finalized FG/regular-RM periods retain their complete historical results and context across later master, configuration and source-data changes.

**Architecture:** Capture immutable, typed result/provenance rows under a period header. Complete archives become the source of list/detail/export responses; a dedicated archive reader handles incomplete legacy records. Serialize period writes with a persistent transaction gate, independently of whether engine rows exist.

**Tech Stack:** Bun 1.3.14, Hono, Prisma/PostgreSQL, Redis/BullMQ, canonical Zod contracts in `@erp/shared`, TanStack Start/Query, React.

---

## Execution Context

- Execution mode: `FULL EXECUTION`
- Executor: `opencode` (executing-plans)
- Initial frontend executor: `Codex`, `FULL EXECUTION`, FE-only authorization. Historical boundary superseded by user `Selesaikan aja` on 2026-10-06 23:32 WIB: Codex now completes BE + FE integration on this branch.
- Initial FE readiness check (historical; T1/T2 handoff and T8/T9 now delivered): At the Codex readiness check, `packages/shared/src/forecast/history/`, the API history module, and Prisma `ForecastArchive` / `ForecastPeriodGate` models were absent. No FE archive implementation started against invented local contracts.
- Required FE handoff: database migration/generation verification, tested canonical history schemas/DTOs and actual shared-contract commit SHA. Once these exist, FE can proceed with contract fixtures without waiting for completed BE endpoints or a running API.
- Spec: `docs/superpowers/specs/2026-10-06-forecast-finalized-history-design.md`
- Spec approved: user `continue`, 2026-10-06 21:32 WIB.
- Working branch: `feature/rm-recommendation`; default PR target `main`.
- Worktree: current checkout already contains approved allocation/sidebar work. Preserve it; do not reset, stash or commit all files indiscriminately.
- No implementation, migration, deployment, commit or push authorized by this planning artifact alone. Existing application verification is baseline evidence, not proof of the new archive feature.
- Browser verification remains excluded by the user's existing preference; report that limit.
- Scope: FG General, FG Others, regular Master RM and FFO/FP Import/FP Local. No new RM Others archive, reopen/version replacement, master lifecycle enum or purchasing workflow.

## Context and baseline

Read `AGENTS.md`, root `CLAUDE.md`, `.claude/CLAUDE.md`, `docs/ai-development-flow.md`, `docs/product-context.md`, `docs/conventions/testing-policy.md`, and `.agents/prompt-execution.md` at execution handoff. The approved spec is the source for business semantics.

Known baseline on current application changes: 856 Forecast tests / 52 files passed; API typecheck, conventions, 21 architecture tests and build passed. Earlier unchanged sidebar scope: 42 tests, web check/typecheck/build passed. Evidence: `docs/superpowers/reviews/2026-10-06-forecast-allocation-fix-verification.md`.

Context references inspected:

- `apps/api/src/modules/application/forecast/internal/forecast.mutation.shared.ts`: current finalize only updates existing monthly rows.
- `apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts`: live status, history window and stock reads.
- `apps/api/src/modules/application/forecast/rm/internal/rm-planning.read.shared.ts`: live RM planning overlay.
- `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts`: shared FG/BOM projection.
- `apps/api/src/modules/application/forecast/rm/internal/rm-planning.snapshot.shared.ts`: transaction-consistent live read precedent, not durable history.
- `apps/api/src/modules/application/purchase/po/po.service.ts`: adjacent persisted document/snapshot service reference.
- `apps/web/src/features/forecast/settings/settings.service.ts`, `settings.queries.ts`, `use.settings.ts`, `components/history-panel.tsx`: frontend service/query/history reference.

`docs/conventions/reference-features.md` and `docs/conventions/gotchas.md` are absent. Use the explicit neighbors above; do not create unrelated convention files. Critical gotchas: stored FG `final_forecast` is gross; allocate stock once; preserve zero overrides; no current-master fallback for historical facts; archive membership must not join live status; no test DB/Redis sharing.

## Dependency graph and ownership

```text
T0 baseline and test lease
  -> T1 database/migration and legacy preservation
  -> T2 canonical contracts + prerequisite commit
       -> BE: T3 transaction gates -> T4 capture -> T5 historical reads
               -> T6 write guards -> T7 routes/finalize integration
       -> FE: T8 transport/query -> T9 archive UI and frozen rendering
  -> T10 cross-track regressions
  -> T11 reviews, documentation and delivery gates
```

Database migration/generation and the shared-contract handoff finish before either consumer track. FE can start T8/T9 against approved contract fixtures without waiting for BE completion or a running API. No two writers edit the same file. Root owns shared schemas, evidence, migrations, registration, lock ordering and integration. Backend owner owns `apps/api`; frontend owner owns `apps/web` after the fork. Reviewer is read-only. Every task below lists its file boundary and required skills.

All shared PostgreSQL/Redis runs have one controller/owner. Record target, command, process/session, backup and restoration in `docs/superpowers/reviews/2026-10-06-forecast-history-verification.md`. Host-local test pair was `flamboyan_test` / Redis `1`; revalidate against current `.env.test` and development targets before writes. Never print URLs/passwords. A runner exits and backup is restored before the next dependent runner starts. Typecheck/build gates serialize on the host.

## Locked implementation decisions

### User refinement — 2026-10-06 21:52 WIB

- Preserve existing engine forecast records and locked historical SO as authoritative persisted sources. Do not move/delete these records or introduce a second stock calculation merely to support archives.
- Archive finalized display results and mutable context not already protected: captured membership/status, labels, configuration/windows, and derived outputs needed for stable historical rendering. Frozen stock may be included as captured provenance/output; this does not replace SO ownership or imply locked SO is mutable.
- Legacy migration must copy only provable persisted facts. Do not recompute old Need Produce, Sales History or Recommendation using today's master/configuration, and do not label reconstructed data complete.
- At this refinement Codex was FE-only; latest completion authorization now includes BE + FE. Engine/SO preservation remains unchanged.

1. Archive key: `(scope, year, month)`, scope `FG_GENERAL | FG_OTHERS | RM`. Full selected horizon belongs to that archive, not to later anchors.
2. RM finalize captures all regular RMs, all supplier groups, hidden rows and unresolved supplier rows, regardless of pagination/search/group selection. It never invents RMForecast rows for FG_BOM mode.
3. FG scopes are independent; General no longer silently finalizes Others. RM Others behavior is not folded into regular-RM history.
4. Save all displayed values and captured inputs. Complete reads never recompute. RM capture records actual current FG/BOM input under its own transaction; it does not silently adopt a differently timed FG archive or require FG to be finalized first.
5. Archive metadata overrides current settings in FE. Stored horizon is authoritative; URL display settings cannot extend/recalculate it.
6. No master FK may cascade into archive records. Entity IDs, slugs and labels are values, not live relations.
7. Legacy preservation copies only existing persisted finalized numbers/parameters, marks unknown context unavailable, and makes inferred scope classification explicit. It does not reconstruct old results from current BOM/stock/settings.
8. Source writes to later anchor periods remain allowed. Master edits are not blocked; archived results cannot observe them.
9. Duplicate finalize with the same requested capture horizon returns the existing archive. Compare saved request semantics, not today's changed settings. Different horizon returns `FORECAST_PERIOD_FINALIZED`/409.
10. No partial publication. Reject over-limit or invalid data before publishing; never silently truncate. Use the existing 50,000 monthly-row FG export cap and 50,000 RM entity cap; size-limit failures leave status and archive unchanged.

## File boundaries

New production modules:

| File | Responsibility |
| --- | --- |
| `packages/shared/src/forecast/history/history-meta.schema.ts` | Leaf archive scope/context/status types; no imports from existing FG/RM response schemas |
| `packages/shared/src/forecast/history/history.schema.ts` | Request/response/query/param pairs and complete/legacy row unions |
| `packages/shared/src/forecast/history/history-payload.schema.ts` | Typed stored FG/RM payload and calculation provenance; reuses existing FG/RM DTO schemas |
| `apps/api/src/modules/application/forecast/history/history.schema.ts` | Shared-contract re-export only |
| `apps/api/src/modules/application/forecast/history/history.db.shared.ts` | Prisma delegate capabilities needed by archive readers |
| `apps/api/src/modules/application/forecast/history/history.transaction.shared.ts` | Sorted period-gate acquisition, bounded serialization retries, finalized guard |
| `apps/api/src/modules/application/forecast/history/history.capture.shared.ts` | Capture coordinator and header/row publication |
| `apps/api/src/modules/application/forecast/history/history.capture-fg.shared.ts` | Complete General/Others dataset and provenance |
| `apps/api/src/modules/application/forecast/history/history.capture-rm.shared.ts` | Complete regular-RM dataset, BOM/PO/WO provenance |
| `apps/api/src/modules/application/forecast/history/history.read.shared.ts` | Snapshot-only list/detail/context/filter/pagination |
| `apps/api/src/modules/application/forecast/history/history.service.ts` | Prisma entry points for index, period, rows and exports |
| `apps/api/src/modules/application/forecast/history/history.controller.ts` | HTTP adapters and standard response/error mapping |
| `apps/api/src/modules/application/forecast/history/history.route.ts` | Explicit validation and per-scope permissions |
| `apps/web/src/features/forecast/history/history.service.ts` | SSR-safe apiFetch transport |
| `apps/web/src/features/forecast/history/history.queries.ts` | One queryOptions/key factory |
| `apps/web/src/features/forecast/history/use.history.ts` | Query/invalidation hooks |
| `apps/web/src/features/forecast/history/history-context.ts` | Pure selection of captured vs live render context |
| `apps/web/src/features/forecast/history/components/index.tsx` | Archive period index and selected archive renderer |
| `apps/web/src/features/forecast/history/components/history-banner.tsx` | Frozen period/provenance display |
| `apps/web/src/features/forecast/history/components/legacy-history-table.tsx` | Sparse legacy facts, never invented zeros |
| `apps/web/src/app/(application)/forecast/history.tsx` | Thin permission-guarded archive route |

Keep capture/read/controller units bounded. Extract functions from large existing read files only when needed to expose a live-only entry point; no general forecasting rewrite.

### T0 — Baseline, contract inventory and test-resource ownership

**Owner:** root. **Files:** create `docs/superpowers/reviews/2026-10-06-forecast-history-verification.md`; read current Forecast/RM schemas and approved spec. **REQUIRED SKILL:** `feature-context-load`, `verification-before-completion`, `backend-testing`. **Verification:** root `bun run check:bun`, `git status --short`, `git diff --check`; inspect existing gate logs against current diff.

- [x] Record current HEAD, dirty paths, selected execution mode/executor and approved scope in evidence.
- [x] Validate test targets with `assertCurrentTestEnvironment()` from `apps/api/src/test/test-environment.ts`, process ownership and backup availability before any DB command.
- [x] Establish a fixture-prefix convention `HIST-FG-`, `HIST-RM-`, `HIST-SUP-`, `HIST-PO-`. Every new service test cleans only its fixture rows; global test preload additionally clears archive tables in child-first order.
- [x] Record baseline evidence separately from future archive results. If code changed since the 856-test result, rerun the affected baseline before proceeding.

### T1 — Archive storage, period gate and truthful legacy migration

**Owner:** database/root. **Files:** modify `apps/api/prisma/schema.prisma`, `apps/api/src/test/setup.ts`; create `apps/api/prisma/migrations/20261006140000_forecast_history/migration.sql`, `apps/api/src/test/migration/forecast-history.test.ts`. **REQUIRED SKILL:** `backend-database`, `backend-type-safety`, `backend-testing`. **Verification:** from `apps/api`, `bunx prisma validate`, `bunx prisma generate`, and guarded `bun test --serial --timeout 60000 src/test/migration/forecast-history.test.ts` against the migration test database; restore backup after exit.

- [x] RED: migration test creates representative legacy Forecast/RMForecast finalized rows and one DRAFT, applies the migration in the isolated migration DB, asserts header uniqueness, master-independent retention and no fake stock/history fields.
- [x] Add these Prisma models (scope strings have SQL CHECK constraints, avoiding a new domain lifecycle enum):

```prisma
model ForecastArchive {
  id                  String   @id @default(uuid()) @db.VarChar(36)
  scope               String   @db.VarChar(16)
  year                Int      @db.SmallInt
  month               Int      @db.SmallInt
  completeness        String   @db.VarChar(20)
  horizon             Int?     @db.SmallInt
  po_months           Int?     @db.SmallInt
  schema_version      Int
  calculation_version String?  @db.VarChar(50)
  context             Json
  finalized_at        DateTime?
  finalized_by        String?  @db.VarChar(100)
  created_at          DateTime @default(now())
  rows                ForecastArchiveRow[]
  @@unique([scope, year, month])
  @@index([year, month, scope])
  @@map("forecast_archives")
}

model ForecastArchiveRow {
  id             String @id @default(uuid()) @db.VarChar(36)
  archive_id     String @db.VarChar(36)
  entity_key     String @db.VarChar(36)
  captured_slug  String? @db.VarChar(255)
  captured_code  String? @db.VarChar(100)
  captured_name  String? @db.VarChar(255)
  supplier_group String? @db.VarChar(16)
  hidden         Boolean @default(false)
  ordinal        Int
  need_quantity  Decimal? @db.Decimal(24, 6)
  payload        Json
  provenance     Json
  archive        ForecastArchive @relation(fields: [archive_id], references: [id], onDelete: Cascade)
  @@unique([archive_id, entity_key])
  @@unique([archive_id, captured_slug])
  @@index([archive_id, ordinal])
  @@index([archive_id, supplier_group, hidden, ordinal])
  @@index([archive_id, captured_code, entity_key])
  @@index([archive_id, need_quantity, entity_key])
  @@map("forecast_archive_rows")
}

model ForecastPeriodGate {
  scope    String @db.VarChar(16)
  year     Int @db.SmallInt
  month    Int @db.SmallInt
  revision BigInt @default(0)
  @@id([scope, year, month])
  @@map("forecast_period_gates")
}
```

- [x] SQL checks: scope in three allowed strings; completeness in `COMPLETE`, `LEGACY_INCOMPLETE`; years 2000–2100; month 1–12; non-null horizon/po_months in 1–12. COMPLETE requires non-null horizon, finalized_at/by, calculation_version and schema_version 1. LEGACY uses schema_version 0 and permits unknown capture fields. Add CHECKs for row group and nonnegative ordinal.
- [x] Preserve legacy raw finalized values in archive rows during migration, excluding DRAFT/ADJUSTED. Do not recompute `final_forecast` (old persisted semantics can differ), manufacture names/status/history, or label `updated_at` as a proven finalization time. `entity_key`, stored month/year/model/base/final/ratios/Need Produce and persisted Safety fields are known facts.
- [x] Set legacy context `classification_basis: "CURRENT_MASTER_AT_MIGRATION"` when current `is_others` is required to split FG scopes. Captured identity labels and unknown historic stock/history/BOM/windows remain null. This registration freezes available evidence; it is not a historical reconstruction. Regular RM legacy rows only; preserve existing RM Others records untouched.
- [x] Migration test deletes/changes a master after migration and confirms archived values remain. A scope containing old finalized rows is registered incomplete and cannot be silently recaptured as COMPLETE.
- [x] Update `resetDatabase()` to delete archive rows, headers and gates before master/forecast cleanup. Record generated client/migration evidence. Never apply migration to development or production as a test.

### T2 — Canonical archive and Finalize contracts; commit fork point

**Owner:** shared/root. **Files:** create three shared history schema files and `history.schema.test.ts`; modify `packages/shared/src/forecast/forecast.schema.ts`, `packages/shared/src/forecast/rm/rm-forecast.schema.ts`; create BE `history.schema.ts`. **REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `frontend-type-safety`, `backend-testing`. **Verification:** from `packages/shared`, `bun test src/forecast/history/history.schema.test.ts src/forecast/forecast.schema.test.ts src/forecast/rm/` then `bun run check`.

- [x] RED: strict numbers/booleans, invalid scope, year boundary, inconsistent payload kind/scope, missing COMPLETE context, malformed provenance, valid zero override and unknown legacy fields. Existing live responses must still parse.
- [x] Define these names exactly; infer DTOs from schemas, never mirror in FE:

```ts
type ForecastArchiveScopeDTO = "FG_GENERAL" | "FG_OTHERS" | "RM";
type ForecastHistoryStateDTO = "LIVE" | "COMPLETE" | "LEGACY_INCOMPLETE";
// RequestForecastHistorySchema/DTO: scope, month, year, horizon, optional po_months.
// QueryForecastHistorySchema/DTO: optional scope/year/month/search/group/visibility,
//   sortBy(code|need_produce), sortOrder, page, take, export_mode and export_columns.
// ParamForecastHistorySchema/DTO: archive_id UUID, optional entity_key UUID.
// ResponseForecastHistorySchema/DTO: state-discriminated period context.
// ResponseForecastHistoryListSchema/DTO: index items,total,page,take,query.
// ResponseForecastHistoryRowsSchema/DTO: context,typed rows,total,page,take,query.
// ForecastArchivePayloadSchema/DTO: FG | RM | LEGACY_FG | LEGACY_RM.
```

- [x] COMPLETE context requires archive ID, scope, selected periods/horizon, source (`FG_MODEL`, `FG_PERCENTAGE`, `FG_MIXED`, `FG_BOM`, `RM_ENGINE`), captured global settings, saved growth values, finalized timestamp/actor and schema/calculation version. LEGACY context exposes nullable unknowns plus classification basis; LIVE contains no invented archive ID.
- [x] Store complete FG/RM row payloads using current ResponseForecast/ResponseForecastRm schemas without recursively embedding archive context. Provenance schemas name immutable identity, raw forecast rows, selected stock snapshots, settings/row parameters, sales periods/values, recipe lines and per-FG RM contributions, PO details and WO state. Unknown numeric facts in legacy are null; separate `stored_final_forecast` from derived operational demand.
- [x] Add optional `history` metadata to existing FG/RM responses/lists; put the metadata schema in the leaf file to prevent runtime import cycles. Add the missing canonical RM list response schema instead of a frontend-local list shape.
- [x] Finalize retains existing month/year routes, accepts `horizon` (default 4 for old callers) and RM `po_months` (default 3). Responses retain `count` and add archive metadata. Scope is bound by each existing route; clients cannot escalate scope via JSON.
- [x] Add explicit legacy rows endpoint contract. Existing list responses for incomplete periods return `items: []` plus LEGACY context and archive link; existing detail/export return `FORECAST_HISTORY_INCOMPLETE`/409 rather than fabricated full DTOs. The dedicated archive page/exports display actual sparse legacy facts.
- [x] GREEN shared tests; verify API/FE baseline typechecks. Commit only tested database/shared/re-export prerequisite files after required checks. Record actual contract commit SHA before dispatching either consumer track; no empty commit or placeholder SHA.
  - Contract commit: `18a30a1c22b9b048381eafab95b2da4e7907621f` (T1 migration + T2 shared contract + BE re-export + tests + plan/spec/ledger). FE handoff ready.

### T3 — Period serialization and finalized authority

**Owner:** backend. **Files:** create `history.transaction.shared.ts`, `history.db.shared.ts`; create `apps/api/src/test/forecast/history/history.transaction.test.ts`. **REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`. **Verification:** guarded `bun test --serial --timeout 60000 src/test/forecast/history/history.transaction.test.ts`.

- [x] RED: writer queued behind finalize must observe the archive or retry; two finalize calls produce one header; gate exists even without Forecast/RMForecast rows; reversed multi-period input does not deadlock.
- [x] Export `HistoryPeriodKey`, `withHistoryTransaction(db, keys, work)` and `assertHistoryWritable(tx, keys)`. Keys are deduplicated and sorted by scope/year/month before acquiring any existing FG/RM locks. Use a Serializable transaction and this write-based gate operation for each key:

```ts
await tx.$executeRaw`
  INSERT INTO forecast_period_gates (scope, year, month, revision)
  VALUES (${key.scope}, ${key.year}, ${key.month}, 1)
  ON CONFLICT (scope, year, month)
  DO UPDATE SET revision = forecast_period_gates.revision + 1
`;
```

- [x] Retry the entire transaction callback, including source reads, on Prisma P2034 only, maximum three attempts; then throw `ConflictError("Data berubah bersamaan, silakan ulangi", "FORECAST_CAPTURE_CONFLICT")`. Do not retry arbitrary validation/storage errors. Keep external side effects/activity logs outside retry callbacks.
- [x] The write gate intentionally prevents stale Serializable snapshots after a lock wait. Do not replace it with only an advisory-lock SELECT followed by an old repeatable-read snapshot. Header uniqueness is defense-in-depth, not the complete writer guard.
- [x] `assertHistoryWritable` rejects any matching complete/legacy header with `ConflictError("Periode sudah difinalisasi", "FORECAST_PERIOD_FINALIZED")`. Existing legacy row guards remain until all paths are adapted.
- [x] Existing run callbacks acquire period gates before their FG/group/RM row locks. Functions that already own a transaction receive its client; never nest service-created transactions. Verify retry tests using real PostgreSQL barriers, not sleeps or Prisma mocks.

### T4 — Capture full FG/RM results and provenance atomically

**Owner:** backend. **Files:** create three `history.capture*.shared.ts` files; modify `internal/forecast.read.shared.ts`, `internal/forecast.db.shared.ts`, `rm/internal/rm-forecast.read.shared.ts`, `rm/internal/rm-forecast.db.shared.ts`, `recipe/recipe-bom.shared.ts`, `rm/internal/rm-planning.source.shared.ts`; create `apps/api/src/test/forecast/history/history.capture.test.ts` and `history.fixtures.ts`. **REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`. **Verification:** guarded `bun test --serial --timeout 60000 src/test/forecast/history/history.capture.test.ts`.

- [x] RED fixture assertions: FG example stock2500/gross[500,200,300,500,1500], BOM2 gives RM need1000; Safety18/stock30 gives recommendation988. Include two FGs sharing RM, all three supplier groups, hidden/unresolved rows, PO receipts/reversals, WO, Others FG, and more rows than requested page size. (Delivered across capture, immutability, provenance and mixed-run tests: scope/pagination, all groups/hidden/unresolved, PO receipt/reversal, WO and exact arithmetic.)
- [x] Expose `getForecastLive`, `getForecastDetailLive`, `getForecastRmLive`, `getForecastRmDetailLive` as the current calculations with no archive routing. Existing public helpers become selectors in T5. Capture calls only live helpers with the same transaction client.
- [x] Export `captureForecastArchive(tx, request, actorEmail)` and `captureRmArchive(tx, request, actorEmail)`, each returning validated header/row data for publication. Enumerate full scope in stable batches under one transaction snapshot, stripping caller search/page/group/visibility selection. RM forces all visibility and regular RMs; General excludes Others. (Implemented as `captureForecastRows`/`captureRmRows` returning validated row data; header publication lives in the `finalizeHistory` coordinator.)
- [x] Reuse FG/BOM projection and Decimal aggregation; return their actual input/provenance alongside results rather than run a second independent calculation. Batch stock/issuance/recipe/PO/WO queries by IDs; do not call one PO endpoint per RM. Save the same PO records used by the quantity aggregate, including cancellation/net missing quantities required to explain open quantity. (Delivered: batch recipe lines, per-line/per-FG monthly RM contributions, actual-based Safety and open PO receipt/cancellation/missing provenance; persisted raw engine fields are separate from display output.)
- [x] Persist schema-validated payloads as JSON-compatible values (dates encoded as ISO). Use a validated JSON boundary, not `as any`/double casts. Keep immutable values at full calculation precision; `need_quantity` is only a sort index, never a replacement for the captured numeric payload.
- [x] Coordinator `finalizeHistory(db, request, actorEmail)` runs inside T3 gate: find existing archive, validate request compatibility, collect/validate all rows, insert header and rows in bounded batches, update applicable anchor engine statuses, return metadata. Preserve future-month engine statuses; the entire archive is read-only through its context.
- [x] For FG_BOM with no engine rows, archive succeeds without inserting fabricated RMForecast rows. For empty eligible scope, reject with `FORECAST_HISTORY_EMPTY` and leave state unchanged. (Empty guard implemented; capture constraints and rollback covered in `history.capture-limits.test.ts`.)
- [x] Tests inject an invalid capture input or deterministic test barrier before publish; assert transaction rollback leaves no header/rows/status change. Change a source concurrently and assert captured metadata and amounts all represent one committed snapshot.

### T5 — Snapshot-only read, search, membership, legacy and export paths

**Owner:** backend. **Files:** create `history.read.shared.ts`, `history.service.ts`; modify `internal/forecast.read.shared.ts`, `forecast.service.ts`, `rm/internal/rm-forecast.read.shared.ts`, `rm/internal/rm-planning.report.shared.ts`, `rm/rm-forecast.service.ts`; create `history.read.test.ts`, `history.export.test.ts` under `apps/api/src/test/forecast/history/`. **REQUIRED SKILL:** `backend-service`, `backend-export-csv`, `backend-type-safety`, `backend-testing`. **Verification:** guarded `bun test --serial --timeout 60000 src/test/forecast/history/history.read.test.ts src/test/forecast/history/history.export.test.ts`.

- [x] RED: capture, then change FG status/deletion/name/code/slug, RM classification, preferred supplier, windows, mode, issuance, stock, Safety, BOM and PO/WO. Snapshot list/detail/export values and membership must remain equal; ordinary November live reads must change appropriately. (Delivered matrix: `history.immutability.test.ts`, `history.provenance.test.ts` and `history.read.test.ts` cover source/master changes and captured PO/WO; next live anchor is independently shown to change.)
- [x] Export `findHistoryContext(db, key)`, `listArchiveRows(db, archiveId, query)` and `readArchiveRow(db, archiveId, entityKey)`. Query archive header/rows only. Use captured search/code/ordinal/group/hidden values and stable entity-key tie-breakers; `GetPagination` remains canonical. (Implemented as `findHistoryHeader`/`parseHistoryContext`, `listArchiveRows`, `readArchiveRow`.)
- [x] Route current read helpers using the following control flow; no legacy/full result coalescing:

```text
resolve requested scope and anchor
read history header
  COMPLETE -> parse stored version -> filter/paginate captured rows -> attach context
  LEGACY_INCOMPLETE -> list returns empty full rows + context; dedicated history serves sparse facts
  absent -> existing live reader
```

- [x] Metadata returns the captured horizon/windows and normalized effective query. Do not recalculate Total Need when a later request has a different horizon. Changing displayed columns is allowed; changing stored numerical meaning is not.
- [x] Captured slug detail lookup runs before live master existence/status checks. Resolve PO/WO historical dialogs from row provenance. Unknown/unsupported/corrupt snapshots return `FORECAST_HISTORY_UNAVAILABLE`/409 with no live fallback.
- [x] Complete CSV/PDF report data use existing column mappers on captured rows/context. Pure export uses saved gross; Display uses saved operational values. Legacy export has explicitly named stored-value columns and blank unknown context. Preserve existing formula-injection escaping, row caps and selected-row validation. (Delivered: saved FG PURE/DISPLAY and RM CSV/report context, selected-column validation and injection escaping; FE PDFs use frozen existing renderers. Tests: `history.export.test.ts` and FE history/report suites.)
- [x] Archive index includes LEGACY headers, exposes only authorized scopes, and remains navigable when master records no longer exist. No read-time repair writes.

### T6 — Guard all period writers and delayed workers

**Owner:** backend. **Files:** modify `internal/forecast.run.shared.ts`, `internal/forecast.mutation.shared.ts`, `internal/forecast.reset.shared.ts`, `rm/internal/rm-forecast.run.shared.ts`, `rm/internal/rm-forecast.mutation.shared.ts`, `rm/internal/rm-forecast.reset.shared.ts`, `rm/internal/rm-planning.mutation.shared.ts`, `rm/rm-forecast.service.ts`; create `history.guards.test.ts`, `history.writers.test.ts`, `history.mixed-run.test.ts`; reuse `history.transaction.test.ts` and existing deterministic Forecast service race tests under `apps/api/src/test/forecast/history/`. **REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`. **Verification:** guarded `bun test --serial --timeout 60000 src/test/forecast/history/history.guards.test.ts src/test/forecast/history/history.writers.test.ts src/test/forecast/history/history.mixed-run.test.ts src/test/forecast/history/history.transaction.test.ts`.

- [x] RED: finalized period rejects run, manual adjust, ratio changes, reset/delete, planning override/reset, visibility, and WO create/update/approval even without an engine row. Queue a run before finalize, release persistence after finalize, and assert no late writes. (Delivered guard coverage in `history.guards.test.ts` and `history.writers.test.ts`: manual/ratio, planning reset/override, reset/delete, WO save, delayed chunk publication, next-anchor writes and FG Others propagation. Independent WO save/approval/reset guards, delayed writer publication and deterministic manual-to-Finalize barrier now covered.)
- [x] At each existing transaction entry acquire sorted period gates before existing master/row locks, then call `assertHistoryWritable`. For a run spanning months, preserve current skip semantics for archived months while persisting other months; reject a wholly archived request. A new FG/RM must not enter an already archived anchor. (Source delivered to run/reset/manual/ratio/planning/WO entry points. Mixed run persistence now uses `writableHistoryRunPeriods` and filters write rows after full forecast calculation, preserving projection indices and Safety affected-row filtering. Mixed FG/RM regression and existing writer suites passed in root final Forecast execution; final full API runner summary remains pending.)
- [x] Multi-period Others propagation computes its full target period set before lock acquisition, then skips/rejects archived target periods under the existing mutation contract. Never guard only the first month when SQL writes later months. FG Others is guarded across target anchors; RM Others remains outside regular RM archive scope and retains its existing engine guards.
- [x] Master-only settings/Safety/horizon updates remain editable for future periods. Add optional anchor context to UI-originated forecast-page horizon/parameter requests where needed; archived page calls reject, while direct master maintenance remains allowed and cannot affect archived output. (Master-only maintenance remains editable; snapshots do not consult changed parameters. Archived FE removes parameter/horizon controls.)
- [x] Work Order mutation checks its anchor gate before writes. Existing purchase/receipt workflows can continue but cannot modify snapshot payloads. Live operational PO state and archived PO context are separate displays.
- [x] Confirm no production API exposes archive update/delete. Header/row readers never call live recalculation after capture. Cover failure rollback, repeated finalization and scope separation with real DB concurrency tests.

### T7 — Controllers, routes, Finalize compatibility and permissions

**Owner:** backend/root registration. **Files:** create `history.controller.ts`, `history.route.ts`; modify `forecast.route.ts`, `forecast.controller.ts`, `forecast.service.ts`, `rm/rm-forecast.route.ts`, `rm/rm-forecast.controller.ts`, `rm/rm-forecast.service.ts`; create `apps/api/src/test/forecast/history/history.routes.test.ts`. **REQUIRED SKILL:** `backend-controller-routes`, `rbac-permissions`, `backend-security-review`, `backend-testing`, `backend-code-review`. **Verification:** guarded `bun test --serial --timeout 60000 src/test/forecast/history/history.routes.test.ts src/test/forecast/forecast.routes.test.ts src/test/forecast/rm/rm-forecast.routes.test.ts` and API typecheck.

- [x] RED HTTP cases: unauthenticated401, wrong-scope403, cross-scope archive ID denied, malformed query400/422 according to route convention, duplicate finalize idempotent, incompatible finalize409, old month/year-only caller defaults, activity logging after success only. (Delivered: history scope routes plus `history.finalize.routes.test.ts` and `history.contract.routes.test.ts`; ordinary FG/RM route suites retained.)
- [x] Register `/history` on `forecastRoute` before `/:fg_slug`. Static `/period` and `/export` routes precede archive/entity params. Use these endpoints:

| Method/path relative to `/api/app/forecast` | Response | Permission |
| --- | --- | --- |
| GET `/history` | paginated authorized archive headers | either Forecast read, filtered per scope |
| GET `/history/period?scope&month&year` | LIVE/COMPLETE/LEGACY context | exact requested scope read |
| GET `/history/:archive_id` | authorized archive header | scope read resolved server-side |
| GET `/history/:archive_id/rows` | typed complete/legacy rows | archive scope read |
| GET `/history/:archive_id/rows/:entity_key` | typed row plus provenance | archive scope read |
| GET `/history/:archive_id/export` | snapshot CSV | archive scope read |
| PATCH `/finalize` | count + FG_GENERAL archive context | `forecast:finalize` |
| PATCH `/others/finalize` | count + FG_OTHERS archive context | `forecast:finalize` |
| PATCH `/rm/finalize` | count + RM archive context | `forecast:rm:finalize` |

- [x] Every history route has explicit `requireAnyPerm`/`requirePerm`, validation and scope authorization before returning any payload. Possessing RM read must never reveal FG archive rows or unrestricted recipe provenance; use the approved RM detail disclosure boundary, not nested full FG master records.
- [x] Controllers extract actor/auth scope, call service and standard response helpers. No business logic in route/controller; use `logActivity` after successful Finalize. Pass HTTP authorization decisions to services as allowed-scope values, not framework Context. (Delivered: thin history/finalize controllers, post-success activity logging and endpoint-selected scope.)
- [x] Retain existing run/reset/adjust response conventions. Add documented codes `FORECAST_PERIOD_FINALIZED`, `FORECAST_CAPTURE_CONFLICT`, `FORECAST_HISTORY_EMPTY`, `FORECAST_HISTORY_INCOMPLETE`, `FORECAST_HISTORY_UNAVAILABLE`; no generic500 for expected history states. (Delivered: Finalize routes use archive coordinator; capture/read/version errors retain standard application codes.)
- [x] Finish BE security review and focused tests, then code review; record findings/resolution before cross-track integration.

### T8 — FE transport, query keys, mode resolution and cache invalidation

**Owner:** frontend, may start immediately after T2 commit. **Files:** create `history.service.ts`, `history.queries.ts`, `use.history.ts`, `history-context.ts` under `apps/web/src/features/forecast/history/`; modify `forecast.service.ts`, `forecast.queries.ts`, `use.forecast.ts`, `others/use.others.ts`, `rm/rm.service.ts`, `rm/rm.queries.ts`, `rm/use.rm.ts`, `rm/use.planning.ts`; create `apps/web/src/test/forecast/history/history.service.test.ts`, `history.queries.test.ts`, `history-context.test.ts`. **REQUIRED SKILL:** `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`. **Verification:** from `apps/web`, `bun run test:logic src/test/forecast/history/` and `bun run typecheck`.

- [x] RED transport/query tests for archive ID/scope/period in keys, encoded entity keys, SSR-safe requests, permission-disabled queries, no retries of403/409, and invalidation after FG/Others/RM finalize.
- [x] Use direct `@erp/shared` imports. Export `historyService.list`, `.period`, `.detail`, `.rows`, `.row`, `.exportCsv` with explicit return types and existing `apiFetch`; do not add auth persistence or a new API client.
- [x] Define stable keys including archive ID and row filters. A LIVE period query may refetch after settings/mutations; a COMPLETE archive remains immutable and never merges current settings into its cached payload.
- [x] Implement `resolveHistoryContext(history, liveSettings)` as a discriminated result: live uses current settings, complete uses captured settings, legacy returns an unavailable-field model. It must not fill legacy windows/stock with current defaults.
- [x] Finalize hooks submit actual selected horizon/RM PO display context, invalidate list/detail/history-period/index keys and relevant BOM/RM live caches. Reusing existing complete archives must not trigger recalculation.
- [x] Service tests use canonical COMPLETE, LIVE and LEGACY fixtures independently of BE implementation. Record shared commit; contract drift stops only affected consumers.

### T9 — Archive navigation, immutable tables/dialogs and exports

**Owner:** frontend. **Files:** create history components and route from file map; modify `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/app/(application)/forecast/rm.tsx`, `apps/web/src/features/forecast/components/index.tsx`, `components/finalize-dialog.tsx`, `components/forecast-print.ts`, `others/components/finalize-others-dialog.tsx`, `rm/components/index.tsx`, `rm/components/finalize-dialog.tsx`, `rm/components/work-order-dialog.tsx`, `rm/planning-report.ts`, `rm/use.planning-report.ts`; add appropriate existing FE regression assertions for archive context. **REQUIRED SKILL:** `frontend-dev-flow`, `frontend-ui-design`, `frontend-query-hooks`, `frontend-type-safety`, `rbac-permissions`, `frontend-security-review`, `frontend-code-review`; `component-refactoring` only for touched oversized components. **Verification:** from `apps/web`, `bun run test src/test/forecast/ src/test/layout/sidebar.permissions.test.ts src/test/layout/sidebar-nav.test.tsx`, `bun run check`, `bun run build` after integration; browser unavailable per user preference.

- [x] Add `Arsip Periode` sidebar item and thin `/forecast/history` route, allowed with either read permission but scoped server-side. URL holds selected archive ID and filters. Archive route does not run today's Master RM redirect.
- [x] Archive index displays scope/period/horizon/source/finalized actor/time/completeness. Complete view uses existing FG or RM table columns and frozen context, including captured status/category/group/windows. Avoid duplicating full table implementations; extract reusable read-only view props only where required.
- [x] Existing live-route loader resolves period context before applying mode redirect. Saved RM_ENGINE Master archive remains accessible even when current `fg_forecast_active=true`; draft/live Master retains the existing redirect/hide behavior.
- [x] Render `Arsip FINALIZED` banner with date/actor and locked horizon. Remove run/adjust/reset/horizon/hide/WO mutation actions throughout archived dialogs and bulk menus. Historical PO/WO details have capture date and no operational mutation buttons.
- [x] LEGACY view uses `FINALIZED lama — snapshot lengkap tidak tersedia`, displays only stored facts and blank unknowns, and offers sparse CSV/PDF. No empty full-response placeholder passed to ordinary tables.
- [x] Finalize dialog describes the exact captured anchor/horizon and entire scope: all regular RM groups and all pages, not just selection. Explain future anchor edits remain possible. On success show archived context, not an editable stale query cache.
- [x] PDF/CSV use captured periods, windows, source and row values. Report preparer/print date may be current; finalized timestamp/actor and numerical context remain captured. Test saved headers and values after changing global settings.
- [x] Existing navigation/permission and state tests cover archive reload, mode switch, tab/group changes, legacy branch and absent mutation actions. Do not invent component TDD for cosmetic layout; record source/fixture review and browser-unverified status honestly.

### T10 — Cross-track immutability and regression matrix

**Owner:** root integration; exclusive DB runner. **Files:** create `apps/api/src/test/forecast/history/history.immutability.test.ts`; extend history fixtures/tests and `apps/web/src/test/forecast/history/` logic/integration tests only where needed; update verification ledger. **REQUIRED SKILL:** `backend-testing`, `frontend-testing`, `systematic-debugging`, `verification-before-completion`. **Verification:** guarded `bun test --serial --timeout 60000 src/test/forecast/`; shared `bun run test`; scoped FE Forecast/layout suites, then required full delivery gates once final scope stabilizes.

- [x] Use this deterministic assertion pattern for complete archives (fixture helper exports `seedHistoryFixture`, `finalizeFixture`, `readFixtureSurfaces`, `mutateLiveFixture`, `readNextPeriod` with typed inputs/results):

```ts
// Implemented test: "HTTP finalized FG/Others/RM archives preserve all
// captured surfaces across source changes" in history.immutability.test.ts.
const fixture = await seedHistoryFixture();
const liveBefore = await readNextPeriod();
const archives = await finalizeFixture();
const before = await readFixtureSurfaces(archives);
await mutateLiveFixture(fixture);
const liveAfter = await readNextPeriod();
expect(liveAfter.fg).not.toEqual(liveBefore.fg);
expect(liveAfter.rm).not.toEqual(liveBefore.rm);
expect(await readFixtureSurfaces(archives)).toEqual(before);
```

- [x] `seedHistoryFixture` creates General/Others FG, shared regular RMs in all three groups plus hidden/unresolved RM, five-month cross-year forecast, stock/history/parameters, BOM lines, overrides and PO/WO. `readFixtureSurfaces` reads list, detail, report data, PO/WO detail and CSV with stable print metadata. `mutateLiveFixture` changes each spec-listed dependency and soft-deletes a master; no direct snapshot writes. Do not compare a function with itself without first proving the underlying live values changed.
- [x] Snapshot before/after equality includes row count/order/membership, group classification, source mode, sales periods/values, all monthly gross/net/effective values, Safety, totals, Need Produce, coverage, stock, PO/WO and provenance.
- [x] Independently test October archive with later November run, new FG/RM introduced after archive, slug rename, hard delete where permitted by existing domain constraints, zero override, no engine rows, complete/legacy scopes, and concurrent finalize/write barriers.
- [x] Feed saved API fixture to FE context/print helpers. Assert changing current globals does not alter headers/numbers or restore mutation controls. Test forbidden cross-scope archive IDs and direct HTTP writes to archived periods.
- [x] Restore DB backup and release slot after every dependent runner. Investigate failures with exact source/request evidence; do not loosen equality assertions or replace unavailable historical values with live defaults.

### T11 — Reviews, docs, gates and delivery handoff

**Owner:** root after both tracks. **Files:** update `CHANGELOG.md`, `apps/api/docs/application/forecast/README.md`, `frontend-integration.md`, `rm/README.md`, `rm/frontend-integration.md`, `others/README.md`; create `apps/api/docs/application/forecast/history/README.md`, `history/frontend-integration.md`, `docs/superpowers/reviews/2026-10-06-forecast-history-security-evidence.md`; finish verification ledger and plan checkboxes. **REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `requesting-code-review`, `receiving-code-review`, `module-documentation`, `verification-before-completion`. **Verification:** commands below and evidence-to-spec coverage audit.

- [x] Reviews inspect final diff for snapshot-to-master dependencies, typed JSON validation, period-lock races, scope permissions, legacy honesty, export injection, and frozen rendering. Resolve verified findings within authorized scope; record re-review.
- [x] Docs include method/path/auth/body/query/response/error examples, scope/horizon/idempotency rules, empty/legacy/corrupt archive behavior, captured versus operational PO/WO, migration/rollback and restore procedure. Record no reliable automatic recovery of missing old inputs.
- [x] Run shared gates first, then API and FE gates serially where resource-heavy. Commands from each package:

```sh
# packages/shared
bun run check
bun run test
# apps/api (validated test resources for integration/migration commands)
bun run check
NODE_OPTIONS=--max-old-space-size=4096 bun run typecheck
bun run build
bun run test
bun run test:migration
# apps/web
bun run check
bun run test:logic
bun run test:ui
bun run build
# repository root
bun run check:workflow
bun run check:parity
bun run test:scripts
bun run typecheck:scripts
git diff --check
```

- [x] Delivery-only: run security-quality against the actual submitted commit range using `bun run check:security -- --base <reviewed-base-sha> --head <reviewed-head-sha>` after commit authorization. Current worktree source scan and evidence validation passed with zero findings; this is not a submitted-commit range claim.
- [x] Serialize DB-dependent suites and restore data after each. Full gates are required here because migration/preload/shared response/route changes cross packages; do not rerun unchanged full suites after documentation-only cleanup.
- [ ] Before application deploy: verified backup, explicit target confirmation, additive migration, new app rollout. Do not roll back by deleting archives. An old application binary ignores archive locks, so it is not a safe rollback while writes are enabled; pause forecast writes and use a forward fix if rollback cannot preserve guards.
- [x] Commit coherent units with hooks after tests, preserving pre-existing work ownership. Push/PR/CI only under the selected delivery authorization. Report local tests, browser-unverified status, migration application targets, remote CI and deployment separately. No deployment claim from build success.

## SOP and acceptance coverage

| Requirement | Tasks / evidence |
| --- | --- |
| Database before shared contract before consumers | T1 → T2 prerequisite commit → BE/FE fork |
| Immutable complete period, later anchors live | T3–T6, T10 equality/race tests |
| Status/master/supplier changes cannot remove/move history | T1 independent storage, T5 captured filtering, T10 matrix |
| Sales/Safety windows and mode frozen on screen/export | T2 context, T4 capture, T8/T9 rendering, T10 fixtures |
| FG_BOM finalize without RMForecast | T3 gate, T4 capture, T6 guards |
| Master RM archives survive current FG activation | T5 context, T8 resolution, T9 routes/navigation |
| Truthful legacy preservation | T1 migration, T2 partial contract, T5/T9 legacy views |
| Scoped auth, no injected SQL/HTML, standard errors/logging | T7 routes, T8/T9 clients, T11 reviews |
| No master freeze / no calculation rewrite | T4 output capture, T6 future-master edits, T10 invariants |
| Schema/service/controller/routes/registration SOP | T2 → T3–T6 → T7; shared imports and no HTTP Context in services |
| TDD where required, bounded gates, DB ownership | Every code task + T0/T10/T11 ledger |

## Planning self-review

- [x] Approved spec mapped to explicit tasks and file owners.
- [x] Database/shared fork, concurrency ordering and test ownership explicit.
- [x] Exact existing paths checked; new files marked as creates.
- [x] Incomplete legacy payload separated from mandatory complete-row DTOs.
- [x] Current settings never fill historical missing context.
- [x] Commit/deployment/browser claims separated from implementation evidence.
- [x] User approved FULL execution; latest completion instruction explicitly authorizes remaining BE + FE scope.


## Completion review — 2026-10-07

Delivered source includes Finalize route/coordinator integration, ordinary immutable exports, writer guards, delayed-run publication guard, version/corruption checks, source provenance and FE transport/rendering/cache corrections. History tests now include HTTP full-surface immutability, new/deleted master membership, scope authorization, idempotency, CSV contexts, persisted engine provenance and supplier/PO inputs.

Remaining verification/TODO (do not mark complete from source inspection):

- [x] Root final T11 shared/API/FE gate counts and final evidence audit; security/code review PASS in `2026-10-07-forecast-history-security-evidence.md`.
- [x] T4/T6/T10 acceptance coverage delivered: exact arithmetic, receipt/reversal provenance, deterministic committed-source capture barrier, mixed-run skip and all WO writer variants. Root observed passing final Forecast tests; full API runner summary remains pending.
- [x] Local commit authorized by user and completed with hooks; no push/PR/deployment or browser claim.

Browser remains excluded by user instruction. Root owns test-resource lease and final gate results; this status update does not claim all quality gates passed.


### Final acceptance coverage additions

- `forecast.service.test.ts` deterministic conflicting manual transaction / Finalize barrier now asserts saved FG anchor gross/display values and raw provenance equal the committed engine result (115, ratio15), not only engine status.
- `history.writers.test.ts` independently exercises archived WO save, approval and reset: draft WO inserted after capture is rejected by approval/reset guards and retains DRAFT state. Next-anchor WO remains writable.
- `history.mixed-run.test.ts` covers FG/RM mixed archived/live publication without shifted model indices and the exact stock2500/BOM2/Safety18/stock30 recommendation988 arithmetic example.
- `history.provenance.test.ts` captures receipt30/missing5 and reversal10/missing2, preserving ordered100/cancel20/netreceived20/netmissing3/open57 inputs.
- These tests are source-complete; root's final fresh runner evidence remains required. Failure rollback/corruption and gate concurrency coverage reside in transaction/integrity tests; no browser or deployment claim.


### Final reconciliation

T4–T10 implementation and scoped acceptance tests are delivered. Backend security/code review PASS: `docs/superpowers/reviews/2026-10-07-forecast-history-security-evidence.md`; FE review/gates are recorded separately in the frontend verification ledger. Root final full-suite gates are still running and retain their unchecked T11 status. Commit/push/deployment are not requested; no delivery or deployment claim is made.

Final local implementation/gates complete (2026-10-07): API2,810/shared521/FElogic967/FEUI852 tests pass; migration95 pass, 3 pre-existing optional planner skips; checks/typechecks/builds pass. See verification ledger. Unchecked delivery items are explicitly outside the current finish authorization.

Local delivery authorized 2026-10-07: implementation commit e81bc2ac13b5caa0ea6b29c704346d9e542475f9; security-quality against base e83e9c77119a62ee55d63ae3157307bb4f03c9b4 PASS. Documentation receipt follows separately.
