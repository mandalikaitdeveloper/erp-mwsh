# Sidebar dan Table Export/Print Implementation Plan

> Scope execution terbaru: sidebar dan 12 dataset existing export/print saja. Task halaman tambahan dan migration indeks superseded; FULL pada checkout saat ini tetap berlaku.

> **For agentic workers:** REQUIRED SUB-SKILL: `executing-plans` untuk execution inline, atau `subagent-driven-development` bila executor dipilih sesudah mode. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sidebar mempunyai grup Inventory/PPIC, dan seluruh daftar/laporan mendukung CSV/print seluruh hasil query atau pilihan lintas halaman.

**Architecture:** Kontrak report typed per dataset berada di shared. Backend service memakai predicate, ordering, grouping dan projection yang sama dengan list, tanpa batas pagination; FE menyimpan stable IDs lintas halaman dan mengirim snapshot request. Helper lintas fitur hanya menangani selection, batas/serialisasi dan presentasi; izin/domain logic tetap di module.

**Tech Stack:** Bun, TypeScript, Hono, Prisma/PostgreSQL, Zod, TanStack Start/Query/Table, React, Shadcn, ExcelJS/helper CSV existing, browser print-preview.

---

## Execution Context

- Execution mode: `FULL EXECUTION` — user memilih `1` setelah menyetujui plan.
- Executor: `Codex — BE + FE` — user memilih `1`; consumer tracks memakai worker terpisah setelah prerequisite gate.
- Spec approved: [2026-10-08-table-export-print-design.md](../specs/2026-10-08-table-export-print-design.md).
- Context/spec commit: `772206d9`; implementation context `57740ab3`.
- Workspace: `/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN`.
- Branch: `feature/outlet-json-upload`; user melarang perpindahan branch untuk pekerjaan ini.
- Checkout: current, tidak membuat worktree. Branch `feature/table-export-print` yang sempat dibuat tidak digunakan/dihapus.
- PR #71 existing: tidak push/update/merge otomatis pada tahap plan; commit lokal dapat diteruskan pada branch yang sama ketika user meminta integrasi.
- DB/migration: Unit no-change verified. User explicitly approved additive index migration for Account/Division/Position/Address/ForecastGroup after audit; prerequisite must be tested before affected consumers.
- Shared contract handoff: setiap wave harus mempunyai tested shared commit sebelum consumer BE/FE wave tersebut.
- Ownership: controller owns plan/ledger/docs; BE owns API files; FE owns web files; shared owner owns contracts. Tidak ada worker aktif pada tahap plan.

## Global constraints dan gates

- Bun only. Baca full required skills dan affected neighbors sebelum layer; tidak mengulang brainstorming atau keputusan current checkout.
- Database verification → tested shared contract commit → BE/FE consumers. FE tidak menunggu API server berjalan.
- Shared/BE/FE logic: RED → GREEN → REFACTOR. UI presentation: browser/visual verification dan existing checks, bukan mandatory component TDD.
- R005/F005 SSOT; R009/F007 no coerce; R001/F001 no any/unchecked cast; typed ReportCell bukan unknown sebagai tipe akhir.
- D1 Prisma hanya service; R002 POST report audit metadata; R004 sendSuccess untuk JSON, CSV attachment tersendiri; R006 default Hono export.
- L1–L3/FL1–FL3, FN1/N1/N2, B1/S1/C1/C2; jangan cross-feature service imports atau dynamic model dispatcher.
- Tidak ada domain write/queue baru, kalkulasi baru atau perubahan lifecycle PO. User approved additive index migration for source-backed audit deficits; no business field or data changes.
- Query member filters dipakai juga pada report; page/take/legacy selected params bukan filter membership. Global tidak mengandung IDs.
- ALL mengembalikan seluruh hasil filter/sort. SELECTED memakai semua identifier lintas halaman, bukan current loaded rows.
- 50.000 final emitted rows, count/sizing sebelum render; 400 di atas batas, tidak truncate. Body cap 16 MiB sebelum parse; IDs max 50.000, nonempty/unique pada SELECTED.
- Unknown/deleted/ineligible selected IDs → generic 409, tidak sukses dengan subset. Izin read/field/category/owner diterapkan sebelum membership check.
- CSV importable memakai header kanonis dan seluruh required import columns; raw numbers/enums. Existing display-only mode/column picker tetap ada; annotate display-only.
- CSV UTF-8 BOM + CRLF + RFC4180, 200 text/csv, safe attachment filename. Print JSON typed; browser Save as PDF, popup dibuka synchronously, escape HTML, no opener.
- Preserve rendering/layout/identitas/grand totals existing. Jumlah dan total berasal dari report scope.
- Dua fixed approval gate tetap berlaku: security findings sebelum melanjutkan layer, code-review findings sebelum fixes/integrasi. FULL tidak menghapus gate ini.
- One controller/test slot untuk PostgreSQL `_test` dan isolated Redis. Catat owner/target/backup/command sebelum runner; tidak overlap; preload cleanup/reseed setelah exit. Host-access path yang sudah bekerja untuk DB tests, jangan ulang probe sandbox yang diketahui menolak localhost.
- Bounded checks: affected tests setiap wave; broad package gates sekali setelah source stabil. Laporan membedakan previous baseline, fresh run dan cache replay.

## File responsibility map

| File | Responsibility |
| --- | --- |
| `docs/superpowers/reviews/2026-10-08-table-export-print-verification.md` | Scope coverage, prerequisites, owner/test slot, RED/GREEN, reviews/remaining acceptance |
| `docs/testing/table-export-print-fe-uit.md` | Role/browser/network/print/CSV acceptance checklist |
| `packages/shared/src/report/report.schema.ts` | Scope/cell/column constants, typed generic schema builder, bounds |
| Existing shared scope schemas | Concrete Request report + Response report schema/DTO using actual query/ID/column types |
| `apps/api/src/lib/table-report.ts` | Pure bounds/membership helpers; no Prisma/module imports |
| Existing API scope service/shared/controller/route files | Filter reuse, unpaginated bounded read, domain projection, endpoint validation/auth/audit |
| `apps/web/src/lib/table-report-selection.ts` | Pure stable ID set and canonical filter fingerprint |
| `apps/web/src/hooks/use-table-report-selection.ts` | Controlled cross-page selection/reset by effective filter/dataset/session |
| `apps/web/src/components/ui/table/report-actions.tsx` | Reusable global/selected action buttons and busy/empty UX |
| `apps/web/src/lib/utils/table-report.ts` | Download and escaped generic list print; preserve specialized existing report renderers |
| Existing FE scope service/query/hook/component files | Typed transport/report mutations, column settings, snapshot actions, stable getRowId |
| `apps/web/src/components/ui/table/data.tsx` | Correct selected-count and selection visibility with cross-page IDs; compatibility for existing actions |
| `apps/web/src/components/layout/sidebar.config.ts` | Inventory/PPIC regrouping only |

Avoid adding a report router/module per page when existing controller/route can
carry two typed handlers. If a scope file exceeds maintainable size, extract
`<leaf>-report.service.ts`/`components/report-actions.tsx` only for report logic;
it remains part of the same feature, follows conventions, and uses `<leaf>.shared.ts`
for predicates rather than calling another feature service. Scope-specific
authorization and DTOs are never put in generic lib.

## Concrete scope registry and wave ownership

Paths below are rooted under `packages/shared/src/` (Shared),
`apps/api/src/modules/application/` (BE) and `apps/web/src/features/` (FE).
Tests mirror the module under package `src/test/` with `report` test files.

| Key | Wave | Shared source | BE prefix | FE prefix | ID | Endpoint suffix |
| --- | --- | --- | --- | --- | --- | --- |
| unit | Pilot | master/unit/unit.schema.ts | master/unit/unit | master/unit/unit | positive integer `id` | /report |
| fg | A | inventory/fg/fg.schema.ts | inventory/fg/fg | inventory/fg/fg | `slug` | /report |
| rm | A | inventory/rm/rm.schema.ts | inventory/rm/rm | inventory/rm/rm | `slug` | /report |
| supplier | A | suppliers/supplier.schema.ts | suppliers/supplier | suppliers/supplier | `slug` | /report |
| fragrance | A | suppliers/supplier.schema.ts (shared Supplier contract) | suppliers/fragrance/fragrance | suppliers/fragrance/fragrance | `slug` | /report |
| outlet | A | outlet/outlet.schema.ts | outlet/outlet | outlet/outlet | `slug` | /report |
| warehouse | A | warehouse/warehouse.schema.ts | warehouse/warehouse | warehouse/warehouse | `slug` | /report |
| fg-stock | B | inventory/fg/stock/stock.schema.ts | inventory/fg/stock/stock | inventory/fg/stock/stock | product `slug`, query fixes location/period | /report |
| fg-stock-summary | B | inventory/fg/stock/stock.schema.ts | inventory/fg/stock/stock | inventory/fg/stock/stock | product `slug`, query fixes month range | /summary/report |
| rm-stock | B | inventory/rm/stock/stock.schema.ts | inventory/rm/stock/stock | inventory/rm/stock/stock | material `slug`, query fixes location/period | /report |
| rm-stock-summary | B | inventory/rm/stock/stock.schema.ts | inventory/rm/stock/stock | inventory/rm/stock/stock | material `slug`, query fixes month range | /summary/report |
| fg-issuance | B | inventory/issuance/fg/issuance.schema.ts | inventory/issuance/fg/issuance | inventory/issuance/fg/issuance | `fg_slug` | /report |
| fg-issuance-rekap | B | inventory/issuance/fg/issuance.schema.ts | inventory/issuance/fg/issuance | inventory/issuance/fg/issuance | `fg_slug`, query fixes month/year | /rekap/report |
| rm-issuance | B | inventory/issuance/rm/issuance.schema.ts | inventory/issuance/rm/issuance | inventory/issuance/rm/issuance | `rm_slug` | /report |
| rm-issuance-rekap | B | inventory/issuance/rm/issuance.schema.ts | inventory/issuance/rm/issuance | inventory/issuance/rm/issuance | `rm_slug`, query fixes month/year | /rekap/report |
| issuance-channel | B | inventory/issuance/channel/channel.schema.ts | inventory/issuance/channel/channel | inventory/issuance/channel/channel | positive integer `id` | /report |
| forecast-fg | C | forecast/forecast.schema.ts | forecast/forecast | forecast/forecast | `fg_slug` | /report |
| forecast-others | C | forecast/forecast.schema.ts | forecast/forecast | forecast/forecast | `fg_slug`, query fixes Others scope | /report |
| forecast-rm | C | forecast/rm/rm-forecast.schema.ts | forecast/rm/rm-forecast | forecast/rm/rm | `rm_slug`, query fixes group/period | /report |
| recipe | C | forecast/recipe/recipe.schema.ts | forecast/recipe/recipe | forecast/recipe/recipe | `fg_slug` | /report |
| recipe-material | C | forecast/recipe/materials/materials.schema.ts | forecast/recipe/materials/materials | forecast/recipe/materials/materials | allocation `fg_slug`, route fixes rm_slug | /:rm_slug/report |
| forecast-group | C | forecast/settings/group.schema.ts | forecast/settings/settings | forecast/settings/settings | GUID `id` | /groups/report |
| forecast-history | C | forecast/settings/history.schema.ts | forecast/settings/settings | forecast/settings/settings | positive integer `id` | /history/report |
| po-draft | D | purchase/po/po.schema.ts | purchase/po/po | purchase/po/po | `slug`, draft/category query | /report |
| po-candidates | D | purchase/po/candidates/candidates.schema.ts | purchase/po/candidates/candidates | purchase/po/candidates/candidates | `rm_slug`, category query | /report |
| po-list | D | purchase/po/po.schema.ts | purchase/po/po | purchase/po/po | `slug`, lifecycle/category query | /report |
| po-approvals | D | purchase/po/po.schema.ts | purchase/po/po | purchase/po/po | `slug` | /approvals/report |
| po-deleted-drafts | D | purchase/po/po-deletion-audit.schema.ts | purchase/po/po | purchase/po/po-deletion-audit | GUID audit `id` | /deleted-drafts/report |
| po-discrepancy | D | purchase/discrepancy/discrepancy.schema.ts | purchase/discrepancy/discrepancy | purchase/discrepancy/discrepancy | `po_item_slug` | /report |
| user | E | user/user.schema.ts | user/user | user/user | GUID `id` | /report |
| division | E | rbac/division/division.schema.ts | rbac/division/division | rbac/division/division | GUID `id` | /report |
| position | E | rbac/position/position.schema.ts | rbac/position/position | rbac/position/position | GUID `id` | /report |
| activity-log | E | activity-log/activity-log.schema.ts | activity-log/activity-log | activity-log/activity-log | integer `id` | /report |
| address | E | me/address/address.schema.ts | me/address/address | me/address/address | GUID `id`, actor-owned | /report |

Append `/csv` and `/print` to every suffix above, with POST. Root base paths come
from existing routers, not guessed pluralization. Warehouse detail stock tabs
reuse fg-stock/rm-stock adapters with fixed location_slug. Forecast RM subgroup
tabs reuse forecast-rm. Fragrance/Import/Local Draft/PO reuse po/candidates adapters
with existing category predicates/capabilities. These are separate UI acceptance
rows even where contracts/endpoints are shared.

Registry IDs are source-backed. Task 0 confirmed material allocations aggregate
duplicate recipe lines into one row per FG; `fg_slug` is the stable identity. Stock/issuance rows already have
one product/material per query; do not introduce composite IDs there unnecessarily.
Legacy `inventory/fg/issuance` contracts are not the active module path; use
`inventory/issuance/fg` and its RM counterpart.

## Task 0: Context, prerequisites, baseline and complete scope ledger

**REQUIRED SKILL:** `feature-context-load`, `backend-database`, `backend-type-safety`, `module-documentation`, `backend-testing`, `frontend-testing`, `rbac-permissions`.

**Owner:** controller; no application edits. **Depends:** approved plan/mode.
**Files:** create verification ledger and UIT at paths in responsibility map;
read existing routes, schemas, services, list components, Prisma models/indexes,
purchase PRD/business-flow and `docs/conventions/reference-features.md`.
**Verification:** root `bun run check:bun`, `bun run check:parity --strict`,
`bun run check:workflow`, `git diff --check`; affected baseline package tests after
test slot recorded → zero unexpected failure. Read-only model inspection suffices
when no DB changes; don't run migration simply to satisfy a checkbox.

- [ ] Load approved spec/full skills, `AGENTS.md`, workflow and execution prompt;
  record selected mode/executor/current branch before writing application files.
- [ ] Use CodeGraph per registry scope; record actual root API path, permission,
  list/export/read function, public DTO, identity and columns. Confirm allocation
  identity; use aggregated `fg_slug` verified in materials.service.ts and amend
  registry before shared schema tests.
- [ ] Inspect `schema.prisma` for existing PK/unique identifier and filter/order
  indexes; document no-model/no-migration result or escalate actual deficiency.
- [ ] Record pilot baseline and available test targets without printing credentials;
  reserve one `_test`/Redis test slot and follow required backup/restore policy.
- [ ] Create one ledger row per registry key plus UI variants; columns: contract
  commit, BE/FE owner, IDs, permission, endpoint, importable/display-only, RED/GREEN,
  security/code review, UIT, remaining issue. Start statuses `not started`.
- [ ] Verify Address self-service exception: no me/address permission exists today.
  New report endpoints explicitly authenticate and apply actor ownership; never
  gate personal reports behind user-admin permissions or create an unapproved
  permission. Include the self-service exception in security evidence.

## Task 1: Sidebar Inventory/PPIC and role regression

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `rbac-permissions`, `frontend-testing`.

**Owner:** FE. **Depends:** Task 0; independent of report contracts.
**Files:** modify `apps/web/src/components/layout/sidebar.config.ts`;
test `apps/web/src/test/layout/sidebar.permissions.test.ts` and
`apps/web/src/test/layout/sidebar.active-path.test.ts`.
**Verification:** from web `bun run test src/test/layout/sidebar.permissions.test.ts src/test/layout/sidebar.active-path.test.ts`; visual sidebar later in Task 11.

- [ ] Add data-behavior assertions: inventory links occur once in Inventory group,
  Forecast links occur in PPIC, old Modules label absent, restricted user sees no
  empty/unauthorized group. Run RED before changing configuration.
- [ ] Split existing configuration at Inventory node without rebuilding children:

```ts
// Configuration shape; inventoryItem and forecastItems mean the existing literal
// nodes moved intact, not runtime dependencies or new exported symbols.
{ label: "Inventory", items: [inventoryItem] },
{ label: "PPIC", items: forecastItems },
```

- [ ] Preserve all existing permission/allOf/url/rmPlanningGroup fields; run GREEN
  and scoped conventions. Commit `feat(sidebar): separate Inventory and PPIC`.

## Task 2: Shared report contract primitives and Unit pilot contract

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `backend-testing`.

**Owner:** shared. **Depends:** Task 0 DB evidence.
**Files:** create `packages/shared/src/report/report.schema.ts`,
`packages/shared/src/report/report.schema.test.ts`; modify
`packages/shared/src/enums.ts`, `packages/shared/src/master/unit/unit.schema.ts`;
create `packages/shared/src/master/unit/unit-report.schema.test.ts`;
re-export through API `master/unit/unit.schema.ts`.
**Verification:** from shared `bun test src/report/ src/master/unit/unit-report.schema.test.ts` and `bun run check`; commit tested contract before Task 4 or 5.

- [ ] RED tests: ALL rejects selected_ids; SELECTED rejects empty/duplicate/50.001
  IDs; unit IDs must be positive integer numbers; unknown columns, nonfinite
  cells and stringified JSON numeric fields rejected; valid scope accepted.
- [ ] Add constants `REPORT_SCOPE = ["ALL", "SELECTED"] as const` in shared enums,
  `REPORT_MAX_ROWS = 50_000`, `REPORT_MAX_BODY_BYTES = 16 * 1024 * 1024`.
- [ ] Build typed selection schema using generic Zod ID/Query/Column schemas. Both
  union branches use strict object fields; default column list uses canonical keys.
  Example complete pilot shape (imports/constants defined in this task):

```ts
const unitReportQueryShape = {
  search: QueryUnitSchema.shape.search,
  sortBy: QueryUnitSchema.shape.sortBy,
  sortOrder: QueryUnitSchema.shape.sortOrder,
};
const unitReportQuery = z.object(unitReportQueryShape).strict();
const unitColumn = z.enum(["id", "slug", "name"]);
const unitReportFields = {
  query: unitReportQuery,
  columns: z.array(unitColumn).min(1).max(3)
    .refine(values => new Set(values).size === values.length).optional(),
};
export const RequestUnitReportSchema = z.discriminatedUnion("scope", [
  z.object({ ...unitReportFields, scope: z.literal("ALL") }).strict(),
  z.object({ ...unitReportFields, scope: z.literal("SELECTED"),
    selected_ids: z.array(z.number().int().positive()).min(1).max(REPORT_MAX_ROWS)
      .refine(values => new Set(values).size === values.length),
  }).strict(),
]);
export type RequestUnitReportDTO = z.input<typeof RequestUnitReportSchema>;
```

- [ ] Shared response uses flat concrete report cells, ordered columns and total:

```ts
export const ReportCellSchema = z.union([
  z.string(), z.number().finite(), z.boolean(), z.null(),
]);
export const ReportColumnSchema = z.object({
  key: z.string().min(1).max(100), label: z.string().min(1).max(150),
}).strict();
export const ResponseTableReportSchema = z.object({
  title: z.string().min(1),
  columns: z.array(ReportColumnSchema).min(1),
  rows: z.array(z.record(z.string(), ReportCellSchema)).max(REPORT_MAX_ROWS),
  total: z.number().int().nonnegative().max(REPORT_MAX_ROWS),
}).strict();
export type ResponseTableReportDTO = z.infer<typeof ResponseTableReportSchema>;
```

  Refine columns uniqueness, total===rows.length and row keys equal the column
  allowlist; preserve known specialized metadata via scope-specific Response
  schemas rather than free-form unknown fields. Unit exports concrete
  `ResponseUnitReportSchema`/DTO based on this validated shared contract.
- [ ] Number/bool query fields in later JSON report schemas use strict input
  `z.number().pipe(existingField)` / `z.boolean().pipe(existingField)` with the
  correct optional/default wrapper. Carry object-level refinements (date range,
  horizon) explicitly; do not copy only `.shape` from refined schemas and lose rules.
- [ ] Preserve existing Query exports; no RequestCreate/Update derivative exports,
  no dead Param pair, no FE schema mirror. Run GREEN/check, commit contract and
  record SHA before consumers.

## Task 3: Pure report bounds and selection/request helpers

**REQUIRED SKILL:** `backend-type-safety`, `backend-testing`, `frontend-type-safety`, `frontend-testing`.

**Owner:** BE helper + FE helper with disjoint files. **Depends:** Task 2.
**Files:** create `apps/api/src/lib/table-report.ts`,
`apps/api/src/test/lib/table-report.test.ts`,
`apps/web/src/lib/table-report-selection.ts`,
`apps/web/src/hooks/use-table-report-selection.ts`,
`apps/web/src/test/lib/table-report-selection.test.ts`,
`apps/web/src/test/hooks/use-table-report-selection.test.tsx`.
**Verification:** API pure tests use `ARCH_ONLY=1 bun test src/test/lib/table-report.test.ts`
(no DB import); web `bun run test src/test/lib/table-report-selection.test.ts src/test/hooks/use-table-report-selection.test.tsx`.

- [ ] RED: >cap throws before data load callback; selected mismatch throws generic
  ConflictError; numeric and string ID types are distinct; no arbitrary raw SQL
  fragment reaches helper. Pure helper functions contain no Prisma calls:

```ts
export const assertReportSize = (count: number): void => {
  if (!Number.isInteger(count) || count < 0 || count > REPORT_MAX_ROWS) {
    throw new BadRequestError("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
  }
};
export const assertSelectedMembership = <Id extends string | number>(
  selected: readonly Id[], found: readonly Id[],
): void => {
  const matched = new Set(found);
  if (selected.some(id => !matched.has(id))) {
    throw new ConflictError("Pilihan data berubah. Refresh dan pilih ulang.");
  }
};
```

- [ ] FE helper creates ALL/SELECTED requests from typed scope query and strips
  pagination/legacy selection only at UI boundary. Do not send page/take to strict
  new report body. New helper retains registry-native numeric IDs; mapping string
  TanStack IDs to numeric IDs uses validated lookup/parsing, not unchecked cast.
- [ ] Implement controlled selection with canonical filter fingerprint supplied
  per scope, excluding page/take/sort/column fields. Include actor/dataset context:

```ts
type SelectionState = { context: string; ids: ReadonlySet<string> };
export function replaceSelection(
  state: SelectionState, context: string, ids: Iterable<string>,
): SelectionState {
  return { context, ids: new Set(ids) };
}
export function selectionForContext(state: SelectionState, context: string): ReadonlySet<string> {
  return state.context === context ? state.ids : new Set<string>();
}
```

  Hook must expose effective empty selection in the render where context changes,
  not allow a stale action before an effect resets it. Derive `rowSelection` as
  true-only map and process TanStack updater against the full controlled map.
- [ ] Tests select 3 then 2 on another page; page/take/sort/columns retain all 5;
  membership filter/actor/tab change produces zero immediately; header deselect
  only removes active-page IDs. Canonical fingerprints treat reordered object keys
  and equal normalized defaults as equal.
- [ ] GREEN and typecheck; commit isolated helper logic.

## Task 4: Unit BE pilot — count, full data, sort and protected endpoints

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-export-csv`, `backend-testing`, `rbac-permissions`.

**Owner:** BE. **Depends:** tested Task 2 contract, Task 3 BE helper.
**Files:** modify API `master/unit/unit.{service,controller,route,schema}.ts`;
create `apps/api/src/test/master/unit/unit-report.service.test.ts` and
`apps/api/src/test/master/unit/unit-report.routes.test.ts`.
**Verification:** host-access API `bun test --serial src/test/master/unit/unit-report.service.test.ts src/test/master/unit/unit-report.routes.test.ts`; test slot recorded first.

- [ ] Create 200 fixture units with prefix `REPORT-UNIT-`, plus an unmatched unit.
  RED route/service assertions: ALL returns 200 filtered sorted rows; SELECTED
  receives 5 IDs ordered by query; unknown ID 409; 401/403; invalid ID 422.
  Assert actual res.status and parse print JSON with shared response schema.
- [ ] Extract `buildUnitWhere` and `buildUnitOrder` in same feature shared helper
  or local functions reused by listUnits and report. Keep id tie-breaker in both.
  Report uses count first and no skip/take:

```ts
// Within Unit service, with typed RequestUnitReportDTO and existing Prisma.UnitWhereInput.
const where: Prisma.UnitWhereInput = {
  ...(body.query.search ? { name: { contains: body.query.search, mode: "insensitive" } } : {}),
  ...(body.scope === "SELECTED" ? { id: { in: body.selected_ids } } : {}),
};
const count = await prisma.unit.count({ where });
assertReportSize(count);
const sortBy = body.query.sortBy ?? "name";
const sortOrder = body.query.sortOrder ?? "asc";
const orderBy: Prisma.UnitOrderByWithRelationInput[] = [
  { [sortBy]: sortOrder }, ...(sortBy === "id" ? [] : [{ id: "asc" as const }]),
];
const rows = await prisma.unit.findMany({ where, orderBy, select: { id: true, slug: true, name: true } });
if (body.scope === "SELECTED") assertSelectedMembership(body.selected_ids, rows.map(row => row.id));
```

  Use a consistent read snapshot when count/read and domain aggregate depend on
  consistency; include runtime size guard after read as defense without replacing
  preflight count. Do not fetch >cap and then filter selected IDs in memory.
- [ ] Map allowed columns to flat typed rows, validate ResponseUnitReportSchema.
  Reuse existing CSV helpers for BOM/CRLF; Unit is display-only, no fake import
  round-trip claim. Return text/csv attachment or sendSuccess 200 JSON.
- [ ] Register before dynamic ID paths; middleware ordering:

```ts
unitRoute.post("/report/csv", requirePerm(PERMISSIONS.master.unitRead),
  bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES }),
  validate("json", RequestUnitReportSchema), exportUnitReportCsvHandler);
unitRoute.post("/report/print", requirePerm(PERMISSIONS.master.unitRead),
  bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES }),
  validate("json", RequestUnitReportSchema), printUnitReportHandler);
```

  `bodyLimit` onError maps to PayloadTooLargeError 413. Handler gets validated body,
  calls service, audit metadata then response. No body/IDs logged.
- [ ] GREEN cap boundary, selected mismatch and filtered tie sorting; commit
  `feat(reports): add bounded Unit report endpoints`.

## Task 5: Shared FE controls/transport/print lifecycle and Unit pilot

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`, `rbac-permissions`, `component-refactoring` when touched component exceeds 400 lines.

**Owner:** FE. **Depends:** tested Task 2 contract and Task 3 FE helpers;
does not wait for Task 4/API runtime.
**Files:** create `apps/web/src/components/ui/table/report-actions.tsx`,
`apps/web/src/lib/utils/table-report.ts`; modify `apps/web/src/components/ui/table/data.tsx`,
`apps/web/src/features/master/unit/unit.service.ts`, `use.unit.ts`,
`components/index.tsx`; create `apps/web/src/test/master-unit/unit-report.service.test.ts`,
`unit-report.test.tsx`, `apps/web/src/test/lib/table-report.test.ts`;
extend existing `apps/web/src/test/components/table/data-table-grid.test.tsx` only
for cross-page toolbar behavioral risk, not cosmetic assertions.
**Verification:** web `bun run test src/test/master-unit/ src/test/lib/table-report.test.ts src/test/components/table/data-table-grid.test.tsx`; affected conventions/typecheck.

- [ ] RED service tests POST correct body, ALL has no IDs/page/take, SELECTED has 5
  IDs, credentials through apiFetch, response safeParse rejects malformed print,
  API errors preserved. Services have concrete Promise annotations:

```ts
export const exportReportCsv = (body: RequestUnitReportDTO): Promise<Blob> =>
  apiFetchBlob("/master/unit/report/csv", { method: "POST", json: body,
    headers: { Accept: "text/csv" } });
```

  Import `apiFetchBlob` from the existing API client; do not add a new transport.
  `printReport` reads unknown boundary then narrows with shared response.
- [ ] Add `useActionUnitReport` with explicit CSV/print mutation generics; callbacks
  injected into generic ReportActions. Capture query/columns/selection on click,
  pending ref blocks same-render double click, errors use errorAtom.
- [ ] Reusable actions expose global and selected separately:

```tsx
<ReportActions scope="ALL" count={total} busy={report.isPending}
  onCsv={exportAll} onPrint={printAll} />
<ReportActions scope="SELECTED" count={selectedIds.length} busy={report.isPending}
  onCsv={exportSelected} onPrint={printSelected} />
```

  Scope is a typed shared enum prop; caller functions build the corresponding
  validated request. Existing read permission controls exposure; preserve current
  row mutation tools and pass their current-page DTOs independently.
- [ ] DataTable shows selected tools/count using true-only full controlled IDs.
  Introduce optional `selectedCount` for report toolbar if needed; don't break
  `renderSelectedActions(selectedRows)` contract for delete/edit actions. A toolbar
  containing report actions must remain usable when no selected row is loaded
  on current page. All report actions use IDs, not selectedRows.
- [ ] Print popup opens before awaiting request, opener=null; close on 409/empty/
  failure, reuse escaped existing renderer. Download revokeObjectURL and remove
  temporary anchor. XSS, popup blocked, cancellation and double-submit tests.
- [ ] Unit selection context derives effective search + actor + dataset only;
  table `getRowId={(row) => String(row.id)}`. Render toolbar for off-page selection.
- [ ] GREEN logic; visual pilot in UIT; commit controls + pilot without waiting
  on live BE. Leave pure column presentation to browser review.

## Tasks 6–10: Consumer waves A–E

Each wave is an independent set of concrete module adapters after the shared
prerequisite. Do not make all FE consumers wait for all BE waves. Within a wave,
the controller owns shared writes until contract commit; BE/FE owners then work
on disjoint files. Same-file edits (Forecast shared/service, PO shared/service,
stock normal/summary) are serialized by one owner.

For every registry row, perform the following checked operations in order; these
are required steps, not optional templates:

1. Write failing concrete shared tests in `<scope>-report.schema.test.ts` beside
   that scope's schema, naming the actual Request/Response report exports.
2. Define per-row query/ID/column schema using Task 2 primitives and canonical
   fields. Forward ALL/SELECTED rules exactly; remove pagination from report body,
   preserve domain refinements. Run shared affected tests/check and commit.
3. Write BE RED service/route tests for that row's fixtures and actual endpoint.
   Reserve test slot; do not run overlapping dependency suites.
4. Refactor only predicate/order/projection shared with list; service full-scope
   count/load, selection match, expansion bounds and typed mapper. POST handlers,
   body cap, permission/audit and CSV/print responses follow pilot behavior.
5. Write FE RED service/hook tests for each concrete row; add apiFetch report
   functions with its DTO and `useAction<Scope>Report` mutation hook. Integrate
   shared selection/actions, filters, existing column picker and renderer.
6. Run GREEN on scoped source, document coverage; run visual scenario/endpoint
   proof once BE/FE row both ready. Commit each coherent module, not half-wired UI.

### Task 6: Wave A — FG/RM, Supplier, Outlet, Warehouse

**REQUIRED SKILL:** `feature-context-load`, `backend-dev-flow`, `frontend-dev-flow`, `backend-schema-dto`, `frontend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-export-csv`, `backend-type-safety`, `backend-testing`, `frontend-service`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`, `rbac-permissions`, `component-refactoring` for >400 lines.

**Owners:** shared → BE/FE. **Depends:** Tasks 0/2/3; reuse tested Unit pilot.
**Files:** registry A shared schemas, BE `.schema/.service/.shared/.controller/.route.ts`,
FE `.service/.queries.ts`, existing `use.<leaf>.ts` and `components/index.tsx`;
FG/RM `components/<leaf>-toolbar.tsx`, `<leaf>-export-button.tsx`, `<leaf>-print-button.tsx`;
Supplier equivalents; Warehouse `components/warehouse-card-grid.tsx`.
**Tests:** API `src/test/reports/master-reports.service.test.ts`,
`master-reports.routes.test.ts`; web `src/test/reports/master-reports.service.test.ts`,
`master-reports.test.tsx`; shared affected directory report tests.
**Verification:** API `bun test --serial src/test/reports/master-reports.service.test.ts src/test/reports/master-reports.routes.test.ts`; web `bun run test src/test/reports/master-reports.service.test.ts src/test/reports/master-reports.test.tsx`.

- [ ] Execute the six required wave steps separately for all 6 registry A rows.
- [ ] FG/RM/suppliers reuse existing exportRows mappers and import header constants;
  eliminate current-page selected print slicing. Export required import columns
  in importable mode; preserve optional forecast/commercial field permission.
- [ ] New Outlet/Warehouse reports use current public projection; joined supplied
  outlets are display-only columns. Warehouse cards get stable slug checkbox and
  same selected toolbar; paginated card list must retain IDs across page changes.
- [ ] Round-trip fixture example required per importable mapper: one valid row,
  numeric SIZE, enum token, commas/quotes/newlines and accents. CSV parse then import
  row schema safeParse all rows; record exact exported header names.
- [ ] Existing GET export/print continues ALL filter/sort behavior. Test selected
  request cannot include a trash/warehouse/supplier row outside query permission.

### Task 7: Wave B — Stock/summary, Issuance/rekap and Channel

**REQUIRED SKILL:** `feature-context-load`, `backend-dev-flow`, `frontend-dev-flow`, `backend-schema-dto`, `frontend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-export-csv`, `backend-type-safety`, `backend-testing`, `frontend-service`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`, `rbac-permissions`.

**Owners:** shared → BE/FE. **Depends:** Tasks 0/2/3 and controls Task 5.
**Files:** registry B prefix files; FE stock `components/index.tsx`,
`components/stock-summary.tsx`, `components/table/columns.tsx`,
`components/summary-table/columns.tsx`; Issuance `components/index.tsx`,
`components/rekap.tsx`, `components/table/columns.tsx`,
`components/table/rekap-columns.tsx`; Channel `components/index.tsx`.
**Tests:** API `src/test/reports/stock-issuance-reports.service.test.ts`,
`stock-issuance-reports.routes.test.ts`; web `src/test/reports/stock-issuance-reports.service.test.ts`,
`stock-issuance-reports.test.tsx` plus existing colocated stock columns tests.
**Verification:** API `bun test --serial src/test/reports/stock-issuance-reports.service.test.ts src/test/reports/stock-issuance-reports.routes.test.ts`; web `bun run test src/test/reports/stock-issuance-reports.service.test.ts src/test/reports/stock-issuance-reports.test.tsx src/features/inventory/fg/stock/components/table/__tests__/columns.test.tsx src/features/inventory/rm/stock/components/table/__tests__/columns.test.tsx`.

- [ ] Execute six wave steps for all 9 registry B rows; normal/summary/rekap are
  separate request schemas and tests even when implemented by same service file.
- [ ] Reuse existing period/location predicates and raw-SQL aggregate expressions;
  count grouped selected products before expansion. No write/adjust/lock operation.
- [ ] Dynamic warehouse/month/channel columns use actual visible column order;
  totals recomputed for report row scope. Preserve null/barcode and RM decimals.
- [ ] Warehouse detail injects fixed location_slug and same dataset context into
  existing stock report, never a client-supplied override of route scope.
- [ ] Channel positive numeric IDs; period/month/channel filter changes reset
  selected IDs, sorting/pagination retains them. Rekap reports display-only unless
  an actual canonical import contract proves round-trip.
- [ ] Tests use 200 grouped products and >cap emitted rows; report full rows cannot
  be implemented by public list with take=50.000 if its query schema clamps to 500.

### Task 8: Wave C — Forecast, Recipe/material, Groups and History

**REQUIRED SKILL:** `feature-context-load`, `backend-dev-flow`, `frontend-dev-flow`, `backend-schema-dto`, `frontend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-export-csv`, `backend-type-safety`, `backend-testing`, `frontend-service`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`, `rbac-permissions`, `component-refactoring` for >400 lines.

**Owners:** shared → BE/FE. **Depends:** Tasks 0/2/3/5.
**Files:** registry C prefix files; preserve API
`forecast/recipe/recipe-export.service.ts`, `forecast/rm/planning` internal read
helpers and snapshot helpers; FE `forecast/components/index.tsx`,
`forecast/others/components/index.tsx`, `forecast/components/csv-export-button.tsx`,
`forecast/rm/components/index.tsx`, `forecast/rm/use.planning-report.ts`,
`forecast/recipe/components/recipe-table.tsx`, `forecast/recipe/materials/components/index.tsx`,
`forecast/settings/components/group-list.tsx`, `forecast/settings/components/history-panel.tsx`.
**Tests:** API `src/test/reports/forecast-reports.service.test.ts`,
`forecast-reports.routes.test.ts`; web `src/test/reports/forecast-reports.service.test.ts`,
`forecast-reports.test.tsx` plus existing forecast/planning/recipe print tests.
**Verification:** API `bun test --serial src/test/reports/forecast-reports.service.test.ts src/test/reports/forecast-reports.routes.test.ts`; web `bun run test src/test/reports/forecast-reports.service.test.ts src/test/reports/forecast-reports.test.tsx`.

- [ ] Execute six wave steps for all 7 registry C rows; FG/Others one service but
  two UI acceptance rows. RM ALL/FFO/FP Import/FP Local separately recorded.
- [ ] Global Forecast RM options always selectedSlugs=[]; selected actions use
  full set. Others/FG print fetch full report, never `forecasts` current-page array.
- [ ] Keep engine calculations/history/safety window/horizon, PURE/DISPLAY modes
  and RM transaction snapshot semantics. Sizing includes expanded month rows.
- [ ] Recipe material allocation identity validated in Task 0; allowlist and
  commercial-access union determine columns. No restricted supplier/price leaks
  when selecting allocations from detail. Format missing calculations honestly.
- [ ] Group GUID and history numeric ID. History exports human-readable existing
  summary/status/date fields, not raw before/after or internal payload bodies.
- [ ] Tests explicitly check tied sort, legacy selected query stripped on global,
  invalid period/horizon and unauthorized commercial fields. Existing document
  prepared-by/totals/header/pagination template retained.

### Task 9: Wave D — Purchasing Draft/candidates, PO/approval/audit/discrepancy

**REQUIRED SKILL:** `feature-context-load`, `backend-dev-flow`, `frontend-dev-flow`, `backend-schema-dto`, `frontend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-export-csv`, `backend-type-safety`, `backend-testing`, `frontend-service`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`, `rbac-permissions`, `component-refactoring` for >400 lines.

**Owners:** shared → BE/FE. **Depends:** Tasks 0/2/3/5; read
`docs/App/purchase/PRD.md` and `docs/App/purchase/business-flow.md` first.
**Files:** registry D prefix files; API PO existing read/deletion/approval helper
files discovered in Task 0; FE `purchase/po/components/draft-route.tsx`,
`lifecycle-route.tsx`, `approval-route.tsx`, `po-list-table.tsx`, `po-approval-table.tsx`,
`po-deletion-audit-page.tsx`, `purchase/po/candidates/components/candidates-list.tsx`,
`purchase/discrepancy/components/discrepancy-table.tsx`, `discrepancy-route.tsx`.
**Tests:** API `src/test/reports/purchase-reports.service.test.ts`,
`purchase-reports.routes.test.ts`; web `src/test/reports/purchase-reports.service.test.ts`,
`purchase-reports.test.tsx` and existing category/capability route regression.
**Verification:** API `bun test --serial src/test/reports/purchase-reports.service.test.ts src/test/reports/purchase-reports.routes.test.ts`; web `bun run test src/test/reports/purchase-reports.service.test.ts src/test/reports/purchase-reports.test.tsx src/test/purchase/po/routes.test.ts`.

- [ ] Execute six wave steps for all 6 registry D rows. Draft and PO-list reuse
  report contract but apply their actual lifecycle/status query independently.
- [ ] Fragrance/Import/Local variants retain category capability predicates.
  Approvals use approval visibility, not generic PO read alone; deletion audit
  respects the existing audit projection and authorization.
- [ ] Candidate IDs are rm_slug and reset when category/tab filter changes;
  discrepancies are po_item_slug, not PO slug; deleted audit uses GUID audit ID.
- [ ] Count and sort service read data, no writes to status/payments/receipt/draft.
  Individual PO print template and form line-item tools unchanged.
- [ ] Purchasing reports display-only unless exact actual importer exists; preserve
  money/quantity precision and category-filtered totals. Cannot use union read
  permission to fetch records from categories actor lacks.
- [ ] Test 200 matched orders + other category decoys, mixed-category selected
  409/403, approval actor eligibility, audit internal-field exclusion, candidate
  5 cross-page IDs and discrepancy multiple items of the same PO.

### Task 10: Wave E — User/RBAC, Activity and personal addresses

**REQUIRED SKILL:** `feature-context-load`, `backend-dev-flow`, `frontend-dev-flow`, `backend-schema-dto`, `frontend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-export-csv`, `backend-type-safety`, `backend-testing`, `frontend-service`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`, `rbac-permissions`.

**Owners:** shared → BE/FE. **Depends:** Tasks 0/2/3/5.
**Files:** registry E prefix files; FE `user/components/index.tsx`,
`rbac/division/components/index.tsx`, `rbac/position/components/index.tsx`,
`activity-log/components/index.tsx`, `me/address/components/index.tsx` and scope hooks.
**Tests:** API `src/test/reports/admin-personal-reports.service.test.ts`,
`admin-personal-reports.routes.test.ts`; web `src/test/reports/admin-personal-reports.service.test.ts`,
`admin-personal-reports.test.tsx`.
**Verification:** API `bun test --serial src/test/reports/admin-personal-reports.service.test.ts src/test/reports/admin-personal-reports.routes.test.ts`; web `bun run test src/test/reports/admin-personal-reports.service.test.ts src/test/reports/admin-personal-reports.test.tsx`.

- [ ] Execute six wave steps for all 5 registry E rows. Address cards get checkboxes
  and report tools without replacing add/edit/default controls.
- [ ] User/division/position report inherits respective read/manage scope. Report
  outputs display-only columns, never password/hash/token, permission bypass or
  arbitrary relation projection. User public account fields only.
- [ ] Activity log IDs numeric; maintain effective search/user/activity/time filters.
  Report audit metadata is written after snapshot data read, so its own new log
  entry does not accidentally alter count/result in the same report.
- [ ] Address report explicitly authenticates per route, resolves actor account to
  user using existing me.shared identity helper and filters by owner in service.
  Never accept user_id/owner from body. Existing self-service has no permission
  registry key: document the exception rather than requiring user-admin role.
- [ ] Test cross-user selected ID → generic 409, anonymous → 401, ordinary active
  user own address report succeeds; no new organization/tenant assumptions.

## Task 11: Security review, API documentation and acceptance evidence

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `rbac-permissions`, `module-documentation`, `frontend-testing`, `frontend-ui-design`.

**Owner:** controller + each track. **Depends:** stable implemented waves.
**Files:** create
`docs/superpowers/reviews/2026-10-08-table-export-print-be-security-evidence.md`,
`2026-10-08-table-export-print-fe-security-evidence.md`; update ledger/UIT;
scope API README/frontend-integration docs and existing global Postman collection.
**Verification:** root `bun run check:security`, `bun run check:workflow`;
API `bun run postman:validate`; actual endpoint/response parse tests from waves.

- [ ] Review every new route for explicit permission/body/schema; special Address
  authentication/ownership exception recorded with tests. Check PO capabilities,
  selected membership, chunked bind limits and pre-render size guard.
- [ ] Review print XSS, popup lifecycle, token/env/storage/redirect unchanged,
  response correlation and field allowlists; no raw request/ID list logs.
- [ ] Present BE/FE security findings and STOP at fixed gate for user go-ahead
  before next layer/fixes. Record approval by track.
- [ ] Update actual per-scope endpoint docs with SSOT schema links, status/error
  matrix and importable/display-only behavior; Postman upsert without root rewrite.
- [ ] UIT runs global take=25/200, 3+2 selection, sort/take change, filter reset,
  off-page toolbar, 409 deleted ID, role gates, empty/error/cap and print pagination.
  Cover each wave representative plus every materially distinct variant/capability.
- [ ] Ask browser/external tool confirmation only where frontend-testing requires;
  missing answer records skipped instead of claiming visual acceptance. Manually
  open representative CSV of each distinct serializer/importable shape in Excel
  macOS before merge, proving BOM, accents and numeric cells.

## Task 12: Final tests, whole-branch review and delivery

**REQUIRED SKILL:** `backend-testing`, `frontend-testing`, `backend-code-review`, `frontend-code-review`, `requesting-code-review`, `verification-before-completion`, `finishing-a-development-branch`.

**Owner:** controller; one DB/Redis runner at a time. **Depends:** Task 11 fixed
security approvals and all registry rows implemented/verified.
**Files:** verification ledger/UIT/security evidence/this plan; no new application
logic unless review finds a concrete defect handled with RED/GREEN.
**Verification:** commands below, once per stable relevant scope; exit 0 required.

- [ ] Run affected report tests first; inspect logs and cleanup completion.
- [ ] Shared `bun run gate`; API `bun run gate` and real report route/service suite
  `bun test --serial src/test/reports/ src/test/master/unit/unit-report.service.test.ts src/test/master/unit/unit-report.routes.test.ts`.
- [ ] Web `bun run gate`, `bun run test:ui`, `bun run build`; all new colocated
  logic/hook tests included in existing partition, never dropped to get pass.
- [ ] Root `bun run check:parity --strict`, `bun run check:workflow`,
  `bun run check:security`, `git diff --check` and API Postman validation.
- [ ] Review current diff against full spec with BE/FE skills. Scope ledger must
  have no omitted dataset/card variant; previous Outlet review evidence does not
  count as review of new report code. Fixed code-review gate: present findings and
  wait for explicit user approval before fixes/integration.
- [ ] Record passing commands/content SHA, available browser/Excel evidence,
  skipped optional external checks and test-slot release. K6 runs only on explicit
  request; no unsolicited load on operational data.
- [ ] Commit coherent wave/final evidence only after required gate; push/PR update
  when authorized. User's current branch choice persists; do not switch/merge
  main or append this work to remote PR #71 without requested integration.
- [ ] Report implemented behaviors, tests and material acceptance limits. Ready
  to merge requires current CI and branch requirements, not local gate alone.

## Self-review and execution handoff

Coverage: sidebar Task 1; full-scope/selection/query/cap/contracts Tasks 2–5;
all list/report rows Tasks 6–10; compatibility/import headers/column settings
within each wave; permissions/data exposure/CSV/PDF acceptance Tasks 11–12.
Shared prerequisites precede both consumers; contract wave ownership avoids
same-file concurrent edits. Logic vs presentation testing separated throughout.

Plan authored only; no application code, fixtures, runner or shared schema added
in this phase. User must review/approve plan, then choose:
1. FULL EXECUTION — continue until complete, retaining fixed review gates.
2. STEP-BY-STEP — wait for approval at each layer.

After mode, choose executor. Until those choices are recorded, execution remains
blocked by workflow; prior task's mode/executor does not apply to this new task.

## Approved prerequisite amendment — additive report indexes

User chose “Tambahkan migration indeks yang diperlukan” after source audit.

**REQUIRED SKILL:** `backend-database`, `backend-testing`, `backend-type-safety`.

Owner report_indexes; files schema.prisma index declarations, one additive SQL migration, scoped migration test. Verify actual list predicates, no duplicate existing indexes, RED/GREEN source tests and isolated migration integration via controller exclusive DB slot with backup/restore. Verification: `bun test --serial src/test/migration/<actual-new-test>.test.ts` after target validation; actual filename recorded on handoff. No affected wave consumer forks until migration/generation/shared handoff passes. Unit pilot no-model-change prerequisite is already verified independently.
