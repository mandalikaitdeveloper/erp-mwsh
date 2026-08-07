# RM `is_can_forecast` → `is_others` Rename + Forecast RM Gate Removal

**Date:** 2026-08-07
**Branch:** `feature/rm-forecast-is-others`
**Status:** Approved for planning

## Background

RM (Raw Material) has a boolean field `is_can_forecast` on `RawMaterial` that
currently does two unrelated things:

1. Gates which RM show up / get processed in **Forecast RM** (read + run).
2. Gates RM **Issuance** eligibility (`RM_NOT_FORECASTABLE` error when false),
   including the Issuance RM picker and Issuance CSV import.

This coupling is a flow mistake — Forecast RM should show/process **all**
active RM unconditionally (no per-RM opt-in), the way FG forecast already
works. The RM Issuance eligibility gate is a legitimate, separate concept and
must keep working, but it should not be named after "forecast" anymore.

FG has an analogous-sounding field, `ForecastGroup.is_others` — a
group-level flag marking a forecast group as the catch-all "Others" bucket.
Investigation confirmed FG's `is_others` (and the rest of FG group
grouping/mirroring) is **not** consumed by the FG forecast run engine today —
it only feeds group management, bootstrap suggestion, and diagnostics in
`apps/api/src/modules/application/forecast/settings/`. It has no live
calculation effect since the PERCENTAGE engine was disabled (commit
`cc4d5cd`). RM has no grouping model at all (`RawMaterialForecastParam` only
stores `z_value`).

Given that, this spec does **not** import FG's group system. It renames the
existing per-RM boolean to `is_others`, keeps it a plain boolean (not an
enum), and re-points its single remaining consumer (Issuance) at the new
name. A future, separate spec will define what `is_others` actually *means*
for RM (a dedicated page + calculation) — out of scope here.

## Decisions (confirmed with user)

1. **Field**: `RawMaterial.is_can_forecast` (Boolean, default false) →
   renamed to `RawMaterial.is_others` (Boolean, default false). Plain
   boolean — not an enum. Data reset to `false` on migration is acceptable
   (no backfill needed — "kesalahan flow").
2. **Forecast RM (read + run)**: drop the eligibility filter entirely. Every
   active RM (`deleted_at: null`) is included — no gating by
   `is_can_forecast`/`is_others` at all.
3. **RM Issuance eligibility**: keeps its gate, condition renamed from
   `is_can_forecast === true` to `is_others === true`. This covers the
   Issuance RM picker (only lists `is_others: true` RM), issuance create/bulk
   eligibility check, and Issuance CSV import eligibility check.
4. **RM master data UI/CRUD** (create/edit form checkbox, table column, bulk
   toggle action, CSV import/export column, Google Sheet sync column): stay
   in place structurally (still needed — it's the only way to toggle the
   flag that Issuance depends on), renamed end-to-end from
   `is_can_forecast`/"Can Forecast" to `is_others`/"Others".
5. **New `is_others` calculation page/logic**: explicitly out of scope. This
   spec only does the rename + Forecast RM gate removal + Issuance
   re-pointing.

## Non-goals

- No new RM grouping model (no `RawMaterialForecastGroup`).
- No change to the `/forecast-eligibility` route path or
  `setForecastEligibility`/`bulkForecast` function names — renaming those is
  unrelated API-contract churn; only the underlying field changes.
- No change to `RM_NOT_FORECASTABLE` error code — same failure mode, just a
  different underlying condition. Message text can stay ("Raw material tidak
  eligible untuk pengeluaran").
- No new calculation logic for what `is_others` means for RM forecasting.

## Design

### Database

`apps/api/prisma/schema.prisma` — `RawMaterial` model:
- Rename column `is_can_forecast` → `is_others` (same type/default).
- Rename composite index `@@index([is_can_forecast, deleted_at])` →
  `@@index([is_others, deleted_at])` — still used by the Issuance eligibility
  queries (`ELIGIBLE_WHERE`, picker query) which filter on
  `deleted_at IS NULL AND is_others = TRUE`.
- One migration: `ALTER TABLE raw_materials RENAME COLUMN is_can_forecast TO
  is_others;` + index rename. A rename preserves existing data as-is (all
  rows keep whatever boolean value they had) rather than resetting to
  `false` — simpler than a drop+recreate and still satisfies "gapapa reset"
  (user doesn't need the historical value to mean anything going forward).

### Shared schema (`@erp/shared`) — single source of truth

`packages/shared/src/inventory/rm/rm.schema.ts`:
- `RequestRMSchema.is_can_forecast` → `is_others` (same shape).
- `ResponseRMSchema.is_can_forecast` → `is_others`.
- `QueryRMSchema.is_can_forecast` → `is_others` (same `queryBool` preprocess).
- `RequestRMBulkForecastSchema.is_can_forecast` → `is_others`.

`packages/shared/src/inventory/rm/import/import.schema.ts`:
- `RM_IMPORT_HEADERS.canForecast: "CAN FORECAST"` → `others: "OTHERS"`.
- `importCanForecast` preprocessor → rename `importOthers` (same logic).
- `RMImportRowSchema[RM_IMPORT_HEADERS.others]` uses the renamed preprocessor.
- `RMImportPreviewRow.is_can_forecast` → `is_others`.

Both are wire-contract schemas — this is a breaking rename of the CSV header
text (`CAN FORECAST` → `OTHERS`) and the JSON field name. No backward-compat
shim; existing exported CSVs with the old header will need re-export (a
`google sheet sync` full resync handles the sheet side).

### Backend (`apps/api`)

**`apps/api/src/modules/application/inventory/rm/rm.service.ts`**
- `responseRM` (or equivalent mapper) field `is_can_forecast: row.is_can_forecast`
  → `is_others: row.is_others`.
- `listRM` query filter spread → `is_others`.
- `createRM` payload field `is_can_forecast: data.is_can_forecast ?? false`
  → `is_others: data.is_others ?? false`.
- `updateRM` conditional spread → `is_others`.
- `setForecastEligibility(slugs, isCanForecast, actorEmail)` — rename param
  `isCanForecast` → `isOthers`; `data: { is_can_forecast: isCanForecast, ... }`
  → `data: { is_others: isOthers, ... }`. Keep function/export name (route
  contract unaffected, see Non-goals).
- CSV export row mapper: `canForecast: rm.is_can_forecast ? "TRUE" : "FALSE"`
  → `others: rm.is_others ? "TRUE" : "FALSE"` (column key must match the
  renamed `RM_IMPORT_HEADERS.others` for import/export round-trip).

**`apps/api/src/modules/application/inventory/rm/rm.controller.ts`**
- `setForecastEligibilityHandler`: `body.is_can_forecast` → `body.is_others`
  (both in the service call and the `logActivity` message string).

**`apps/api/src/modules/application/inventory/rm/sheet/sheet.utils.ts`**
- Column mapping `rm.is_can_forecast ? "TRUE" : "FALSE"` (comment `// M: CAN
  FORECAST`) → `rm.is_others`, comment `// M: OTHERS`. Header cell text must
  match the renamed `RM_IMPORT_HEADERS.others`.

**`apps/api/src/modules/application/inventory/rm/import/bulk/bulk.upsert.ts`**
- All `r.is_can_forecast` references (Phase U update values, Phase I insert
  values, `forecastUpdateValues`, raw-SQL column names `is_can_forecast`) →
  `is_others` / `r.is_others`. This includes the raw SQL `UPDATE`/`INSERT`
  column lists and the `VALUES ... AS v(...)` / `AS f(...)` aliases — rename
  the SQL-side identifiers too so they stay self-describing, but the DB
  column itself is now literally `is_others` after the migration so this is
  a straight find/replace, not just a param rename.

**`apps/api/src/modules/application/inventory/rm/import/import.service.ts`**
- `colIdx.canForecast` → `colIdx.others`, `RM_IMPORT_HEADERS.canForecast` →
  `.others`, `is_can_forecast: undefined` / `is_can_forecast: data[...]` →
  `is_others`.

**`apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts`**
- Drop `is_can_forecast: true` from the RM select (line ~30) — no longer
  needed since there's no eligibility filter to evaluate.
- Line ~249: `where: { slug: rmSlug, deleted_at: null, is_can_forecast: true }`
  → `where: { slug: rmSlug, deleted_at: null }`. This function now resolves
  any active RM by slug, not just eligible ones.

**`apps/api/src/modules/application/forecast/rm/internal/rm-forecast.types.shared.ts`**
- Drop `is_can_forecast: true` from the shared select-shape type (line 8) —
  the read/run layers no longer need this column.

**`apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts`**
- `processRmRunChunk`: the raw `SELECT id, is_can_forecast, deleted_at ...
  FOR UPDATE` (lines 275-288) becomes `SELECT id, deleted_at ... FOR UPDATE`;
  `eligibleRmIds` filter drops the `is_can_forecast` condition, becomes
  `rm.deleted_at === null` only. Row locking on the RM set stays (still
  needed to serialize concurrent runs) — only the eligibility predicate is
  removed.
- `runRmForecast`: `const eligibleWhere = { deleted_at: null,
  is_can_forecast: true }` (line 493) → `const activeWhere = { deleted_at:
  null }`. Both the `rm_slug`-scoped and full-batch `findMany` calls use the
  renamed, ungated where clause. If `rm_slug` is passed and the RM exists but
  is soft-deleted, behavior is unchanged (still 404s via the existing
  `rms.length === 0` check) — only the "not eligible because
  `is_can_forecast=false`" branch of that 404 goes away, since eligibility no
  longer exists as a concept here.

**`apps/api/src/modules/application/inventory/issuance/rm/issuance.service.ts`**
- `ELIGIBLE_WHERE = Prisma.sql\`rm.deleted_at IS NULL AND rm.is_can_forecast =
  TRUE\`` → `rm.is_others = TRUE`.
- Line 263 select: `is_can_forecast: true` → `is_others: true`.
- Line 266: `if (!rm.is_can_forecast) throw new BadRequestError(...,
  "RM_NOT_FORECASTABLE")` → `if (!rm.is_others) throw ...` (same error code
  — see Non-goals).
- Line 315: `where: { id: rm.id, deleted_at: null, is_can_forecast: true }` →
  `is_others: true`.

**`apps/api/src/modules/application/inventory/issuance/rm/import/queue/issuance-import.worker.ts`**
and **`apps/api/src/modules/application/inventory/issuance/rm/import/import.service.ts`**
- `where: { barcode: { in: barcodes }, deleted_at: null, is_can_forecast:
  true }` → `is_others: true` in both files.

### Frontend (`apps/web`)

**`apps/web/src/features/inventory/rm/rm.schema.ts`**
- `QueryRMDTO.is_can_forecast?: boolean` → `is_others?: boolean`. This is a
  manual plain-TS-type mirror of the shared `QueryRMSchema` shape (documented
  in-file: `z.coerce` fields produce `unknown` via `z.input` in Zod v4, so a
  hand-written type avoids that leaking into FE consumers). Not a schema
  mirror under F005 (F005 targets `z.object` runtime schemas, this has none)
  — field rename only, no restructuring.

**`apps/web/src/features/inventory/rm/rm.service.ts`**
- Query param mapping `is_can_forecast: q.is_can_forecast` → `is_others:
  q.is_others`.

**`apps/web/src/features/inventory/rm/components/index.tsx`**
- Bulk action buttons (lines ~268, ~278): `bulkForecast.mutate({ slugs:
  selectedSlugs, is_can_forecast: true/false })` → `is_others: true/false`.
  Button label text ("Tandai Bisa Forecast" or similar — read at build time)
  renamed to reflect "Others" framing, e.g. "Tandai Others" / "Batal Others"
  (exact Indonesian copy decided during implementation, kept consistent with
  the form checkbox label below).

**`apps/web/src/features/inventory/rm/components/form/create.tsx`** /
**`.../form/edit.tsx`**
- Default value `is_can_forecast: false` → `is_others: false`.
- `edit.tsx` line 66: `is_can_forecast: rm.is_can_forecast ?? false` →
  `is_others: rm.is_others ?? false`.
- Checkbox `id="rm-create-forecast"` / `id="rm-edit-forecast"` +
  `form.watch("is_can_forecast")` / `setValue("is_can_forecast", ...)` →
  `is_others`. Rename the `id` too (`rm-create-others` /
  `rm-edit-others`) since it's user-facing-adjacent (test selectors, a11y
  labeling) and the old id name is now misleading. Label text next to the
  checkbox renamed from "Bisa Forecast" (or equivalent) to "Others".

**`apps/web/src/features/inventory/rm/components/table/columns.tsx`**
- Column `id: "is_others"` (was `is_can_forecast`), `row.original.is_others`
  in the cell renderer. Column header label renamed to "Others".

**`apps/web/src/features/inventory/issuance/rm/components/form/rm-picker.tsx`**
- `inventoryRmQueries.list({ ..., is_can_forecast: true })` → `is_others:
  true`. This is the Issuance RM picker — behavior preserved exactly
  (decision 6: Issuance only lists `is_others === true` RM), only the field
  name changes.

### What does NOT change

- `RM_SELECT` / other Forecast RM projections that don't touch
  `is_can_forecast` are untouched.
- Issuance's `BadRequestError` / `RM_NOT_FORECASTABLE` error code, HTTP
  status, and user-facing message text.
- `/rm/forecast-eligibility` PATCH route path, `setForecastEligibilityHandler`,
  `bulkForecast` mutation/hook names, `mutationKey: ["inventory.rm",
  "forecast-eligibility"]`.
- Any `RawMaterialForecastParam` (`z_value`) logic — untouched, unrelated
  field.
- FG side entirely untouched — this spec is RM-only.

### Testing

Existing tests referencing `is_can_forecast` need the same rename (not
enumerated file-by-file here — `backend-testing`/`frontend-testing` cover the
convention). Known test-touching areas from the grep audit:
- `apps/api/src/test/...` — RM service/controller/route tests, Forecast RM
  read/run tests, Issuance RM service/route/import tests.
- `apps/web/src/test/...` — RM form/table/component tests, Issuance RM picker
  test.

New/changed behavior that needs explicit test coverage (not just a rename):
- Forecast RM read + run: an RM with `is_others: false` (or `true`) still
  appears / gets processed — the old "RM excluded because
  `is_can_forecast=false`" test case is replaced with "no RM is excluded on
  this basis".
- Issuance: RM with `is_others: false` still gets `RM_NOT_FORECASTABLE`,
  `is_others: true` still passes — same test, renamed field.

## SOP Compliance — Backend

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | `RequestRMSchema`/`ResponseRMSchema`/`QueryRMSchema`/`RequestRMBulkForecastSchema` field rename happens in `packages/shared/src/inventory/rm/rm.schema.ts` (already the SSOT); BE `rm.schema.ts` (if present) only re-exports, no local copy edited. |
| Schema 4-pair + Iron Law (R005) | Yes | No new schema exports added/removed — same 4-pair shape (Request/Response/Query/Param), only a field rename inside existing schemas. No derived `RequestCreate*`/`RequestUpdate*` introduced. |
| Mutation handler logActivity (R002) | Yes | `setForecastEligibilityHandler` already calls `logActivity`; message string updated to reference the renamed field, call itself unchanged. |
| ≥2 mutations → $transaction (R003) | N/A | No new multi-mutation service function introduced; existing transactional boundaries (e.g. `bulkUpsertRawMaterials`) are untouched structurally — only column names inside existing raw SQL change. |
| Single mutation try/catch (R007) | N/A | `setForecastEligibility` is an `updateMany`-style bulk op with no single-row P2025/P2002 mapping change; existing error handling untouched. |
| ApiResponse not c.json (R004) | N/A | No controller handler shape changes — existing `sendSuccess` usage untouched. |
| Route default export (R006) | N/A | No new route file; `rm.route.ts` structure untouched. |
| DB-isolation — only service touches prisma (D1) | Yes | All Prisma/raw-SQL column references being renamed already live in `*.service.ts` / `internal/*.shared.ts` files (service layer); no controller/route touches Prisma directly. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | N/A | No new files, no new imports across layers — pure in-place rename inside existing files. |
| Index design (backend-database) | Yes | Composite index `@@index([is_can_forecast, deleted_at])` renamed to `@@index([is_others, deleted_at])` in the same migration as the column rename — still covers the Issuance eligibility `WHERE deleted_at IS NULL AND is_others = TRUE` queries. |
| Raw SQL safety (backend-service §B) | Yes | `bulk.upsert.ts` and `issuance.service.ts` raw SQL already use parametrized tagged templates (`Prisma.sql`/`$queryRaw`/`Prisma.join`) — rename only touches literal column-name tokens, not interpolation structure; no new unsafe interpolation introduced. |
| HTTP status codes (backend-controller-routes) | N/A | No status code changes — `RM_NOT_FORECASTABLE` stays a 400 via existing `BadRequestError`. |
| Type safety — no any, Record<string, any>, bare Function (R001) | Yes | Renamed fields keep their existing explicit types (`boolean`, typed raw-query row shapes); no new `any`/`unknown` introduced by the rename. |
| Testing — unit + integration (backend-testing) | Yes | See Testing section above — existing suites renamed field-for-field; two behavior-change cases (Forecast RM no-gate, Issuance gate-on-renamed-field) get explicit new/updated assertions. |
| Import pipeline (backend-import-pipeline) | Yes | `bulk.upsert.ts` chunked upsert + `import.service.ts` header mapping already follow the BullMQ/Redis import pipeline pattern — only the `CAN FORECAST`→`OTHERS` header and `is_can_forecast`→`is_others` field are renamed inside it, pipeline mechanics untouched. |
| Export CSV (backend-export-csv) | Yes | RM CSV export column `canForecast`→`others` keeps header parity with the renamed import header (`RM_IMPORT_HEADERS.others = "OTHERS"`) for round-trip consistency; still CSV, still capped by existing `EXPORT_MAX_ROWS`. |

## SOP Compliance — Frontend

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | Yes | Renamed fields keep existing explicit `boolean` typing throughout forms/table/query mapping; no new `any` introduced. |
| Return type `unknown` — use specific DTO (F006) | N/A | No function return types change shape, only an inner field name. |
| Mutation-hook naming (F002) | N/A | `bulkForecast` mutation hook name unchanged (Non-goals) — already follows `useAction*`/`use[Verb]` convention at the call site in `use.rm.ts`; not renamed by this change. |
| Component ≤400 lines (F003, advisory) | Yes | Touched files (`create.tsx`, `edit.tsx`, `columns.tsx`, `index.tsx`, `rm-picker.tsx`) are edited in place, no new components added — line count unaffected beyond trivial rename diffs. |
| useMutation explicit generic (F004) | N/A | `bulkForecast`'s `useMutation<...>` generic already exists in `use.rm.ts`; only the request body's inner field is renamed, generic signature (`RequestRMBulkForecastDTO`) is unaffected since it's imported from `@erp/shared`. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | N/A | `QueryRMDTO` in `apps/web/.../rm.schema.ts` is a documented plain-TS-type (not a `z.object` schema) working around Zod v4's `z.coerce` + `z.input` → `unknown` leakage — pre-existing, justified exception, not a new mirror. Only the field name is renamed. |
| No cross-feature .service.ts import (FS1) | N/A | No new imports added; `rm-picker.tsx` already imports `inventoryRmQueries` (a `.queries.ts`, not `.service.ts`) — allowed per FS1. |
| Layer direction (FL1-FL3) | N/A | No new files; edits stay within existing schema→service→queries→hooks→components layers, no new upward imports. |
| Leaf-prefix naming (FN1) | N/A | No new files created. |

## Files touched (inventory)

**Backend**
- `apps/api/prisma/schema.prisma` (+ new migration)
- `apps/api/src/modules/application/inventory/rm/rm.service.ts`
- `apps/api/src/modules/application/inventory/rm/rm.controller.ts`
- `apps/api/src/modules/application/inventory/rm/sheet/sheet.utils.ts`
- `apps/api/src/modules/application/inventory/rm/import/bulk/bulk.upsert.ts`
- `apps/api/src/modules/application/inventory/rm/import/import.service.ts`
- `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts`
- `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts`
- `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.types.shared.ts`
- `apps/api/src/modules/application/inventory/issuance/rm/issuance.service.ts`
- `apps/api/src/modules/application/inventory/issuance/rm/import/queue/issuance-import.worker.ts`
- `apps/api/src/modules/application/inventory/issuance/rm/import/import.service.ts`
- `packages/shared/src/inventory/rm/rm.schema.ts`
- `packages/shared/src/inventory/rm/import/import.schema.ts`

**Frontend**
- `apps/web/src/features/inventory/rm/rm.schema.ts`
- `apps/web/src/features/inventory/rm/rm.service.ts`
- `apps/web/src/features/inventory/rm/components/index.tsx`
- `apps/web/src/features/inventory/rm/components/form/create.tsx`
- `apps/web/src/features/inventory/rm/components/form/edit.tsx`
- `apps/web/src/features/inventory/rm/components/table/columns.tsx`
- `apps/web/src/features/inventory/issuance/rm/components/form/rm-picker.tsx`

**Tests** (rename existing, per Testing section) — enumerated during
implementation via grep for `is_can_forecast`/`canForecast`/`CAN FORECAST` in
`apps/api/src/test/` and `apps/web/src/test/`.
