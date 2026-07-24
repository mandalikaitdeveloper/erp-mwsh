# Unified FG/RM Issuance Design

## Status

Design direction approved on 2026-07-23. This specification is the implementation contract for unifying Finished Good (FG) and Raw Material (RM) Issuance while retaining separate persistence and business services.

## Goal

Provide one neutral Issuance workspace and API hierarchy:

```text
/inventory/issuance
/inventory/issuance/fg
/inventory/issuance/fg/import
/inventory/issuance/rm
/inventory/issuance/rm/import
/inventory/issuance/channels
```

FG and RM use the same channel master but keep separate issuance tables and services. FG quantities remain integers. RM quantities use two decimal places. Both domains record forecasting history and never mutate `FGStock`, `RMStock`, or `StockMovement`.

## Product Decisions

- The sidebar has one `Issuance` entry pointing to `/inventory/issuance`.
- The workspace uses pathname-based tabs: Finished Good, Raw Material, and Channel.
- `/inventory/issuance` redirects to FG when the user can read FG, otherwise RM when the user can read RM, otherwise returns 403.
- Unauthorized tabs are hidden. Direct URL access remains permission-protected.
- Channel appears only with `inventory:issuance-channel:manage`.
- Frontend and API paths move to `/inventory/issuance/{fg,rm,channels}`.
- Existing `/inventory/fg/issuance/**` frontend and API routes are removed without redirects or aliases.
- FG and RM persistence remain separate. No polymorphic issuance table is introduced.
- `FGIssuanceChannel` and `fg_issuance_channels` become `IssuanceChannel` and `issuance_channels` through an in-place rename.
- RM uses the shared channel master. Channel deletion is blocked when either FG or RM issuance references it.
- `RawMaterial.is_can_forecast` defaults to `false`, including migrated existing rows.
- RM Issuance only accepts active, non-deleted RM with `is_can_forecast=true`.
- Disabling RM eligibility preserves issuance history and lock state but hides that RM from normal issuance reads. Re-enabling it reveals the unchanged history.
- RM eligibility is editable in create/edit forms, a selected-row bulk action, RM master import, and the complete RM Google Sheet mirror.
- Disabling selected RM requires confirmation. It does not unlock or delete issuance history.
- RM receives FG parity: list, rekap, bulk save, lock/unlock, export, asynchronous import, RBAC, and frontend UI.
- FG import remains `CODE,QTY`; RM issuance import is `BARCODE,QTY`.
- Forecast calculation, recommendation, procurement, and BOM demand derivation are outside this scope.

## Architecture

### Backend Boundary

The neutral module composes domain routes but does not become a generic business service:

```text
apps/api/src/modules/application/inventory/issuance/
  issuance.route.ts
  fg/
  rm/
  channel/
```

- `issuance.route.ts` mounts `/fg`, `/rm`, and `/channels` from `inventory.route.ts`.
- Existing FG issuance behavior moves into `fg/` without business regression.
- New RM behavior lives in `rm/`.
- Channel CRUD moves into `channel/` and becomes domain-neutral.
- FG, RM, and channel services never import each other.
- Business-agnostic helpers may move to `src/lib/**` only when genuinely reusable and free of module imports.
- Existing FG raw SQL keeps typed result rows, tagged parameterization, and whitelisted sort expressions.

Specific routes register before root and dynamic routes. FG and RM preserve the ordering of `/rekap/export`, `/export`, `/rekap`, and `/lock` before `/`. A `DELETE /` tombstone remains where required to prevent Hono fallback to an unrelated parent dynamic route.

### Frontend Boundary

```text
apps/web/src/app/(application)/inventory/issuance/
  index.tsx
  fg/index.tsx
  fg/import/index.tsx
  rm/index.tsx
  rm/import/index.tsx
  channels/index.tsx

apps/web/src/features/inventory/issuance/
  components/issuance-shell.tsx
  fg/
  rm/
  channel/
```

The shell owns tabs and common framing. Domain folders own schemas, services, query keys, hooks, tables, selectors, dialogs, quantity formatting, and import workflows. The implementation must not replace these boundaries with one conditional-heavy generic component.

### Data Flow

1. Route guards resolve permissions and the active pathname.
2. FG calls `/api/app/inventory/issuance/fg/**`; RM calls `/api/app/inventory/issuance/rm/**`.
3. Both domains read channels from `/api/app/inventory/issuance/channels`.
4. Domain services resolve the entity and channel, enforce status, eligibility, period, and lock rules, then transact writes.
5. RM reads and exports exclude deleted or ineligible RM.
6. Domain-specific import services store previews in separate Redis namespaces. Separate workers revalidate current database state before writing.
7. No issuance path calls stock services or writes `StockMovement`.

## Database Design

### RawMaterial

Add:

```prisma
is_can_forecast Boolean      @default(false)
rm_issuances    RMIssuance[]

@@index([is_can_forecast, deleted_at])
```

The composite index supports the normal eligibility scan. Existing `deleted_at` indexes remain.

### Shared Channel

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

`FGIssuance.channel` changes to `IssuanceChannel`. Existing channel IDs and FG foreign keys are preserved.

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

The migration adds a database check constraint for `qty >= 0`. `Decimal(18,2)` enforces the maximum scale.

### Migration Safety

The migration uses `ALTER TABLE ... RENAME TO ...` for the channel table. It must not drop or recreate the table. Migration tests compare:

- Channel count and every `(id, code)` pair before and after migration.
- FG issuance count before and after migration.
- Resolution of every existing `fg_issuances.channel_id`.
- `raw_materials.is_can_forecast=false` for every existing RM after migration.
- Negative RM issuance quantities rejected by the database.
- Duplicate `(rm_id, channel_id, year, month)` rejected.

## Shared Contracts

All wire schemas live in `packages/shared`. Backend schema files only re-export them; frontend consumers import them directly.

```text
packages/shared/src/inventory/issuance/
  channel/channel.schema.ts
  fg/issuance.schema.ts
  fg/import/import.schema.ts
  rm/issuance.schema.ts
  rm/import/import.schema.ts
```

Moving FG schemas is a breaking package-path change. All backend, frontend, test, fixture, route-loader, package export, and generated-router consumers move in the same feature. Old shared paths are deleted after all consumers migrate; no duplicate compatibility schemas remain.

Each feature follows the four-pair contract:

- `Request<F>Schema` and `Request<F>DTO`
- `Response<F>Schema` and `Response<F>DTO`
- `Query<F>Schema` and `Query<F>DTO`
- `Param<F>Schema` and `Param<F>DTO`

Request, query, and param DTOs use `z.input`; response DTOs use `z.infer`. Action contracts derive locally with `.partial()`, `.pick()`, or `.omit()` instead of exporting `RequestCreate*` or `RequestUpdate*` base contracts.

RM JSON mutations identify records by stable `rm_slug`. CSV uses `BARCODE` for round-trip identity. RM response data includes `rm_slug`, `rm_barcode`, `rm_name`, `rm_unit`, period quantities, channel metadata, `total_qty`, lock metadata, and `updated_at`.

RM quantity input must be finite, non-negative, and have at most two decimal places. API conversion from Prisma `Decimal` to number happens only at the response boundary after bounded validation. Arithmetic and editing must not use mutation-prone binary floating-point calculations.

Channel contracts use neutral `RequestIssuanceChannel*`, `ResponseIssuanceChannel*`, `QueryIssuanceChannel*`, and `ParamIssuanceChannel*` names.

## API Contract

Base path: `/api/app/inventory/issuance`.

### Finished Good

| Method | Path | Permission | Status |
|---|---|---|---|
| GET | `/fg` | `inventory:fg-issuance:read` | 200 |
| PUT | `/fg` | `inventory:fg-issuance:write` | 200 |
| GET | `/fg/rekap` | `inventory:fg-issuance:read` | 200 |
| GET | `/fg/export` | `inventory:fg-issuance:export` | 200 |
| GET | `/fg/rekap/export` | `inventory:fg-issuance:export` | 200 |
| POST | `/fg/lock` | `inventory:fg-issuance:lock` | 200 |
| POST | `/fg/import/preview` | `inventory:fg-issuance:import` | 201 |
| GET | `/fg/import/preview/:id` | `inventory:fg-issuance:import` | 200 |
| POST | `/fg/import/execute` | `inventory:fg-issuance:import` | 202 |
| GET | `/fg/import/status/:id` | `inventory:fg-issuance:import` | 200 |

### Raw Material

| Method | Path | Permission | Status |
|---|---|---|---|
| GET | `/rm` | `inventory:rm-issuance:read` | 200 |
| PUT | `/rm` | `inventory:rm-issuance:write` | 200 |
| GET | `/rm/rekap` | `inventory:rm-issuance:read` | 200 |
| GET | `/rm/export` | `inventory:rm-issuance:export` | 200 |
| GET | `/rm/rekap/export` | `inventory:rm-issuance:export` | 200 |
| POST | `/rm/lock` | `inventory:rm-issuance:lock` | 200 |
| POST | `/rm/import/preview` | `inventory:rm-issuance:import` | 201 |
| GET | `/rm/import/preview/:id` | `inventory:rm-issuance:import` | 200 |
| POST | `/rm/import/execute` | `inventory:rm-issuance:import` | 202 |
| GET | `/rm/import/status/:id` | `inventory:rm-issuance:import` | 200 |

### Channel

| Method | Path | Permission | Status |
|---|---|---|---|
| GET | `/channels` | FG read, RM read, or channel manage | 200 |
| GET | `/channels/:id` | FG read, RM read, or channel manage | 200 |
| POST | `/channels` | `inventory:issuance-channel:manage` | 201 |
| PATCH | `/channels/:id` | `inventory:issuance-channel:manage` | 200 |
| DELETE | `/channels/:id` | `inventory:issuance-channel:manage` | 200 |

## Business Rules

### Shared

- Channel code is immutable after creation.
- Inactive channels remain visible in history but reject new saves and imports.
- Channel hard delete returns `409 CHANNEL_HAS_ISSUANCES` when referenced by FG or RM.
- A bulk request cannot contain the same channel twice for one entity-period target.
- The period cannot exceed the existing FG future-period boundary.
- A period-wide lock/unlock omits `channel_code`; it never sends an empty string.

### Raw Material

- List, save, rekap, export, preview, execute, and selectors require RM to exist, have `deleted_at=null`, and have `is_can_forecast=true`.
- Bulk save and import execute revalidate eligibility at write time.
- Locked targets reject direct bulk save with `409 ISSUANCE_LOCKED`.
- Import rows that become missing, deleted, ineligible, inactive-channel, or locked after preview are skipped with explicit Indonesian warnings and counts.
- Hard-delete RM cascades its RM issuance rows. Soft-delete hides them through the normal eligibility scope.
- Disabling eligibility preserves issuance and lock rows.
- Re-enabling eligibility restores visibility without data reconstruction.

## Error Catalog

| HTTP | Key | Meaning |
|---|---|---|
| 400 | `RM_NOT_FORECASTABLE` | RM exists but is not eligible |
| 400 | `CHANNEL_INACTIVE` | Channel cannot accept new writes |
| 400 | `DUPLICATE_CHANNEL_IN_BULK` | Duplicate channel in one save |
| 400 | `PERIOD_TOO_FAR_FUTURE` | Period exceeds the accepted boundary |
| 400 | validation issues | Indonesian field or row errors |
| 404 | `RM_NOT_FOUND` | RM is missing or deleted |
| 404 | `CHANNEL_NOT_FOUND` | Channel is missing |
| 409 | `ISSUANCE_LOCKED` | Target issuance is locked |
| 409 | `CHANNEL_HAS_ISSUANCES` | Channel is referenced by FG or RM |
| 409 | concurrent write conflict | Unique issuance target race |

Expected business errors propagate through the standard error middleware. Controllers do not translate them to manual 500 responses.

## RBAC

Retain FG permissions and add:

```text
inventory:rm-issuance:read
inventory:rm-issuance:write
inventory:rm-issuance:lock
inventory:rm-issuance:export
inventory:rm-issuance:import
inventory:issuance-channel:manage
```

Role-permission rows using `inventory:fg-issuance-channel:manage` migrate to `inventory:issuance-channel:manage` before the old registry key is removed. Existing role access and system-admin bypass remain intact.

Each endpoint family tests unauthenticated access, unrelated permission, exact permission, and system-admin access. Frontend route guards, tab visibility, sidebar visibility, and `<Can>` controls use the same permissions. Write, lock, export, import, selected-row eligibility, and channel-management controls are separately gated.

## RM Master Eligibility

The existing RM shared request, response, and query contracts gain `is_can_forecast` rather than creating a local issuance mirror.

- Create defaults to `false` when omitted.
- Edit accepts an explicit boolean.
- Responses always include the flag for ordinary RM readers.
- Queries may filter on the flag.
- A bounded bulk mutation accepts selected RM slugs and one target boolean, performs a bounded database mutation, reports the affected count, and logs success.
- The frontend requires explicit selected rows. Disabling requires confirmation.

### RM Master Import

The canonical RM master import adds `CAN FORECAST`. Accepted input is case-insensitive `TRUE` or `FALSE` after trimming; blank input defaults to `FALSE` for new rows and preserves the current value for existing rows in update mode. Export writes uppercase `TRUE` or `FALSE`, providing a stable round-trip representation.

The preview row includes `is_can_forecast`. Both raw SQL update and insert value lists persist it. Skip mode continues to leave existing rows unchanged.

### RM Google Sheet

The current RM Sheet is a complete RM master mirror, so eligibility is part of its canonical row. Add `CAN FORECAST` after `LOCAL/IMPORT`, expanding the full range from `A:L` to `A:M`, the data-only range from `B:L` to `B:M`, and all append/write/clear ranges consistently. `rmToDataRow` writes uppercase `TRUE` or `FALSE`. Header verification rejects the old shape until the sheet is migrated or resynced, preventing silent drift.

## Import and Export

### Domain Isolation

- `/inventory/issuance/fg/import` accepts only FG issuance files.
- `/inventory/issuance/rm/import` accepts only RM issuance files.
- The shell blocks domain switching while preview or execution is pending.
- FG and RM use separate BullMQ queues, worker names, Redis cache prefixes, execute locks, and status jobs.

### Finished Good

Existing `CODE,QTY` behavior remains unchanged, including rejection of formula-like codes, defensive CSV escaping, and export-to-preview round-trip behavior.

### Raw Material

- Canonical headers are exactly `BARCODE,QTY`.
- One UI-selected year, month, and channel applies to the entire file.
- Preview rejects missing, deleted, or ineligible RM; duplicate barcodes; invalid quantities; formula-like barcodes; invalid extensions; files over 10 MB; and row-cap violations.
- Execute revalidates RM existence, deletion, eligibility, channel activity, lock state, and period constraints.
- Execute locking uses Redis `SET NX` and releases in `finally`.
- Workers process bounded chunks in transactions with explicit timeouts and register in `src/worker.ts`.
- Export uses `BARCODE,QTY`, allowing exported rows to pass `preview()` and preserving barcode values.
- CSV uses UTF-8 BOM, CRLF, RFC 4180 escaping, `text/csv`, formula-injection defense, and `EXPORT_MAX_ROWS`.

### Import Terminal State

- `completed` advances to success only when the status contains a valid result object.
- A terminal status without result shows a recovery state, never an infinite spinner.
- The client rejects files over 10 MB while the backend independently validates size.
- Drop and file replacement are disabled while preview is pending.

## Frontend Behavior

### Workspace

- The index redirect selects FG first, then RM. Channel-only access does not become a data landing page.
- Tabs use route links and pathnames, not component-local active state.
- Each data route owns independent search parameters for search, period, channel, sort, pagination, and list/rekap mode.
- The Channel route has no FG/RM selector because the master is global.
- `routeTree.gen.ts` is regenerated through the normal TanStack router/build tooling and is not hand-edited.

### Finished Good

Move the current FG page, rekap, channel consumers, and import UI with route, shared import, service URL, and query-key changes only unless required by the shell. Existing behavior and regression tests remain authoritative.

### Raw Material

- Show barcode, material name, unit, period quantities, channel, total, lock state, and update metadata.
- Format quantities with up to two decimal places.
- Selectors return only eligible RM.
- Save and lock dialogs stay open after mutation failure.
- HTTP 400 validation errors map to fields. HTTP 409, 500, and network errors render destructive alerts. Reopening clears stale alerts.

### Mutation Ownership

- Action hooks write global mutation failures to `errorAtom` exactly once.
- `notificationAtom` is success-only.
- Components own `onSuccess` UI effects and required field-error mapping, not duplicate global error handling.

### Query Keys

```text
["inventory", "issuance", "fg", ...]
["inventory", "issuance", "rm", ...]
["inventory", "issuance", "channels", ...]
```

Domain mutations invalidate only their domain. Channel mutations invalidate channel, FG, and RM data because labels and active state affect both domains.

## Monorepo Development Flow

The shared `@erp/shared` contract commit is the fork point. After it is committed, backend and frontend proceed in parallel because frontend imports only shared contracts and does not depend on Prisma generation or a running backend.

Backend remains ordered by its real dependencies: migration, service, controller/routes, then tests. Within a layer, file-disjoint FG, RM, channel, import, and sheet tasks may run in parallel. Frontend FG, RM, channel, and shell tasks may also run in parallel after the shared contract gate, except where they edit the same route or generated file.

## Validation

### Focused Coverage

- Migration preservation: channel IDs/codes, FG issuance count, channel FKs, RM defaults, decimal constraint, and unique target.
- Shared contracts: four-pair exports, FG integer rejection, RM two-decimal acceptance, and per-domain CSV round-trip.
- Backend services: eligibility, disable/re-enable history, deletion lifecycle, inactive channel, duplicate channel, locks, period bound, concurrent upsert, Decimal mapping, and channel references from either domain.
- Backend routes: `app.request()` status and response assertions for every endpoint and complete RBAC matrices.
- Imports: preview, execute, status, Redis lock, terminal result, retry/failure, file/row caps, and post-preview state changes.
- Existing FG issuance regression suite after relocation.
- Frontend: permission redirect/403, tab visibility, independent route search, FG regression, RM list/rekap/decimal/dialogs/lock/export/import, destructive errors, terminal recovery, upload guard, and eligibility bulk confirmation.
- RM master import and Sheet tests prove `CAN FORECAST` parsing, persistence, output mapping, and header/range consistency.

### Required Commands

Run focused tests during each task, then run:

```bash
bunx turbo run gate
cd apps/api && bun test
cd apps/web && bun run check
cd apps/web && bun run test
cd apps/web && bun run build
```

The global gate does not replace the complete API test suite.

## Backend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | FG, RM, channel, and import wire contracts live under `packages/shared`; backend schema files only re-export, except internal worker and CSV schemas. |
| Schema 4-pair + Iron Law (R005) | Yes | Each feature exports Request/Response/Query/Param pairs; consumers derive actions without `RequestCreate*` or `RequestUpdate*` base exports. |
| Mutation handler logActivity (R002) | Yes | Save, lock, channel CRUD, import execute, and RM eligibility bulk handlers log successful mutations. |
| >=2 mutations -> $transaction (R003) | Yes | Bulk issuance writes, cross-table operations, and import chunks use bounded transactions. |
| Single mutation try/catch (R007) | Yes | Single update, delete, and upsert operations map P2002/P2025 through project Prisma error helpers. |
| ApiResponse not c.json (R004) | Yes | Controllers use `sendSuccess`; CSV handlers use the established CSV response path. |
| Route default export (R006) | Yes | Neutral root and mounted route modules default-export Hono instances. |
| DB-isolation — only service touches prisma (D1) | Yes | Prisma access stays in services and import bulk service modules; controllers, routes, and wire schemas do not import database config. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | Route-controller-service-schema direction is preserved; there is no repository layer, cycle, or cross-feature service import. |
| Index design (backend-database) | Yes | The design names the eligibility composite index, unique issuance target, and period/entity/channel indexes. |
| Raw SQL safety (backend-service section B) | Yes | Existing and new SQL uses tagged parameters, concrete row types, `Prisma.join`, whitelisted sort expressions, and transactions. |
| HTTP status codes (backend-controller-routes) | Yes | Reads/state use 200, create/preview 201, execute 202, validation 400, auth 401/403, missing 404, and lock/reference/race 409. |
| Type safety — no any, Record<string, any>, bare Function (R001) | Yes | Public functions use shared DTOs, Prisma types, typed raw rows, and narrowed errors. |
| Testing — unit + integration (backend-testing) | Yes | Service/race tests and full-flow `app.request()` route/RBAC tests are mandatory. |
| Import pipeline (backend-import-pipeline) | Yes | Separate queues and Redis namespaces use `SET NX`, `finally` release, chunk transactions with timeout, and worker registration. |
| Export CSV (backend-export-csv) | Yes | CSV is the default, headers match imports, and output uses BOM, CRLF, formula defense, content type, and a row cap. |

## Frontend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | Yes | Components, hooks, and services use shared DTOs, `ApiClientError`, concrete props, and explicit signatures. |
| Return type `unknown` — use specific DTO (F006) | Yes | Exported services, queries, and hooks return concrete issuance, channel, and import DTOs. |
| Mutation-hook naming (F002) | Yes | Forms use `useForm*`; lock, export, import, and bulk eligibility use `useAction*`. |
| Component <=400 lines (F003, advisory) | Yes | Shell, domain pages, tables, forms, dialogs, and import panels remain focused files, targeting under 300 lines. |
| useMutation explicit generic (F004) | Yes | Mutations declare `<ResponseDTO, ApiClientError, RequestDTO>`. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | Yes | Frontend imports wire contracts directly; local schemas are limited to true form-only `.extend()` fields. |
| No cross-feature .service.ts import (FS1) | Yes | FG, RM, channel, and shell do not import another feature's service file. |
| Layer direction (FL1-FL3) | Yes | Service, queries, hooks, and components retain one-way dependency direction. |
| Leaf-prefix naming (FN1) | Yes | Leaf files use their local domain name without repeating ancestor folders. |

## Accepted Breaking Changes and Risks

- Old frontend bookmarks and API consumers break immediately. This is accepted; internal consumers must be inventoried before deletion.
- In-place channel table rename is high risk. Migration tests must prove identity and FK preservation.
- Moving shared package paths can break hidden imports. Exact repository search and full type/test gates are required.
- The shared shell can become over-generalized. Business behavior remains in domain adapters.
- Ineligible RM history is hidden rather than deleted. RM setup screens expose eligibility to prevent false data-loss reports.
- Adding `CAN FORECAST` changes the strict RM Sheet header. The rollout must update or resync the sheet header before normal record sync resumes.

## Out of Scope

- Forecasting calculation engine.
- Recommendation or procurement engine.
- BOM/formula-based RM demand derivation.
- Any `FGStock`, `RMStock`, or `StockMovement` mutation from issuance.
- Combined FG/RM import jobs or mixed `TYPE,CODE,QTY` files.
- Backward-compatible frontend redirects or API aliases.
- Polymorphic issuance persistence.
