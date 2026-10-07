# Forecast FG Finalized Freeze — Design

## Status and authority

- Design approved in session 2026-10-07 (user answers to questions 1–4 and the
  revised design review). Working branch: `feature/forecast-finalized-freeze`
  from `main` (`fe1c2914`).
- Scope: Forecast FG General and FG Others only. BOM, RM Forecast and
  Recommendation history are out of scope and will be designed in a separate
  session.
- Supersedes nothing: the removed `forecast_archives` design
  (`8ceffa43`) is intentionally not revived.

## Problem

Finalize currently only flips the selected-month (M1) `forecasts` rows to
`FINALIZED`, which protects stored values from Run/edit/reset. But the
finalized period view still changes because:

1. List membership follows live master filters (`deleted_at`, `status`
   ACTIVE/FAVOURITE, `is_others`). A finalized FG that becomes
   DISCONTINUE/PENDING/deleted or moves General↔Others disappears or switches
   tab; detail returns 404.
2. A Run (MODEL or PERCENTAGE) or an Others manual edit can still INSERT new
   M1 rows for FGs that had no row, so new FGs enter a finalized period and
   `period_finalized` flips back to false.
3. `safety_percentage` for MODEL rows always reads the live master.
4. `fg.clean()` hard-deletes trashed FGs and cascades their FINALIZED rows.
5. Stored `need_produce` can differ from the displayed read-time value, so the
   "Need Prod." sort does not match the display.

## Explicit non-goals (user decisions)

- No new table, module, archive page, or JSON snapshot.
- Do not snapshot opening stock or Sales History: Stock and Issuance of past
  months are not modified until a future Inventory Transaction module exists.
  Read paths keep reading them live.
- M2–Mn remain live forecasts and keep changing with later runs. Only M1 is
  frozen. Allocation of M2–Mn and "cukup s/d" continue to be computed at read
  time from the frozen M1 gross plus live M2–Mn gross and the (unchanging)
  stock.
- FG identity (name, code, category, size, group, role, z, lead time) stays
  live from master.
- Unfinalize keeps no previous version; Finalize again captures fresh values.

## Design

### 1. Persistence (one additive column)

`forecasts.is_others_snapshot BOOLEAN NULL`.

| Column | Written by | Meaning |
| --- | --- | --- |
| `is_others_snapshot` (new) | Finalize (General and Others) | FG `is_others` at finalization; decides tab membership while FINALIZED |
| `safety_percentage_snapshot` (existing) | Finalize, now for **all** models | Master `%SAFETY` at finalization |
| `distribution_percentage_snapshot`, `reference_distribution_percentage_snapshot` (existing) | Finalize, PERCENTAGE only (unchanged) | EDAR / ACUAN |
| `need_produce` (existing) | Finalize rewrites it | `max(0, gross M1 − opening stock)`, identical to the read-time value |

Migration `20261007150000_forecast_finalized_freeze`:

- `ALTER TABLE "forecasts" ADD COLUMN "is_others_snapshot" BOOLEAN;`
- Backfill existing FINALIZED rows: `is_others_snapshot = finish_goods.is_others`;
  for non-PERCENTAGE rows with a NULL snapshot,
  `safety_percentage_snapshot = COALESCE(params.safety_percentage, 0)`.
  Legacy PERCENTAGE rows keep their existing snapshot semantics
  (`percentage_snapshot_available`). This freezes what users see today; no
  quantity (including legacy `need_produce`) is rewritten.
- No new index: existing `@@index([status, year, month])` covers the lookups.

Rows that are FINALIZED but have `is_others_snapshot IS NULL` (only possible
from raw fixtures) are treated as legacy and follow live rules.

### 2. Period lock (no table)

Transaction-scoped PostgreSQL advisory locks keyed per month:
`pg_advisory_xact_lock[_shared](hashtext('forecast_fg_period'), year*12+month-1)`.

- Finalize / Unfinalize (General and Others): **exclusive** lock on the month,
  acquired first in the transaction.
- Run chunk (MODEL), Percentage run transaction, Others manual edit (target
  month + 11 propagation months): **shared** locks on every touched month,
  sorted ascending, acquired first in the transaction.
- Lock order everywhere: advisory → `finish_goods` → `forecasts` →
  `fg_safety_stocks`.

A month is **frozen for a scope** when it has at least one
`FINALIZED` row with `is_others_snapshot = <scope>` (General = false,
Others = true). Under the shared lock, writers:

- Run (General scope): drop batch rows for frozen months unless the
  `(fg_id, month, year)` row already exists (existing DRAFT/ADJUSTED rows may
  still be updated; FINALIZED rows remain protected by the existing
  `ON CONFLICT … WHERE status <> 'FINALIZED'`). Run reports them as not
  processed; no error.
- Others manual edit creating a missing row in a frozen month (Others scope):
  `409 Periode {m}/{y} sudah di-finalize, reopen dulu`.
- Others forward propagation: skip creates in frozen months.
- Updates to existing non-final rows are unchanged.

### 3. Finalize

General (`PATCH /forecast/finalize`), inside one transaction after the
exclusive lock and existing `FOR UPDATE` row lock:

- `status = FINALIZED`, `is_others_snapshot = fg.is_others`,
  `safety_percentage_snapshot = COALESCE(params.safety_percentage, 0)` for all
  models; EDAR/ACUAN snapshot unchanged (PERCENTAGE only).
- `RETURNING fg_id, model_used, base_forecast, final_forecast`; load opening
  stock via `loadOpeningFgStock(tx, ids, month, year)`; batch-update
  `forecasts.need_produce` and the `fg_safety_stocks.need_produce` mirror with
  `max(0, gross − stock)` where gross = `base_forecast` for PERCENTAGE and
  `final_forecast` otherwise.

Others (`PATCH /forecast/others/finalize`): same, keeping existing eligibility
(is_others = TRUE, not deleted, ACTIVE/FAVOURITE); rewritten as raw SQL.
Response `{ count }` and permissions unchanged.

### 4. Unfinalize

- Exclusive month lock first.
- Clears `is_others_snapshot` (sets NULL) in addition to the existing status
  revert. Percentage snapshots are still left in place (only read while
  FINALIZED, overwritten by the next run/finalize).
- `/others/unfinalize` scopes by `COALESCE(f.is_others_snapshot, fg.is_others)
  = TRUE` without live status/deleted filters, so Others FGs that became
  PENDING/deleted after finalization are reopened too.

### 5. Read path (`getForecast`, `getForecastDetail`, CSV export)

Scope = `query.is_others ?? false`. `frozen` = month frozen for scope (section 2).

- Membership when `frozen`: FGs having a FINALIZED anchor row with
  `is_others_snapshot = scope`, regardless of current `status`, `deleted_at`,
  or `is_others`. Search, status filter, sort and pagination apply on top.
  FGs without a frozen row (new FGs, FGs skipped at run time) are not shown.
- Membership when not `frozen`: live eligibility, excluding FINALIZED anchor
  rows captured in the opposite tab. This prevents a later General/Others move
  from displaying the same finalized FG in both tabs.
- One SQL membership fragment is shared by all three page queries and their
  counts, so `total` matches the page query.
- `detail(slug, month, year)`: accepts the FG when the live rule passes **or**
  it has a FINALIZED anchor row with `is_others_snapshot = false`.
- `period_finalized` (Others scope): FINALIZED rows are counted by
  `is_others_snapshot`; non-final rows keep the live Others filter. General scope
  unchanged.
- Mapper: `safety_percentage` uses `safety_percentage_snapshot` when the anchor
  row is FINALIZED and the snapshot is non-null, for any model.
  `percentage_snapshot_available`, EDAR and ACUAN behavior unchanged.
- Need Produce, stock, surplus, coverage, M2–Mn, Sales History and group
  ordering remain read-time projections (stock/issuance are not mutated).

### 6. Hard delete protection (`DELETE /inventory/fg/clean`)

Inside one transaction: select trashed FG ids, lock their `forecasts` rows
`FOR UPDATE` (blocks a concurrent finalize), skip FGs having any FINALIZED
row, delete the rest. Response `{ count, skipped_count }`
(new shared `ResponseFGCleanSchema`). Activity log includes the skipped count.
FE toast shows skipped FGs. Skipped FGs stay in trash.

## API / contract changes

| Item | Change |
| --- | --- |
| `@erp/shared/inventory/fg/fg.schema` | Add `ResponseFGCleanSchema = { count: int ≥0, skipped_count: int ≥0 }` + DTO |
| `DELETE /inventory/fg/clean` | Response adds `skipped_count` (additive) |
| Forecast endpoints | No wire change; behavior change only |

No new permission, route, env var, or queue.

## Error handling

- Others edit creating a row in a frozen month → `ConflictError` 409 (existing
  message).
- Run skipping frozen-month inserts → success; counts reflect written rows.
- Concurrent finalize vs run/edit → serialized by advisory locks; no late
  insert after finalize commits.

## Testing (real PostgreSQL/Redis from `apps/api/.env.test`)

Backend (RED → GREEN), new file
`apps/api/src/test/forecast/forecast.finalized-freeze.test.ts`:

1. Finalize sets `is_others_snapshot`, MODEL `safety_percentage_snapshot`, and
   rewrites `need_produce` = display value.
2. After finalize: FG → DISCONTINUE / PENDING / soft-deleted / `is_others`
   flipped / `%SAFETY` changed ⇒ list (General and Others), detail and CSV
   still return the same row in the same tab with the same M1 values and
   safety percentage.
3. New eligible FG with issuance + run after finalize ⇒ no M1 row inserted,
   not listed; M2–Mn rows of finalized FGs still update.
4. Others manual edit creating a row in a frozen month ⇒ 409; propagation skips
   frozen months.
5. Finalize vs run race: run waiting on the advisory lock inserts nothing in the
   finalized month.
6. Unfinalize clears snapshot; list returns to live membership; Others
   unfinalize reopens a PENDING Others FG.
7. `clean` skips FGs with FINALIZED rows, deletes others, returns
   `skipped_count`.
8. Migration test: backfill sets `is_others_snapshot`/safety snapshot only on
   FINALIZED rows.

Shared: `ResponseFGCleanSchema` validation test. Frontend: `fgService.clean`
parse test and `use.fg` toast message logic test. Existing suites updated only
where behavior intentionally changed.

## Acceptance criteria

- A finalized FG period shows the same FG set, tab, M1 forecast, Need Produce,
  stock, surplus and %SAFETY after any FG master change, new FG, or rerun.
- M2–Mn columns still follow later runs.
- No FINALIZED forecast row can be removed by FG hard delete.
- Unfinalize returns the period to live behavior.

## SOP Compliance — backend

| Rule (ID) | Applies? | How the design satisfies it |
| --- | --- | --- |
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | `ResponseFGCleanSchema` added in shared; BE `fg.schema.ts` already re-exports `*` |
| Schema 4-pair + Iron Law (R005) | Yes | Response schema + inferred DTO; no request change |
| Mutation handler logActivity (R002) | Yes | Existing finalize/unfinalize/clean handlers log after service success; clean message adds skipped count |
| ≥2 mutations → $transaction (R003) | Yes | Finalize (status + need_produce + safety mirror), clean (lock + delete) in single transactions |
| Single mutation try/catch (R007) | Yes | No new single-mutation path without existing error mapping |
| ApiResponse not c.json (R004) | Yes | `sendSuccess` unchanged |
| Route default export (R006) | N/A | No route added |
| DB-isolation — only service touches prisma (D1) | Yes | All DB work in `internal/*.shared.ts` / `fg.service.ts` |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | New helper `internal/forecast.period-lock.shared.ts` imported only by forecast internals |
| Index design (backend-database) | Yes | Additive nullable column; existing `(status, year, month)` index reused |
| Raw SQL safety (backend-service §B) | Yes | Tagged templates / `Prisma.join` only; no string concatenation |
| HTTP status codes (backend-controller-routes) | Yes | 200 unchanged; 409 for frozen-month Others create |
| Type safety — no any (R001) | Yes | Typed `$queryRaw<…>` rows, `Prisma.TransactionClient` |
| No z.coerce.* (R009/F007) | Yes | Strict `z.number().int().nonnegative()` |
| Testing — unit + integration (backend-testing) | Yes | Service + race tests on test DB/Redis; migration test |
| Import pipeline | N/A | No import change |
| Export CSV | Yes | CSV reuses `getForecast`; no format change |

## SOP Compliance — frontend

| Rule (ID) | Applies? | How the design satisfies it |
| --- | --- | --- |
| Type safety (F001) | Yes | Typed DTO from shared |
| Return type `unknown` (F006) | Yes | `clean(): Promise<ResponseFGCleanDTO>` |
| Mutation-hook naming (F002) | Yes | Existing `clean` mutation inside `use.fg` kept |
| Component ≤400 lines (F003, advisory) | N/A | No component change |
| useMutation explicit generic (F004) | Yes | `useMutation<ResponseFGCleanDTO, ApiClientError, void>` |
| No schema mirror (F005, BLOCKING) | Yes | Import `ResponseFGCleanSchema` from `@erp/shared` |
| No z.coerce.* (F007, BLOCKING) | Yes | None used |
| No cross-feature .service.ts import (FS1) | Yes | Only `inventory/fg` service touched |
| Layer direction (FL1-FL3) | Yes | service → hook; no UI → service import |
| Leaf-prefix naming (FN1) | N/A | No new files |

## Documentation

Update `apps/api/docs/application/forecast/README.md` (Finalize/Unfinalize
semantics), `others/README.md`, FG inventory docs for `clean`, and
`CHANGELOG.md` (also remove the stale archive entries left from the removed
history feature).
