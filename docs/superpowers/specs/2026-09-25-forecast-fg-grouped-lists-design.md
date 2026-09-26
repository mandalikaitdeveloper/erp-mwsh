# Forecast and Finished Good Grouped Lists Design

**Date:** 2026-09-25
**Branch:** `feature/forecast-fg-grouped-lists`
**Status:** Approved design
**Scope:** Present Forecast and Master Finished Good rows in Forecast Settings group order, expose group membership in both list contracts, and seed deterministic production-derived groups.

## 1. Problem and Verified Baseline

The current Forecast and Master FG screens are ordinary paginated row tables, but neither list exposes the Forecast Settings group that already relates the products. Forecast currently pages IDs by `need_produce`, FG code, or status and then restores that ID order (`apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts:102-162`). Master FG directly applies only the requested FG sort key (`apps/api/src/modules/application/inventory/fg/fg.service.ts:91-125`). Their response contracts consequently contain no group membership (`packages/shared/src/forecast/forecast.schema.ts:93-110`, `packages/shared/src/inventory/fg/fg.schema.ts:35-57`).

The database already has the required source of truth. `FinishGoodForecastParam` owns nullable `forecast_group_id`, `forecast_role`, and `mirror_source_fg_id`, with indexed relations and `onDelete: SetNull` (`apps/api/prisma/schema.prisma:338-360`). `ForecastGroup.name_key` is unique and groups own their member parameters (`apps/api/prisma/schema.prisma:433-445`). Therefore this feature does not require a new table, column, enum, index, or migration.

The existing bootstrap engine already defines deterministic normalization and role assignment. It uppercases and trims names, removes `HAMPERS`, and strips supported size suffixes (`apps/api/src/modules/application/forecast/settings/settings.bootstrap.engine.ts:78-85`); it also derives `ANCHOR`, `MIRROR`, `FULL_ATOM`, and `INDEPENDENT` using category and size semantics (`apps/api/src/modules/application/forecast/settings/settings.bootstrap.engine.ts:115-184`). This logic, rather than a second seed-only interpretation, remains canonical.

## 2. Goals

1. Keep Forecast and Master FG as familiar flat, paginated DataTables while making related products contiguous.
2. Use Forecast Settings membership as the sole runtime grouping source.
3. Make group and role information explicit in the shared wire contract.
4. Preserve row-based search, filters, selection, actions, pagination, and user sort controls.
5. Seed useful Forecast Groups from the checked-in production-derived FG dataset, idempotently and without taking ownership of user-created groups.
6. Keep ungrouped products visible at the end as **Belum Dikelompokkan**.

## 3. Non-goals

- No expandable/collapsible sections, synthetic group-header rows, tree table, or separate grouped endpoint.
- No change to Forecast Settings create/edit behavior or group calculation rules.
- No automatic grouping during normal FG create/update requests.
- No new permission, route, controller, activity-log mutation, import/export behavior, or database migration.
- No attempt to force a singleton normalized name into a group.
- No migration of legacy data outside normal seed execution.

## 4. Source of Truth and Shared Contract

### 4.1 Canonical membership schema

Add one reusable response-only schema in `packages/shared/src/forecast/settings/group.schema.ts`:

```ts
export const ResponseForecastGroupMembershipSchema = z.object({
  id: z.guid(),
  name: z.string().trim().min(1).max(100),
  role: ForecastRoleEnumSchema.nullable(),
});

export type ResponseForecastGroupMembershipDTO = z.infer<
  typeof ResponseForecastGroupMembershipSchema
>;
```

Extend both list/detail row contracts additively:

```ts
fg_category: z.string().nullable(),
fg_size: z.number().int().nonnegative().nullable(),
fg_unit: z.string().nullable(),
forecast_group: ResponseForecastGroupMembershipSchema.nullable()
```

The product metadata fields are added to `ResponseForecastSchema`; `ResponseFGSchema` already exposes equivalent category, size, and unit values. `forecast_group` is added to both response schemas. Frontend code imports those DTOs directly from `@erp/shared`; no local mirror is allowed. The API forecast schema continues to re-export shared definitions.

`forecast_group: null` means the FG has no valid current membership and must be displayed as **Belum Dikelompokkan**. A role may be null for a valid group membership because the existing database permits it. The response deliberately does not expose `mirror_source_fg_id`; that relation is an internal Forecast Settings calculation concern and is not needed to render either list.

### 4.2 Mapping

Both backend readers select the Forecast Param and its Forecast Group in the same database read used for the page. Mapping is:

```ts
forecast_group: param?.forecast_group
  ? {
      id: param.forecast_group.id,
      name: param.forecast_group.name,
      role: param.forecast_role,
    }
  : null
```

No per-row lookup is permitted. A missing Forecast Param, null group reference, or group removed through `onDelete: SetNull` maps to null and does not fail the page.

## 5. Backend Ordering and Pagination

### 5.1 Stable grouped order

For both endpoints, the server applies the following leading order before page slicing:

1. Grouped rows before ungrouped rows.
2. Group `name_key` ascending, with group ID as a stable tie-breaker.
3. Role priority: `ANCHOR` → `MIRROR` → `FULL_ATOM` → `INDEPENDENT` → null.
4. The user-selected row sort and direction within that group/role partition.
5. FG code ascending and FG ID ascending as deterministic final tie-breakers.
6. Ungrouped rows last, ordered by the user-selected row sort and then FG code/ID.

The persisted PostgreSQL enum order already matches the required non-null role priority (`apps/api/prisma/migrations/20260803000000_forecast_settings_grouping/migration.sql:5`). Implementation must still make null-last behavior explicit rather than relying on database defaults.

User sort therefore changes the order of rows *within* a group; it never scatters one group across unrelated groups. Forecast `need_produce` sorting stays supported inside each group. Master FG keeps `code`, `name`, `created_at`, and `updated_at` sorting inside groups.

### 5.2 Query shape and safety

The implementation may use Prisma relation ordering if generated types express all required null semantics. Otherwise it uses a typed, parameterized ID-page query with `Prisma.sql`; only an explicit whitelist may select row sort expressions and directions. Search/filter/status parameters remain parameter-bound. In either implementation:

- the database returns only the requested page IDs;
- detail rows and group metadata are loaded in one bounded relation read;
- there is no fetch-all-and-sort-in-JavaScript fallback;
- there is no query per FG;
- count and row filters remain identical;
- a bounded `EXPLAIN (ANALYZE, BUFFERS)` against representative local data is required before accepting the no-index-change decision.

### 5.3 Row pagination semantics

Pagination remains row-based, matching the legacy list behavior and the existing DataTable contract. A group may span two pages. Search and filters select individual FG rows; they do not pull all siblings into the result. `total` continues to count matching FG rows, not groups.

## 6. Seed Design

### 6.1 Input and candidate derivation

The seed continues to use the checked-in deterministic FG dataset already imported by `apps/api/prisma/seed.ts`. After all Finish Goods and `FinishGoodForecastParam` rows exist, it converts those records to the bootstrap engine metadata shape and calls the existing `suggestForecastGroups()`/`normalizeForecastGroupName()` logic.

Only candidates with at least two members are persisted. A normalized singleton remains ungrouped. This avoids meaningless one-row groups while keeping the FG visible in both lists.

### 6.2 Pure helper and testability

Create `apps/api/prisma/seed-data/forecast-groups.ts` as a pure planning helper. It may import the canonical bootstrap engine, but importing the helper must not execute the seed. It returns deterministic group plans containing normalized `name`, `name_key`, and member assignments (`fg_code`, `role`, optional mirror-source code). Unit tests operate on small fixtures and prove duplicate normalized names, singleton exclusion, deterministic roles, and stable output.

### 6.3 Persistence and ownership

Within a bounded Prisma transaction:

1. Upsert each seed candidate by unique `name_key`.
2. Set `created_by`/`updated_by` to the existing seed actor for groups created by the seed.
3. Resolve member and mirror-source IDs from the already seeded FG code map.
4. Update the corresponding Forecast Params with `forecast_group_id`, `forecast_role`, and `mirror_source_fg_id`.
5. Clear stale memberships only when the current group is seed-managed by that actor and the member is part of the seed dataset but no longer belongs to the derived plan.
6. Never delete, rename, clear, or overwrite membership owned by a user-managed group merely because the bootstrap suggestion differs.

Running the seed twice produces the same group rows and memberships without duplicates. Seed execution must fail loudly if a planned member or mirror source cannot be resolved; partial group membership is not acceptable.

## 7. Frontend Experience

Both screens keep their current `DataTable` composition (`apps/web/src/features/forecast/components/index.tsx:254-267`, `apps/web/src/features/inventory/fg/components/index.tsx:295-308`). No group row, nested table, accordion, or extra selection model is introduced.

The Name cell on each screen gains one compact secondary badge/text line:

- grouped: the exact Forecast Group name;
- ungrouped: **Belum Dikelompokkan** in a neutral visual treatment.

Forecast applies the same treatment in both active and inactive column variants and also renders one restrained metadata line in the form **category · size · UOM** below the name. Null metadata degrades explicitly to **Tanpa Kategori**, **Tanpa Ukuran**, or **Tanpa UOM**; the API selects these relations in the same bounded hydration query. Master FG places the group badge with the existing name/category stack (`apps/web/src/features/inventory/fg/components/table/columns.tsx:143-165`).

The badge and metadata must remain legible in the project's light-only theme and at narrow widths without increasing the row into an oversized card. Existing click actions, row selection, permission gates, print/export semantics, and pagination remain unchanged.

## 8. Compatibility, Security, and Failure Behavior

- Contract change is additive for repository consumers; API and web deploy together from the monorepo.
- No request shape, status code, route, auth, or RBAC behavior changes.
- Group names are rendered as React text, never injected HTML.
- Sort expressions remain whitelisted; no query-controlled SQL identifier is interpolated directly.
- Deleted/missing group membership degrades to `forecast_group: null`.
- Seed changes affect development/bootstrap data only and must not claim user-managed records.
- Rollback is application-only: revert contract/read/UI/seed changes. No migration rollback is needed.

## 9. Testing and Acceptance Criteria

### Shared contract

- Accept a valid membership with every role and with null role.
- Accept `forecast_group: null`.
- Require nullable Forecast category, size, and UOM fields and preserve non-null values.
- Reject malformed group IDs, empty names, and unknown roles.
- Existing Forecast and FG response fixtures are updated explicitly rather than weakened with optional fields.

### Backend

- Forecast list: group A–Z, role priority, null role last, ungrouped last, user `code` and `need_produce` sorting within groups, stable ties, search/status parity, and page boundaries.
- Master FG list: equivalent grouped ordering for every supported sort, filters/trash parity, stable ties, and page boundaries.
- Both list payloads parse through their shared response schemas and perform a bounded number of queries independent of returned row count.
- Seed helper: normalized duplicate names create one multi-member plan; singleton is excluded; roles and mirror source are deterministic.
- Seed persistence: rerun creates no duplicates, seed-managed stale memberships are reconciled, and user-managed groups/memberships are untouched.
- Database prerequisite: bounded query-plan evidence confirms existing indexes are sufficient, or execution stops for a separately approved migration design.

### Frontend

- Forecast and Master FG render group names and **Belum Dikelompokkan** from the shared DTO.
- Forecast renders **category · size · UOM** in active and inactive column variants.
- Forecast active/inactive column sets both show the label.
- Existing sorting, pagination, selection, actions, loading, error, and empty states still work.
- Browser verification covers populated/ungrouped rows, a group split across pages, narrow layout, light/dark contrast, keyboard focus, and no console/runtime errors.

### Completion gates

- Focused shared/API/web tests pass through RED → GREEN → REFACTOR where required by `docs/conventions/testing-policy.md`.
- API and web typechecks, architecture/convention gates, complete relevant test partitions, security reviews, and `git diff --check` pass.
- No tracked artifact, bytecode, seed dump, or unrelated `docs/App/master/` file is included.

## 10. Delivery Order

1. Verify database/index prerequisites; no migration is expected.
2. Add and test the shared membership contract.
3. Commit the shared contract gate before backend and frontend consumers diverge.
4. In parallel-capable execution, implement seed derivation, Forecast list backend, Master FG backend, and frontend presentation after the contract gate.
5. Run focused tests, browser verification, code/security reviews, and full repository gates.

## 11. Backend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | Canonical membership and extended Forecast/FG response contracts live only in `@erp/shared`; API uses the existing re-export boundary. |
| Schema 4-pair + Iron Law (R005) | Yes | Existing Request/Response/Query/Param families remain canonical; only response bases are extended and no derived transport schema is introduced. |
| Mutation handler logActivity (R002) | N/A | List reads have no mutation; seed is an offline bootstrap script, not an HTTP handler. |
| ≥2 mutations → $transaction (R003) | Yes | Group/member seed persistence is bounded in a transaction. |
| Single mutation try/catch (R007) | N/A | Runtime feature is read-only; seed performs a multi-record transaction. |
| ApiResponse not c.json (R004) | N/A | Existing controllers/routes are unchanged. |
| Route default export (R006) | N/A | No route is added or modified. |
| DB-isolation — only service touches prisma (D1) | Yes | Runtime Prisma access remains inside Forecast and FG services; the offline seed owns only seed persistence. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | Shared contract precedes API/web consumers; pure seed helper has no seed side effect; no reverse or cross-feature service import is introduced. |
| Index design (backend-database) | Yes | Existing group/role indexes are inspected and a bounded EXPLAIN is mandatory before confirming no migration. |
| Raw SQL safety (backend-service §B) | Conditional | If Prisma cannot express grouped null-last paging, the fallback is typed `Prisma.sql` with parameter-bound filters and a closed sort-expression whitelist. |
| HTTP status codes (backend-controller-routes) | N/A | Existing GET behavior and codes are unchanged. |
| Type safety — no any, Record<string, any>, bare Function (R001) | Yes | Relation payloads, raw rows if needed, seed plans, and DTO mapping are explicitly typed. |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | Yes | The response-only addition uses strict Zod fields and no coercion. |
| Testing — unit + integration (backend-testing) | Yes | Shared boundary, service ordering/paging, seed helper/persistence, query-count, and response-contract coverage are required. |
| Import pipeline (backend-import-pipeline) | N/A | No file import or queue pipeline. |
| Export CSV (backend-export-csv) | N/A | Existing export behavior is unchanged and no grouped export is introduced. |

## 12. Frontend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | Yes | Both tables consume the extended shared DTO directly and use typed cell renderers. |
| Return type `unknown` — use specific DTO (F006) | Yes | Existing services retain specific paginated Forecast/FG DTO return types. |
| Mutation-hook naming (F002) | N/A | No new mutation or hook. |
| Component ≤400 lines (F003, advisory) | Yes | The compact reusable group label is extracted if either columns file would exceed or materially worsen the limit. |
| useMutation explicit generic (F004) | N/A | No mutation is introduced. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | Yes | Membership arrives through `ResponseForecastDTO`/`ResponseFGDTO`; no local Zod object or type copy. |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | Yes | Presentation consumes response values and adds no coercion. |
| No cross-feature .service.ts import (FS1) | Yes | Existing Forecast and inventory/FG data layers remain independent. |
| Layer direction (FL1-FL3) | Yes | Shared response → existing service/query/hooks → column presentation remains one-way. |
| Leaf-prefix naming (FN1) | Yes | Any extracted component uses a leaf-local descriptive name without repeating ancestor folders. |

## 13. Implementation Handoff

- Database prerequisite and query-plan evidence — **REQUIRED SKILL:** `backend-database`, `backend-type-safety`.
- Shared membership contract — **REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-testing`, `backend-type-safety`, `frontend-type-safety`.
- Seed planning/persistence — **REQUIRED SKILL:** `backend-dev-flow`, `backend-service`, `backend-testing`, `backend-type-safety`, `test-driven-development`.
- Forecast and Master FG reads — **REQUIRED SKILL:** `backend-dev-flow`, `backend-service`, `backend-testing`, `backend-type-safety`, `test-driven-development`.
- Forecast and Master FG presentation — **REQUIRED SKILL:** `frontend-dev-flow`, `frontend-ui-design`, `frontend-testing`, `frontend-type-safety`.
- Browser acceptance — **REQUIRED SKILL:** `webapp-testing`.
- Final review and evidence — **REQUIRED SKILL:** `backend-code-review`, `frontend-code-review`, `backend-security-review`, `frontend-security-review`, `requesting-code-review`, `verification-before-completion`.
