# FG `is_others`: Remove from ForecastGroup, Add to FinishGood (RM-parity)

**Date:** 2026-08-07
**Branch:** `feature/fg-forecast-is-others`
**Status:** Approved for planning

## Background

Two separate, unrelated `is_others` concepts exist in the forecast domain today:

1. **`ForecastGroup.is_others`** (group-level flag, FG side only) — marks a
   forecast group as the catch-all "Others" bucket. Confirmed dormant for
   actual calculation: `runForecastEngine` (`forecast.engine.ts`) never reads
   it, nor `distribution_percentage`/`safety_percentage`/`forecast_role`/
   `mirror_source_fg_id` — the whole `ForecastGroup` structure only feeds
   group management CRUD, the bootstrap-suggestion engine, and the
   diagnostics engine (all settings-UI concerns), consistent with the
   PERCENTAGE engine being disabled (commit `cc4d5cd`).
2. **`RawMaterial.is_others`** (per-entity flag, RM side, shipped on branch
   `feature/rm-forecast-is-others`) — a plain boolean tag on the RM master
   record, decoupled from Forecast RM (which shows/processes all active RM
   unconditionally) and used only to gate RM Issuance eligibility.

This spec does two independent things:

- **Part A** — remove `ForecastGroup.is_others` specifically (confirmed:
  *only* this field, not the rest of grouping/role/mirror/distribution/
  bootstrap/diagnostics, which all stay as-is).
- **Part B** — add a new `FinishGood.is_others` field, built to be
  structurally identical to `RawMaterial.is_others`: same DB shape, same
  CRUD wiring, same bulk-toggle endpoint, same form checkbox/table column/
  bulk-action UI, same import/export/sheet-sync column, same non-gating
  relationship to Forecast FG. ("Samakan seperti RM saja sehingga konsisten
  dari mulai BE dan FE" — confirmed.)

Parts A and B are independent (different fields, different models) and can
be built/tested in either order, but share one plan since they're one
conversation's ask and touch the same settings module area.

## Decisions (confirmed with user)

1. **Part A scope**: only `ForecastGroup.is_others` is removed. `name`,
   `forecast_role` (ANCHOR/MIRROR/FULL_ATOM/INDEPENDENT), `mirror_source_fg_id`,
   `distribution_percentage`, `safety_percentage`, the bootstrap-suggestion
   engine, the diagnostics engine, and the "FG Grouping" settings tab all stay.
2. **Part A data**: existing `ForecastGroup` rows lose the column; no backfill
   needed (same "kesalahan flow, gapapa reset" stance as the RM change).
3. **Part B shape**: `FinishGood.is_others` (Boolean, default false) — a new,
   independent per-FG field, not derived from or related to `ForecastGroup`
   membership.
4. **Part B parity with RM**: full BE→FE parity with the already-shipped RM
   pattern — schema field, service CRUD wiring, a dedicated bulk-toggle
   endpoint (mirroring RM's `PATCH /forecast-eligibility`), FE form checkbox,
   table column, bulk-action buttons, CSV import/export column, Google Sheet
   sync column.
5. **Part B does not gate Forecast FG**: same as RM — Forecast FG (read/run)
   continues to show/process FG based on existing eligibility (`deleted_at`
   + `status IN (ACTIVE, FAVOURITE)`), unaffected by `is_others`. FG has no
   existing per-entity eligibility flag to re-point (unlike RM→Issuance), so
   there is no BE consumer to wire up beyond the new field itself — it's a
   tag for a future calculation feature, out of scope here (same deferral as
   RM's spec).

## Non-goals

- No change to `ForecastRole`, mirror/anchor role logic, `distribution_percentage`,
  `safety_percentage`, the bootstrap-suggestion engine's role-resolution logic
  (`resolveRole`, `isOthersCategorySlug`, `OTHERS_CATEGORY_SLUGS` all stay —
  `isOthersCategorySlug` keeps being used for per-member role suggestion,
  independent of the group-level flag being removed).
- No new "FG Grouping"-style group system for the new `is_others` (Part B is
  RM-style: a flat per-entity boolean, no grouping).
- No gating of Forecast FG display/run by `is_others` (Part B, decision 5).
- No new calculation logic consuming `is_others` on either side — pure
  structural parity + a tag field, calc logic is future/separate work.
- `AMBIGUOUS_SUGGESTION` diagnostic code itself stays (still used by
  `resolveRole` for unrelated size/metadata ambiguity) — only the specific
  `is_others`-mismatch diagnostic check is removed.

## Design — Part A: remove `ForecastGroup.is_others`

### Database
`apps/api/prisma/schema.prisma` — `ForecastGroup` model: drop `is_others
Boolean @default(false)` and its composite index `@@index([is_others,
updated_at])`. One migration: `ALTER TABLE forecast_groups DROP COLUMN
is_others;` + drop the index.

### Shared schema (`@erp/shared`)
- `packages/shared/src/forecast/settings/group.schema.ts`: remove `is_others`
  from `RequestForecastGroupSchema`, `ResponseForecastGroupSummarySchema`,
  `ResponseForecastGroupSchema`.
- `packages/shared/src/forecast/settings/bootstrap.schema.ts`: remove
  `is_others` from `RequestForecastBootstrapCandidateSchema` and
  `ResponseForecastBootstrapCandidateSchema`.
- `packages/shared/src/forecast/settings/history.schema.ts`: remove
  `is_others` from `groupSnapshotSchema` and `bootstrapGroupSchema` (both
  branches of `ForecastConfigSnapshotSchema`'s discriminated union).

### Backend (`apps/api`)

**`settings.service.ts`** — every `is_others` reference removed:
- `groupSnapshot()`: drop `is_others` from the snapshot shape.
- `responseGroup()` / `responseGroupSummary()`: drop from the DTO mapping;
  `diagnoseForecastGroup()` call drops `is_others` from the group object
  passed in.
- `hasStructureDiff()`: drop the `existing.is_others !== data.is_others`
  comparison from the permission-diff check (name + member-set changes still
  gate `canManageStructure`).
- `persistGroup()`: drop `is_others` from `data` param shape, the
  create/update Prisma payloads, and both before/after `groupSnapshot()`
  calls.
- `createGroup()` / `updateGroup()`: drop `is_others: data.is_others` from
  the `persistGroup` call args.
- `deleteGroup()`: drop `is_others: group.is_others` from the `before`
  snapshot.
- `confirmBootstrap()`: drop `isOthers`/`is_others` from the `candidates`
  mapping, the `forecastGroup.createManyAndReturn` payload, and the
  `BOOTSTRAP` history snapshot.
- `listGroups()`'s raw-SQL aggregate: drop the `JOIN forecast_groups g ON
  g.id = p.forecast_group_id` (only there for `g.is_others` — no other `g.*`
  column is read in that CTE), drop `g.is_others` from the `member_flags`
  SELECT list, drop `othersCategoryPatterns` and the whole
  `is_others_mismatch_count` computed column, and remove that term from the
  `warning_count` sum. Drop the now-unused `OTHERS_CATEGORY_SLUGS` import
  (the file's only other bootstrap-engine imports, `suggestForecastGroups`
  and `normalizeForecastGroupName`, stay).

**`settings.bootstrap.engine.ts`** — `suggestForecastGroups()`: drop the
`is_others: sortedMembers.some(...)` line from the candidate object it
builds. `isOthersCategorySlug()` itself is untouched — `resolveRole()` still
calls it for per-member role suggestion.

**`settings.diagnostics.engine.ts`** — `ForecastDiagnosticGroup` type drops
`is_others` from its `Pick<ResponseForecastGroupDTO, ...>`. `diagnoseForecastGroup()`
drops the `suggestedIsOthers`/`AMBIGUOUS_SUGGESTION`/`field: "is_others"`
block (lines around the current `group.is_others !== suggestedIsOthers`
check). The `isOthersCategorySlug` import stays if still used elsewhere in
the file (verify at implementation time — if this was its only use in this
file, drop the import).

### Frontend (`apps/web`)
- `group-workspace.tsx`: drop `is_others` from the `nameForm` shape/defaults,
  the create/update mutation payloads, the reload-latest reset, and the
  "Grup Others" `Switch`/`Label` block entirely.
- `bootstrap-preview-dialog.tsx`: drop `is_others` from `requestCandidates`
  mapping and the per-candidate "Others" `Switch` in the group card.
- `group-list.tsx`: drop the `g.is_others && <StatusPill>Others</StatusPill>`
  badge.
- `history-snapshot-diff.tsx`: drop the `group:type` row (GROUP snapshot) and
  the `bootstrap:${group.name}:type` row (BOOTSTRAP snapshot) from
  `snapshotRows()`.

## Design — Part B: add `FinishGood.is_others` (RM-parity)

### Database
`apps/api/prisma/schema.prisma` — `FinishGood` model: add `is_others
Boolean @default(false)` + `@@index([is_others, deleted_at])` (same shape as
`RawMaterial.is_others`'s index — FG master-list filtering will query
`deleted_at` + `is_others` together, same as RM's `buildRMWhere`).

### Shared schema (`@erp/shared`)
`packages/shared/src/inventory/fg/fg.schema.ts`:
- `RequestFGSchema` + its manually-written `RequestFGDTO` type: add
  `is_others: z.boolean().optional().transform((v) => v ?? false)` /
  `is_others?: boolean`.
- `ResponseFGSchema`: add `is_others: z.boolean()`.
- `QueryFGSchema` + its manual `QueryFGDTO` type: add `is_others:
  queryBool.optional()` / `is_others?: boolean`.
- New `RequestFGBulkForecastSchema` (mirrors RM's
  `RequestRMBulkForecastSchema`): `{ slugs: z.array(z.string().trim().min(1)).min(1).max(500),
  is_others: z.boolean() }.strict()`, exported `RequestFGBulkForecastDTO`.

`packages/shared/src/inventory/fg/import/import.schema.ts`:
- `FG_IMPORT_HEADERS`: add `others: "OTHERS"`.
- `FGImportRowSchema`: add the `OTHERS` column with the same
  TRUE/FALSE-string preprocessor pattern RM's `importOthers` uses.
- `FGImportPreviewRow`: add `is_others: boolean | undefined`.
- `FG_SHEET_HEADERS` array: append `FG_IMPORT_HEADERS.others` (RM's sheet
  column list is driven by `rmToDataRow`, not a similar exported array — FG's
  `FG_SHEET_HEADERS` is the one place the sheet header order is declared, so
  it must be extended here for the column to round-trip).

### Backend (`apps/api`)

**`fg.service.ts`**:
- `mapFGResponse()`: add `is_others: fg.is_others`.
- `buildFGWhere()`: add `...(typeof query.is_others === "boolean" ?
  { is_others: query.is_others } : {})`.
- `create()`: add `is_others: data.is_others ?? false` to the
  `finishGood.create` data.
- `update()`: destructure `is_others` out of `data` alongside the other
  scalar fields already spread into `fgFields` (it already flows through
  `...fgFields` into `finishGood.update` since it's a direct `FinishGood`
  column, same as e.g. `name` — no special-casing needed, unlike the
  `forecast_param`-nested fields).
- New exported `setForecastEligibility(slugs: string[], isOthers: boolean,
  actorEmail: string): Promise<{ affected: number }>` — same shape as RM's:
  `findMany` active FGs by slug, `updateMany` set `is_others` +
  `updated_by`, enqueue a sheet-sync upsert per affected FG (via
  `enqueueFGSheetSync`, RM's equivalent of `enqueueRMSheetSync`).
- Export row mapper (`resolveFGExportRows`): add `others: fg.is_others ?
  "TRUE" : "FALSE"` to the row object, matching the renamed-and-added
  `RM_EXPORT_ALL_HEADERS` pattern — FG's export headers come from
  `EXPORT_ALL_HEADERS`/`EXPORT_COLUMN_KEYS` (`./import/import.schema.js`,
  BE-local, re-exports shared `FG_IMPORT_HEADERS` the same way RM's does),
  so once the shared `FG_IMPORT_HEADERS.others` exists this key falls out
  automatically the same way RM's did.

**`fg.controller.ts`**: new `setForecastEligibilityHandler` (verbatim
pattern from RM's), reading `RequestFGBulkForecastDTO`, calling
`fgService.setForecastEligibility`, `logActivity("UPDATE", ...)`,
`sendSuccess(c, data, 200)`.

**`fg.route.ts`**: new route `fgRoute.patch("/forecast-eligibility",
requirePerm("inventory:fg:write"), validate("json",
RequestFGBulkForecastSchema), setForecastEligibilityHandler)` — placed
alongside the other specific-path routes (before `/:slug`, same ordering
constraint the file already documents for `/export`, `/export/print`).

**`sheet.utils.ts`** (`fgToDataRow`): append `fg.is_others ? "TRUE" :
"FALSE"` as the next column (after `I: DISTRIBUTION`), matching the
extended `FG_SHEET_HEADERS`.

**FG import service** (`apps/api/src/modules/application/inventory/fg/import/import.service.ts`
— confirmed path, siblings `import.route.ts`/`import.controller.ts`/
`import.schema.ts` follow the same layout as RM's import module): thread the
new `OTHERS` column through the same header-index / row-mapping /
preview-row pattern RM's import service uses for `CAN FORECAST` → now
`OTHERS`.

### Frontend (`apps/web`)

**`apps/web/src/features/inventory/fg/fg.schema.ts`**: re-exports
`RequestFGSchema`/`QueryFGSchema`/`ResponseFGSchema` from `@erp/shared` as-is
and separately declares `RequestFGSchemaForm = RequestFGSchema.extend({...
FE-only stricter name/code validation})` — `is_others` needs **no edit
here**, it flows in automatically via both the re-export and the `.extend()`
(which only tightens two unrelated fields).

**`apps/web/src/features/inventory/fg/fg.service.ts`**: add `is_others:
q.is_others` to `toParams()`'s projection (alongside `trash`, `search`,
etc.), and add `export const bulkForecast = (body: RequestFGBulkForecastDTO):
Promise<{ affected: number }> => apiFetch(\`${BASE}/forecast-eligibility\`, {
method: "PATCH", json: body });` — verbatim shape of RM's `bulkForecast` in
`rm.service.ts`.

**`apps/web/src/features/inventory/fg/use.fg.ts`**: add a `bulkForecast`
mutation to `useActionInventoryFG()` (the file's existing bulk-action hook —
already holds `changeStatus`/`remove`/`restore`/`clean`/`exportCsv`/`printAll`,
so `bulkForecast` joins that same returned object): `useMutation<{ affected:
number }, ApiClientError, RequestFGBulkForecastDTO>({ mutationKey:
["inventory.fg", "forecast-eligibility"], mutationFn: (body) =>
fgService.bulkForecast(body), onSuccess: ... invalidate(), onError: ... })` —
same shape as RM's, using the hook's existing `invalidate()` closure
(`["inventory.fg"]` + `["master.fg"]` query-key invalidation already
defined at the top of `useActionInventoryFG`).

**`apps/web/src/features/inventory/fg/components/form/create.tsx`** /
**`.../form/edit.tsx`**: add `is_others: false` to the form's
`defaultValues` (and to `edit.tsx`'s `form.reset()` FG-loaded values, as
`fg.is_others ?? false`), add a `Checkbox` + label ("Others") below the
existing planning-fields block, `id="fg-create-others"` /
`id="fg-edit-others"`, same `checked={form.watch("is_others")}` /
`onCheckedChange` wiring as RM's.

**`apps/web/src/features/inventory/fg/components/table/columns.tsx`**: add
an `is_others` column (id `"is_others"`, header "OTHERS", AKTIF/NONAKTIF
pill cell) — same shape as RM's `is_can_forecast`-turned-`is_others` column,
positioned near the other forecast-adjacent columns (`canViewForecast`
gated block) since visibility already follows `PERMISSIONS.inventory.fgForecastRead`
the same way RM's forecast column doesn't require a separate permission
check — verify at implementation time whether FG's new column should be
gated behind `canViewForecast` (consistent with the existing forecast
columns) or always visible (RM's is always visible, ungated by permission).
Default to RM's behavior (always visible) unless FG's existing pattern
strongly suggests otherwise — flag for a quick confirm during plan review if
ambiguous.

**`apps/web/src/features/inventory/fg/components/index.tsx`**: add the same
two-button bulk-action block RM's `RMList` has ("Tandai Others"/"Batal
Others"), wired to the new `bulkForecast` mutation from `useActionInventoryFG`,
inserted into the existing `hasSelected` action bar (which today only has a
"Print PDF" bulk action) — same `disabled={bulkForecast.isPending}` pattern.

## Testing

**Part A** — existing group/bootstrap/diagnostics/history tests referencing
`is_others` need the field removed from fixtures and assertions (find via
grep across `apps/api/src/test/forecast/settings/**` and
`apps/web/src/test/forecast/settings/**`). Behavior-changing assertions to
update, not just rename-delete:
- `settings.diagnostics.test.ts` (or equivalent): the `AMBIGUOUS_SUGGESTION`/
  `is_others`-mismatch case is removed — its test case (if any) is deleted,
  not renamed.
- `settings.service.test.ts` `listGroups`/`warning_count` tests: any
  assertion expecting a warning count to include the is_others-mismatch
  contribution needs its expected count adjusted.
- `hasStructureDiff` test (if present): the is_others-triggers-permission-gate
  case is removed.

**Part B** — mirrors RM's Task 5/6 TDD split:
- FG master CRUD tests (`fg.service.test.ts`, `fg.routes.test.ts` or
  equivalent): add `is_others` fixture coverage (create/update/list-filter),
  same shape as RM's.
- New `setForecastEligibility` service + route test, mirroring RM's
  `rm.service.test.ts`/`rm.routes.test.ts` bulk-forecast coverage.
- No Forecast-FG-side test changes needed (Part B doesn't touch the
  Forecast FG read/run path — decision 5).

## SOP Compliance — Backend

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | All `is_others` additions/removals happen in `packages/shared/src/forecast/settings/*.schema.ts` and `packages/shared/src/inventory/fg/*.schema.ts` (the SSOT); `apps/api/.../fg.schema.ts` only re-exports. |
| Schema 4-pair + Iron Law (R005) | Yes | Part A removes fields from existing Request/Response schemas (no pair added/removed). Part B adds fields to existing Request/Response/Query schemas and one new bulk-action schema (`RequestFGBulkForecastSchema`) — mirrors RM's `RequestRMBulkForecastSchema`, itself not one of the 4 canonical pairs but an established precedent for a bulk-mutation-only schema; no derived `RequestCreate*`/`RequestUpdate*` introduced. |
| Mutation handler logActivity (R002) | Yes | New `setForecastEligibilityHandler` (Part B) calls `logActivity`, matching every other FG mutation handler. |
| ≥2 mutations → $transaction (R003) | N/A | `setForecastEligibility` is a single `updateMany` (no multi-step transaction, same as RM's). Part A's removals touch existing `$transaction` blocks (`persistGroup`, `confirmBootstrap`) only by deleting fields from already-transactional writes — no new multi-mutation function introduced. |
| Single mutation try/catch (R007) | N/A | `updateMany` never raises P2025/P2002 — same reasoning as RM's `setForecastEligibility`. |
| ApiResponse not c.json (R004) | Yes | New handler uses `sendSuccess`, matching every existing FG handler in the same file. |
| Route default export (R006) | N/A | `fg.route.ts` already `export default`s; the new route is added to the existing Hono instance, no new route file. |
| DB-isolation — only service touches prisma (D1) | Yes | All new/changed Prisma calls (`fg.service.ts`, `settings.service.ts`) stay in service-layer files; controllers only call service functions. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | N/A | No new files beyond schema/service/controller/route edits within the existing `fg`/`forecast/settings` module structure; no cross-feature service imports introduced. |
| Index design (backend-database) | Yes | Part A drops `@@index([is_others, updated_at])` (dead once the column is gone). Part B adds `@@index([is_others, deleted_at])` on `FinishGood`, named for and used by the new `buildFGWhere` `is_others` filter — same pattern as RM's index. |
| Raw SQL safety (backend-service §B) | Yes | Part A's `listGroups` raw-SQL edit only removes a `JOIN` + selected columns from an existing parametrized `Prisma.sql` template — no new interpolation, no `$queryRawUnsafe`. |
| HTTP status codes (backend-controller-routes) | Yes | New endpoint returns 200 via `sendSuccess`, matching RM's `/forecast-eligibility` (PATCH, 200). |
| Type safety — no any, Record<string, any>, bare Function (R001) | Yes | All new/changed fields keep explicit `boolean` typing; no `any`/`unknown` introduced. |
| Testing — unit + integration (backend-testing) | Yes | See Testing section — Part A fixture/assertion updates + deletions, Part B new unit (service) + integration (route) coverage for `setForecastEligibility`, mirroring RM's existing test shape. |
| Import pipeline (backend-import-pipeline) | Yes | FG's import service already follows the BullMQ/Redis pattern (mirrors RM's) — Part B threads one new column (`OTHERS`) through the existing header-index/row-mapping pipeline, no new pipeline mechanics. |
| Export CSV (backend-export-csv) | Yes | FG CSV export column `others` keeps header parity with the new `FG_IMPORT_HEADERS.others` for round-trip consistency, same mechanism as RM's `canForecast`→`others` rename. |

## SOP Compliance — Frontend

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | Yes | New/removed `is_others` usages keep explicit `boolean` typing throughout forms/table/query mapping, matching RM's pattern. |
| Return type `unknown` — use specific DTO (F006) | N/A | No function return type shapes change beyond an added/removed field on already-DTO-typed returns. |
| Mutation-hook naming (F002) | Yes | New FG `bulkForecast` mutation lives inside `useActionInventoryFG` (an `useAction*`-style hook per RM's precedent), not a bare top-level `use[X]`. |
| Component ≤400 lines (F003, advisory) | Yes | Touched files (`create.tsx`, `edit.tsx`, `columns.tsx`, `index.tsx`, `group-workspace.tsx`, `bootstrap-preview-dialog.tsx`, `group-list.tsx`, `history-snapshot-diff.tsx`) are edited in place; verify line counts at implementation time, none are expected to cross 400 from these additive/subtractive field-level changes. |
| useMutation explicit generic (F004) | Yes | New `bulkForecast` mutation declares an explicit `<{ affected: number }, ApiClientError, RequestFGBulkForecastDTO>` generic, matching RM's `bulkForecast`. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | Yes | `is_others` is added directly to the shared `@erp/shared/inventory/fg/fg.schema` types; no local FE `z.object` mirror introduced. FE's existing `RequestFGSchemaForm` (if it exists as a `.extend()`) inherits the field automatically — verified at implementation time, not re-declared. |
| No cross-feature .service.ts import (FS1) | N/A | No new cross-feature imports — all edits are within the `inventory/fg` and `forecast/settings` features respectively. |
| Layer direction (FL1-FL3) | N/A | Edits stay within existing schema→service→queries/hooks→components layering per feature; no new upward imports. |
| Leaf-prefix naming (FN1) | N/A | No new files created. |

## Files touched (inventory)

**Backend — Part A (remove)**
- `apps/api/prisma/schema.prisma` (+ migration)
- `apps/api/src/modules/application/forecast/settings/settings.service.ts`
- `apps/api/src/modules/application/forecast/settings/settings.bootstrap.engine.ts`
- `apps/api/src/modules/application/forecast/settings/settings.diagnostics.engine.ts`
- `packages/shared/src/forecast/settings/group.schema.ts`
- `packages/shared/src/forecast/settings/bootstrap.schema.ts`
- `packages/shared/src/forecast/settings/history.schema.ts`

**Frontend — Part A (remove)**
- `apps/web/src/features/forecast/settings/components/group-workspace.tsx`
- `apps/web/src/features/forecast/settings/components/bootstrap-preview-dialog.tsx`
- `apps/web/src/features/forecast/settings/components/group-list.tsx`
- `apps/web/src/features/forecast/settings/components/history-snapshot-diff.tsx`

**Backend — Part B (add)**
- `apps/api/prisma/schema.prisma` (same migration as Part A, or a second one
  — decide at plan time; both touch `schema.prisma` in the same feature)
- `apps/api/src/modules/application/inventory/fg/fg.service.ts`
- `apps/api/src/modules/application/inventory/fg/fg.controller.ts`
- `apps/api/src/modules/application/inventory/fg/fg.route.ts`
- `apps/api/src/modules/application/inventory/fg/sheet/sheet.utils.ts`
- `apps/api/src/modules/application/inventory/fg/import/import.service.ts` (path
  verified at implementation time)
- `packages/shared/src/inventory/fg/fg.schema.ts`
- `packages/shared/src/inventory/fg/import/import.schema.ts`

**Frontend — Part B (add)**
- `apps/web/src/features/inventory/fg/fg.schema.ts`
- `apps/web/src/features/inventory/fg/fg.service.ts`
- `apps/web/src/features/inventory/fg/use.fg.ts`
- `apps/web/src/features/inventory/fg/components/form/create.tsx`
- `apps/web/src/features/inventory/fg/components/form/edit.tsx`
- `apps/web/src/features/inventory/fg/components/table/columns.tsx`
- `apps/web/src/features/inventory/fg/components/index.tsx`

**Tests** — enumerated during implementation via grep for `is_others` in
`apps/api/src/test/forecast/settings/**` (Part A) and a fresh grep for FG
master-data test files (Part B, mirroring RM's `rm.service.test.ts`/
`rm.routes.test.ts` coverage list).
