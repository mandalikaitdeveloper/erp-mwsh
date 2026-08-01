# Unified FG/RM Issuance Plan

## Status and Required Gate

- Design direction approved by the user on 2026-07-23.
- Current branch observed during brainstorming: `main`.
- Do not write source code or the final spec on `main`.
- First mutating action in an implementation-capable session: create `feature/unified-issuance` from an up-to-date `dev` branch, following `start-feature`.
- Before implementation, write the validated design to `docs/superpowers/specs/2026-07-23-unified-fg-rm-issuance-design.md`, self-review it, commit it, and ask the user to review that committed spec.
- After written-spec approval, invoke `writing-plans`. Do not invoke BE/FE implementation skills before that approval.

## Goal

Provide one Issuance domain for users and APIs while retaining strong, separate FG and RM persistence models:

```text
/inventory/issuance
/inventory/issuance/fg
/inventory/issuance/fg/import
/inventory/issuance/rm
/inventory/issuance/rm/import
/inventory/issuance/channels
```

The frontend and API use the same neutral route hierarchy. Existing frontend and API routes under `/inventory/fg/issuance/**` are removed without redirects or aliases, as explicitly accepted by the user.

FG and RM share the channel master. FG quantities remain integers. RM quantities use two decimal places. Both are forecasting data-entry histories and do not mutate stock or `StockMovement`.

## Confirmed Product Decisions

- One sidebar entry: `Issuance`.
- One workspace with pathname-based tabs: Finished Good, Raw Material, Channel.
- `/inventory/issuance` redirects to the first readable data tab: FG first, otherwise RM; no access to either means 403.
- Tabs are hidden when the user lacks the corresponding permission.
- Channel appears as a third tab only for users with channel-manage permission.
- FE and API paths both move to `/inventory/issuance/{fg,rm,channels}`.
- Old FE and API routes are removed directly; no compatibility alias.
- FG and RM persistence remain separate; do not introduce a polymorphic issuance table.
- `FGIssuanceChannel` and `fg_issuance_channels` are renamed to neutral `IssuanceChannel` and `issuance_channels`.
- RM uses the shared channel master with full lifecycle ownership: deletion is blocked when either FG or RM issuance references the channel.
- `RawMaterial.is_can_forecast` defaults to `false`, including all existing rows after migration.
- Only active, non-deleted RM with `is_can_forecast=true` appears in RM Issuance or accepts RM Issuance writes/imports.
- Disabling eligibility preserves issuance history and locks but hides the RM from normal issuance reads. Re-enabling reveals the unchanged history.
- RM eligibility is editable through create/edit form, selected-row bulk action, and RM master import.
- Bulk eligibility affects selected rows only. Disabling requires confirmation but does not unlock or delete history.
- RM Issuance receives full FG parity: list, rekap, bulk save, lock/unlock, export, async import, RBAC, and frontend UI.
- Future Forecasting/Recommendation engines are out of scope. The issuance API is the only future-facing dataset in this phase.
- Import files are domain-specific and selected by the active tab: FG `CODE,QTY`; RM `BARCODE,QTY`.

## Architecture

### Domain Boundaries

Use a neutral route module as the composition boundary, not as a generic business-service abstraction:

```text
apps/api/src/modules/application/inventory/issuance/
  issuance.route.ts             # mounts /fg, /rm, /channels
  fg/                           # moved/adapted existing FG issuance implementation
  rm/                           # new RM issuance implementation
  channel/                      # moved/renamed shared channel implementation
```

Keep each domain service isolated. FG and RM may share business-agnostic helpers through `src/lib/**` only when a helper is genuinely domain-neutral. Do not import services across FG, RM, or channel features.

Frontend:

```text
apps/web/src/app/(application)/inventory/issuance/
  index.tsx                     # permission-aware redirect
  fg/index.tsx
  fg/import/index.tsx
  rm/index.tsx
  rm/import/index.tsx
  channels/index.tsx

apps/web/src/features/inventory/issuance/
  components/issuance-shell.tsx
  fg/                           # FG service/queries/hooks/components
  rm/                           # RM service/queries/hooks/components
  channel/                      # shared channel management
```

The shell owns tabs and common page framing. Domain adapters own table columns, selectors, quantity formatting, schemas, service calls, dialogs, import flow, and cache roots. Avoid a large generic component driven by conditionals.

### Data Flow

1. Route guard resolves permissions and active pathname.
2. FG tab calls `/api/app/inventory/issuance/fg/**`; RM tab calls `/api/app/inventory/issuance/rm/**`.
3. Both tabs obtain channels from `/api/app/inventory/issuance/channels`.
4. Services resolve entity and channel, enforce eligibility/status/lock rules, then transact writes.
5. Reads and exports exclude ineligible or deleted RM.
6. Imports preview data into domain-specific Redis namespaces, then domain-specific workers revalidate against current DB state before writing.
7. No issuance path calls RM/FG stock services or creates `StockMovement` rows.

## Database Design

### RawMaterial

Add:

```prisma
is_can_forecast Boolean @default(false)
rm_issuances    RMIssuance[]
```

Add an index supporting normal RM Issuance eligibility scans. Because reads combine active state and eligibility, use:

```prisma
@@index([is_can_forecast, deleted_at])
```

Retain existing `deleted_at` indexes.

### Shared Channel

Rename model and table without recreating rows:

```prisma
model IssuanceChannel {
  id           Int          @id @default(autoincrement())
  code         String       @unique @db.VarChar(40)
  name         String       @db.VarChar(100)
  is_active    Boolean      @default(true)
  created_by   String       @db.VarChar(100)
  updated_by   String?      @db.VarChar(100)
  created_at   DateTime     @default(now())
  updated_at   DateTime     @updatedAt
  fg_issuances FGIssuance[]
  rm_issuances RMIssuance[]

  @@index([is_active, name])
  @@map("issuance_channels")
}
```

Update `FGIssuance.channel` to `IssuanceChannel`. Preserve existing channel IDs and FK values.

### RMIssuance

```prisma
model RMIssuance {
  id         Int      @id @default(autoincrement())
  rm_id      String   @db.VarChar(36)
  channel_id Int
  year       Int      @db.SmallInt
  month      Int      @db.SmallInt
  qty        Decimal  @default(0) @db.Decimal(18, 2)
  locked_at  DateTime?
  locked_by  String?  @db.VarChar(100)
  created_by String   @db.VarChar(100)
  updated_by String?  @db.VarChar(100)
  created_at DateTime @default(now())
  updated_at DateTime @updatedAt

  rm      RawMaterial     @relation(fields: [rm_id], references: [id], onDelete: Cascade)
  channel IssuanceChannel @relation(fields: [channel_id], references: [id], onDelete: Restrict)

  @@unique([rm_id, channel_id, year, month])
  @@index([year, month])
  @@index([rm_id, year, month])
  @@index([channel_id, year, month])
  @@map("rm_issuances")
}
```

Migration must add a DB check constraint equivalent to `qty >= 0` and ensure scale is at most two through `Decimal(18,2)`.

### Migration Safety

Use `ALTER TABLE ... RENAME TO ...` for the channel table so PostgreSQL preserves rows, IDs, indexes, and dependent FKs. Do not drop/recreate the table. Migration verification must compare before/after:

- Channel count and `(id, code)` pairs.
- FG issuance count.
- Every `fg_issuances.channel_id` still resolves.
- All existing `raw_materials.is_can_forecast` values are `false` after migration.

## Shared Contracts

All wire schemas live in `packages/shared`; BE schema files only re-export them; FE imports them directly.

Suggested paths:

```text
packages/shared/src/inventory/issuance/
  channel/channel.schema.ts
  fg/issuance.schema.ts
  fg/import/import.schema.ts
  rm/issuance.schema.ts
  rm/import/import.schema.ts
```

Moving FG shared schemas is a breaking package-path change. Update all BE, FE, tests, and package exports in the same feature. Do not leave duplicate schemas at the old path.

### RM Base Contract

Follow the required four-pair convention:

- `RequestRMIssuanceSchema` + `RequestRMIssuanceDTO`
- `ResponseRMIssuanceSchema` + `ResponseRMIssuanceDTO`
- `QueryRMIssuanceSchema` + `QueryRMIssuanceDTO`
- `ParamRMIssuanceSchema` + `ParamRMIssuanceDTO`

Consumers use `.partial()`, `.pick()`, or separate action schemas derived locally without exporting forbidden `RequestCreate*` or `RequestUpdate*` base contracts.

RM identity uses stable `rm_slug` for JSON mutations and `BARCODE` for CSV round-trip. Response contains at least:

- `rm_slug`
- `rm_barcode`
- `rm_name`
- `rm_unit`
- period quantities
- channel metadata
- `total_qty`
- lock metadata
- `updated_at`

RM quantity validation:

- Numeric, finite, non-negative.
- At most two decimal places.
- No implicit integer restriction.

Channel contracts become neutral `RequestIssuanceChannel*`, `ResponseIssuanceChannel*`, `QueryIssuanceChannel*`, and `ParamIssuanceChannel*` names while retaining the four-pair rule.

## API Contract

Base: `/api/app/inventory/issuance`

### FG

Move existing behavior without functional regression:

- `GET /fg`
- `PUT /fg`
- `GET /fg/rekap`
- `GET /fg/export`
- `GET /fg/rekap/export`
- `POST /fg/lock`
- `POST /fg/import/preview`
- `GET /fg/import/preview/:id`
- `POST /fg/import/execute`
- `GET /fg/import/status/:id`

### RM

Provide equivalent endpoints:

- `GET /rm`
- `PUT /rm`
- `GET /rm/rekap`
- `GET /rm/export`
- `GET /rm/rekap/export`
- `POST /rm/lock`
- `POST /rm/import/preview`
- `GET /rm/import/preview/:id`
- `POST /rm/import/execute`
- `GET /rm/import/status/:id`

### Channel

- `GET /channels`
- `GET /channels/:id`
- `POST /channels`
- `PATCH /channels/:id`
- `DELETE /channels/:id`

Specific routes register before root/dynamic routes. Keep a DELETE-root tombstone where needed to prevent Hono fallback into unrelated dynamic routes.

## Business Rules

### Shared

- Channel code is immutable after create.
- Inactive channel remains visible in history but cannot receive new writes/imports.
- Channel hard delete is rejected if referenced by either FG or RM issuance.
- Duplicate channel in a bulk request is rejected.
- Period cannot exceed the existing FG future-period boundary.
- Period-wide lock/unlock sends no `channel_code`, never an empty string.

### RM

- RM must exist, be non-deleted, and have `is_can_forecast=true` for list, save, rekap, export, preview, execute, and selectors.
- Disabling eligibility preserves history and lock state but excludes the RM from normal reads.
- Bulk save and import revalidate eligibility at write time.
- Locked rows reject direct bulk save with 409.
- Import rows that become locked/ineligible after preview are skipped with explicit Indonesian warnings and counts; the job does not silently overwrite them.
- Hard-delete RM cascades its RM issuance rows, matching the accepted FG-owned cascade pattern.
- RM quantities are `Decimal(18,2)` and map to API numbers only after controlled conversion.

## Error Catalog

At minimum:

| HTTP | Key | Meaning |
|---|---|---|
| 400 | `RM_NOT_FORECASTABLE` | RM exists but is not eligible |
| 400 | `CHANNEL_INACTIVE` | Channel cannot accept new writes |
| 400 | `DUPLICATE_CHANNEL_IN_BULK` | Duplicate channel in one save |
| 400 | `PERIOD_TOO_FAR_FUTURE` | Period outside accepted boundary |
| 400 | validation issues | Indonesian field/row errors |
| 404 | `RM_NOT_FOUND` | RM missing or deleted |
| 404 | `CHANNEL_NOT_FOUND` | Channel missing |
| 409 | `ISSUANCE_LOCKED` | Target row locked |
| 409 | `CHANNEL_HAS_ISSUANCES` | Referenced by FG or RM |
| 409 | concurrent write conflict | Race on unique issuance key |

Controllers must not translate expected business errors to manual 500 responses.

## RBAC

Retain FG permissions except rename channel management to a neutral key. Add RM permissions:

- `inventory:rm-issuance:read`
- `inventory:rm-issuance:write`
- `inventory:rm-issuance:lock`
- `inventory:rm-issuance:export`
- `inventory:rm-issuance:import`
- `inventory:issuance-channel:manage`

Migrate role assignments from `inventory:fg-issuance-channel:manage` to `inventory:issuance-channel:manage` before removing the old registry key. Preserve system-admin bypass. Test unauthenticated, unrelated permission, exact permission, and system-admin cases for every endpoint family.

Frontend enforcement:

- Route guard for each pathname.
- Hide unauthorized tabs.
- `<Can>` around write, lock, export, import, eligibility bulk actions, and channel management controls.
- Direct navigation remains protected even when a tab is hidden.

## RM Master Eligibility

Update the existing RM shared request/response/query contracts rather than creating a local mirror:

- Request accepts `is_can_forecast`, defaulting to `false` for create.
- Response always returns the flag where caller has ordinary RM read access.
- Query may filter by the flag for setup workflows.
- RM import adds an explicit boolean column such as `CAN FORECAST`; accepted values and exported representation must be specified identically for round-trip.

Add one bulk mutation for selected RM slugs, with a bounded array and one boolean target value. Service performs one `updateMany` or a transaction as required, reports affected count, and logs the mutation. The UI requires explicit selection and confirmation for disable.

Any Google Sheet mirror for RM must be reviewed. If the sheet represents the complete RM master, add the eligibility column to the canonical header and sync mapping in the same change; otherwise explicitly document why it is excluded. Do not allow silent header drift.

## Import and Export

### Domain Selection

- `/inventory/issuance/fg/import` only accepts FG format.
- `/inventory/issuance/rm/import` only accepts RM format.
- The shell prevents switching domain during pending preview/execute.

### FG

Preserve existing `CODE,QTY` behavior and its formula-injection safeguards.

### RM

- Canonical headers: `BARCODE,QTY`.
- One UI-selected year, month, and channel applies to the whole file.
- Preview rejects missing/deleted/ineligible RM, duplicate barcode, invalid qty, formula-like barcode, invalid extension, oversized file, and row-cap violations.
- Execute revalidates all mutable conditions.
- Queue, Redis keys, locks, worker names, and cache namespace are separate from FG.
- Redis execute lock uses `SET NX` and releases in `finally`.
- Worker uses chunked transactions with explicit timeout and is registered in `src/worker.ts`.
- Export uses the same identity and quantity headers so export can pass `preview()` without invalid rows and preserve barcode values.
- CSV output uses UTF-8 BOM, CRLF, `text/csv`, RFC 4180 escaping, formula-injection defense, and `EXPORT_MAX_ROWS`.

### Terminal UI State

- `completed` advances to success only when a valid result object exists.
- Terminal status without result shows recovery, not an infinite spinner.
- Upload rejects files over 10 MB client-side while backend revalidates.
- Drop is disabled while preview is pending.

## Frontend Behavior

### Workspace and Tabs

- Sidebar entry points to `/inventory/issuance`.
- Index redirect chooses the first readable data tab; Channel alone is not the default data landing page.
- Tabs use links/pathnames, not local-only state.
- Each data route owns its search params so FG and RM search, period, channel, sort, page, and list/rekap state do not leak across tabs.
- Channel route has no FG/RM selector because it is globally shared.

### FG Tab

Move the current FG page and import UI with route/service/query-key updates only unless a focused adjustment is required by the shared shell. Preserve FG behavior and tests.

### RM Tab

- Display barcode, material name, unit, period quantities, channel information, total, and lock status.
- Format quantities with up to two decimals without floating-point mutation arithmetic.
- Selector queries only eligible RM.
- Bulk-save and lock dialogs remain open on mutation failure.
- Map HTTP 400 validation errors to fields. Show 409/500/network errors as destructive alerts. Clear stale alerts on reopen.

### Mutation Ownership

- Action hooks write global mutation errors to `errorAtom` once.
- `notificationAtom` is success-only.
- Components handle only `onSuccess` UI effects and field mapping where required.

### Query Keys

Use distinct roots:

```text
["inventory", "issuance", "fg", ...]
["inventory", "issuance", "rm", ...]
["inventory", "issuance", "channels", ...]
```

Mutations invalidate only the relevant domain plus channels when channel state changes. Channel mutation invalidates FG and RM data queries because labels/active state may affect both.

## Rollout Order

1. Create feature branch from current `dev`.
2. Write final spec at the required path, including every section and both SOP tables below; self-review and commit.
3. Ask user to review the committed spec.
4. After approval, invoke `writing-plans` and produce bite-sized implementation tasks.
5. Implement shared contracts and permission registry first; commit this contract gate.
6. Implement migration and Prisma model updates with migration safety tests.
7. Move neutral backend routing/channel and update FG paths without behavior changes.
8. Implement RM eligibility and RM Issuance backend, import/export, workers, and tests.
9. Implement frontend shell/routes and move FG UI.
10. Implement RM UI/import and RM master eligibility controls.
11. Remove old FE/API routes and old shared import paths only after all consumers are migrated in the same branch.
12. Run full verification and independent BE/FE/security review before branch completion.

## Validation Plan

### Database and Migration

- Prisma format/validate/generate.
- Migration test proving channel IDs, codes, FG issuance count, and FKs are unchanged.
- Constraint tests for negative RM qty and duplicate RM/channel/period.
- Existing RM rows default false.

### Shared

- Contract tests for all four pairs.
- FG qty rejects fractions; RM qty accepts at most two decimals.
- CSV export/import header round-trip tests.

### Backend

- Service tests: eligibility, hide/re-enable history, soft delete, inactive channel, duplicate channel, lock, period bound, concurrent upsert, Decimal mapping, channel delete referenced by either domain.
- Route integration with `app.request()` for every endpoint and status.
- Full RBAC matrix for FG, RM, and channel.
- Import preview/execute/status, Redis lock, terminal result, retry/failure, max file/rows, and post-preview state changes.
- Regression suite for existing FG issuance.
- Security review for uploads, raw SQL, RBAC, data exposure, and queue workers.

### Frontend

- Permission-aware index redirect and 403 behavior.
- Tab visibility and pathname navigation.
- Independent route search state.
- FG regression tests after move.
- RM list/rekap, decimal formatting, dialogs, lock, export, import, destructive errors, and field validation.
- Import upload guard and terminal recovery.
- RM selected-row eligibility bulk action and confirmation.

### Required Commands

Run from repository/package directories as appropriate:

```bash
bunx turbo run gate
cd apps/api && bun test
cd apps/web && bun run check
cd apps/web && bun run test
cd apps/web && bun run build
```

Also run focused migration, shared-contract, FG issuance regression, RM issuance, and RBAC suites during development before the full commands.

## Backend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | All FG/RM/channel wire contracts live under `packages/shared/src/inventory/issuance/**`; BE schema files only re-export, except internal worker/CSV schemas. |
| Schema 4-pair + Iron Law (R005) | Yes | Each feature exports Request/Response/Query/Param pairs; consumers derive action variants without `RequestCreate*`/`RequestUpdate*`. |
| Mutation handler logActivity (R002) | Yes | Save, lock, channel CRUD, import execute, and RM eligibility bulk handlers log successful mutations. |
| >=2 mutations -> $transaction (R003) | Yes | Bulk issuance writes and multi-table/channel operations use transactions; import chunks use bounded transactions. |
| Single mutation try/catch (R007) | Yes | Single update/delete/upsert maps P2002/P2025 through project Prisma error helpers. |
| ApiResponse not c.json (R004) | Yes | Controllers use `sendSuccess`; CSV handlers use the established CSV response helper. |
| Route default export (R006) | Yes | Neutral root and each mounted route default-export a Hono instance. |
| DB-isolation — only service touches prisma (D1) | Yes | Prisma access stays in services/import bulk service modules; controllers/routes/schemas do not import DB config. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | Canonical route-controller-service-schema layers; no repository; no cross-feature service imports; neutral helpers only in `lib`. |
| Index design (backend-database) | Yes | Eligibility index on `(is_can_forecast, deleted_at)` plus RM issuance unique and period/entity/channel indexes are named in this plan. |
| Raw SQL safety (backend-service section B) | Yes | Existing/new pagination and bulk SQL must use tagged parameterized queries, typed rows, whitelisted sort expressions, and transactions. |
| HTTP status codes (backend-controller-routes) | Yes | 200 reads/state, 201 channel create/preview, 202 execute, 400 validation/business input, 401/403 auth, 404 missing, 409 lock/reference/race. |
| Type safety — no any, Record<string, any>, bare Function (R001) | Yes | Public functions use concrete shared DTOs, Prisma types, typed raw rows, and narrowed errors. |
| Testing — unit + integration (backend-testing) | Yes | Service/race tests plus `app.request()` route/RBAC/contract tests are mandatory. |
| Import pipeline (backend-import-pipeline) | Yes | Separate BullMQ/Redis pipelines, `SET NX`, `finally` release, chunk transaction timeout, and worker registration. |
| Export CSV (backend-export-csv) | Yes | CSV default, matching import headers, BOM, CRLF, formula defense, content type, and row cap. |

## Frontend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | Yes | Components/hooks/services use shared DTOs, `ApiClientError`, concrete props, and explicit function signatures. |
| Return type `unknown` — use specific DTO (F006) | Yes | Exported services, query helpers, and hooks return concrete issuance/import/channel DTOs. |
| Mutation-hook naming (F002) | Yes | Mutations use `useForm*` for forms and `useAction*` for lock/export/import/bulk eligibility actions. |
| Component <=400 lines (F003, advisory) | Yes | Shell, domain pages, table columns, forms, dialogs, and import panels remain focused files; target below 300 lines. |
| useMutation explicit generic (F004) | Yes | Every mutation declares `<ResponseDTO, ApiClientError, RequestDTO>`. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | Yes | FE imports all contracts directly; local files are allowed only for true form-only `.extend()` schemas or UI constants. |
| No cross-feature .service.ts import (FS1) | Yes | Shell consumes query/hook interfaces; FG/RM/channel services are not imported across feature boundaries. |
| Layer direction (FL1-FL3) | Yes | Service -> queries -> hooks -> components, with lower layers never importing upper layers. |
| Leaf-prefix naming (FN1) | Yes | Leaf files use `issuance`, `import`, or `channel` within their corresponding folders without ancestor-repeating dotted names. |

## Spec Self-Review Checklist

Before committing the final spec:

- Confirm no `TBD`, `TODO`, placeholder endpoint, or unnamed permission remains.
- Confirm all routes consistently use `/inventory/issuance/{fg,rm,channels}`.
- Confirm old FE/API routes are explicitly removed without redirect/alias.
- Confirm channel migration preserves IDs and FG references.
- Confirm RM qty is decimal while FG remains integer.
- Confirm eligibility filters every RM read/write/import path and preserves hidden history.
- Confirm channel delete checks both domains.
- Confirm import/export headers round-trip per domain.
- Confirm every backend and frontend SOP row is filled.
- Confirm scope excludes Forecasting/Recommendation engine implementation and stock mutation.

## Accepted Breaking Changes and Risks

- Old frontend bookmarks and old API consumers break immediately. This is explicitly accepted; inventory all internal references before deletion.
- Renaming a live channel table is high risk. Use in-place rename and migration tests; never recreate it.
- Moving shared schema package paths can break hidden imports. Use repository-wide exact search and parity/type gates.
- Shared visual shell can become over-generalized. Keep domain-specific adapters and avoid polymorphic business logic.
- Ineligible RM history is intentionally hidden, not deleted. Admin setup screens must make eligibility state visible to prevent mistaken data-loss reports.

## Out of Scope

- Forecasting calculation engine.
- Recommendation engine or procurement recommendation.
- BOM/formula-based RM demand derivation.
- Stock/RMStock/StockMovement mutation from issuance.
- Combined FG+RM import job or mixed `TYPE,CODE,QTY` CSV.
- Backward-compatible FE redirects or API aliases.
- Polymorphic issuance persistence.
