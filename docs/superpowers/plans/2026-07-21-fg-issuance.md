# FG Issuance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax.

**Goal:** Build FG Issuance as a forecasting data-entry tool — aggregate Finished Goods monthly quantities per dynamic sales channel with manual lock/unlock, FG-owned cascade cleanup, CSV export, and async CSV import.

**Architecture:** Hono + Prisma BE (functional services, `$transaction` bulk upserts, lock `updateMany`) + TanStack Start FE (`apiFetch` → queryOptions → hooks → components). Channel fully dynamic via `FGIssuanceChannel` CRUD master. Import = BullMQ + Redis pipeline (clone `fg/stock/import/` pattern). Shared Zod schemas in `@erp/shared`.

**Tech Stack:** Bun + TypeScript + Hono + Zod + Prisma 7 + PostgreSQL + Bun test | TanStack Start + React 19 + TanStack Query + apiFetch + shadcn/ui + Vitest + RTL.

**Design authority:** `docs/superpowers/specs/2026-07-21-fg-issuance-design.md`

---

## Global Constraints

- Branch `feature/fg-issuance` from `origin/dev`; PR base is `dev`.
- Strict TDD: observed RED, minimal GREEN, refactor while green.
- Backend authorization fail-closed; every route gets explicit `requirePerm`.
- Exception: DELETE `/inventory/fg/issuance` is a non-business 404 tombstone with no permission key; it exists only to stop parent `/:slug` fallback.
- All JSON contracts runtime Zod validated — `validate` middleware + `sendSuccess`.
- Schema source in `packages/shared/`; BE re-exports, FE imports directly.
- No `any`, no unsafe raw SQL, no N+1, no cross-feature service import.
- Route → controller → service → schema; only service imports Prisma.
- Every mutation handler awaits `logActivity`.
- Route modules `export default` Hono instances.
- Import pipeline: BullMQ + Redis `SET NX` lock + chunked bulk upsert.
- Export CSV: UTF-8 BOM + CRLF + `text/csv` + round-trip test.

---

### Task 1: Database Contract, Permission Catalog, and Shared Schema

**Files:**
- Modify: `apps/api/prisma/schema.prisma`
- Create: `apps/api/prisma/migrations/<ts>_add_fg_issuance/migration.sql`
- Modify: `apps/api/prisma/seed.ts`
- Modify: `packages/shared/src/rbac/permissions.ts`
- Create: `packages/shared/src/inventory/fg/issuance/issuance.schema.ts`
- Create: `packages/shared/src/inventory/fg/issuance/channel/channel.schema.ts`
- Create: `apps/api/src/modules/application/inventory/fg/issuance/issuance.schema.ts`
- Create: `apps/api/src/modules/application/inventory/fg/issuance/channel/channel.schema.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/fg.route.ts`
- Create: `apps/api/src/test/migration/fg-issuance.test.ts`

**Produces:** Prisma models FGIssuanceChannel + FGIssuance, initial migration with `qty >= 0` check and FK RESTRICT, original permission/schema contract, BE re-exports, mount point. Task 6 later revises the FG FK and retires per-row issuance deletion.

- [ ] Write migration test verifying tables, columns, unique constraint, check constraint, indexes, and initial FK RESTRICT — then run RED (table not exist)
- [ ] Add `FGIssuanceChannel` + `FGIssuance` models to `schema.prisma` plus `fg_issuances FGIssuance[]` reverse relation on `FinishGood`
- [ ] Run `prisma migrate dev --create-only --name add_fg_issuance`, edit migration SQL to add `ALTER TABLE fg_issuances ADD CONSTRAINT fg_issuances_qty_check CHECK (qty >= 0)`
- [ ] Apply migration to disposable test DB, run migration test → GREEN
- [ ] Add the original 7 permission keys to `packages/shared/src/rbac/permissions.ts`; Task 6 retires `fgIssuanceDelete` after the product decision changes
- [ ] Create the original shared issuance schemas; Task 6 removes `DeleteIssuanceQuerySchema` after per-row deletion is retired
- [ ] Create `packages/shared/src/inventory/fg/issuance/channel/channel.schema.ts` — RequestChannel, ResponseChannel, QueryChannel, ParamChannel
- [ ] Create BE re-export files: `apps/api/.../issuance/issuance.schema.ts` and `apps/api/.../issuance/channel/channel.schema.ts` (both just `export * from "@erp/shared/..."`)
- [ ] Create skeleton `issuance.route.ts` (empty Hono, `export default`)
- [ ] Mount in `fg.route.ts`: add `import issuanceRoute` + `fgRoute.route("/issuance", issuanceRoute)`
- [ ] Run `bunx tsc --noEmit` in `apps/api` → green
- [ ] Add 8 channel seed entries to `prisma/seed.ts` using `fGIssuanceChannel.upsert`
- [ ] Commit

---

### Task 2: Channel CRUD Slice

**Files:**
- Create: `apps/api/src/modules/application/inventory/fg/issuance/channel/channel.service.ts`
- Create: `apps/api/src/modules/application/inventory/fg/issuance/channel/channel.controller.ts`
- Create: `apps/api/src/modules/application/inventory/fg/issuance/channel/channel.route.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/issuance/issuance.route.ts`
- Create: `apps/api/src/test/inventory/fg/issuance/channel.service.test.ts`
- Create: `apps/api/src/test/inventory/fg/issuance/channel.routes.test.ts`

**Produces:** `list`, `create`, `update`, `remove` service + controller + routes with `requirePerm`.

- [ ] Write unit test RED: list filters by is_active, create success, create duplicate code 400, update name success, update code immutable 400, delete no issuances OK, delete with issuances 409, delete not found 404
- [ ] Implement `channel.service.ts`: `list` (findMany + orderBy name), `create` (create + P2002 → BadRequestError), `update` (findFirst guard + code immutability + update), `remove` (findFirst guard + count issuances → 409 if >0 + delete)
- [ ] Run unit tests → GREEN
- [ ] Implement `channel.controller.ts`: thin handlers — `getValidated<DTO>` → service → `sendSuccess(c, data, <201|200>)` → `logActivity`
- [ ] Implement `channel.route.ts`: 4 routes with `requirePerm` + `validate`; `export default channelRoute`
- [ ] Mount in `issuance.route.ts`: `issuanceRoute.route("/channels", channelRoute)`
- [ ] Write integration tests: GET /channels 200, POST /channels 201 duplicate 400, PATCH /channels/:id 200 code immutable 400, DELETE /channels/:id 200 with issuances 409, RBAC matrix (401/403 per endpoint)
- [ ] Run all tests → GREEN
- [ ] Commit

---

### Task 3: Issuance Bulk Save + List + Rekap

**Files:**
- Create: `apps/api/src/modules/application/inventory/fg/issuance/issuance.service.ts`
- Create: `apps/api/src/modules/application/inventory/fg/issuance/issuance.controller.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/issuance/issuance.route.ts`
- Create: `apps/api/src/test/inventory/fg/issuance/issuance.service.test.ts`
- Create: `apps/api/src/test/inventory/fg/issuance/issuance.routes.test.ts`

**Produces:** `saveBulk` (PUT /), `list` (GET / with 6-month window), `rekap` (GET /rekap pivot per channel).

- [ ] Write unit test RED: saveBulk happy path (upsert rows), duplicate channel_code in bulk → 400, FG not found → 404, FG PENDING → 400, channel inactive → 400, channel not found → 400, row locked → 409, period too far future → 400, qty negative → Zod, P2002 race → 409
- [ ] Implement `issuance.service.ts` helpers:
  - `resolveFg(slug)` → findFirst FinishGood by slug (not found → 404, PENDING → 400, soft-deleted → 404)
  - `resolveChannel(code)` → findFirst FGIssuanceChannel by code (not found → 400, inactive → 400)
  - `validatePeriod(year, month)` → max = current month + 1
  - `checkLocked(fgId, year, month, channelId)` → findFirst by unique key, locked_at IS NOT NULL → 409
- [ ] Implement `saveBulk`: validate period + FG + channels + each item not locked → `$transaction` Promise.all upsert per item → return updated rows
- [ ] Implement `list`: resolve 6-month range from query or default (current-5 to current+1), findMany FGIssuance in range, group by FG → period_qtys array + total_qty, sort/paginate
- [ ] Implement `rekap`: findMany FGIssuance for single year+month, group by FG → pivot channels array, sort/paginate
- [ ] Run unit tests → GREEN
- [ ] Implement controller: thin wrappers for saveBulk (200), list (200), rekap (200)
- [ ] Route: register GET /, PUT /, GET /rekap with appropriate requirePerm and validate
- [ ] Write integration tests: PUT / happy 200, duplicate channel 400, locked row 409, GET / with filters 200, GET /rekap 200, RBAC matrix
- [ ] Commit

---

### Task 4: Lock/Unlock

**Files:**
- Modify: `apps/api/src/modules/application/inventory/fg/issuance/issuance.service.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/issuance/issuance.controller.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/issuance/issuance.route.ts`
- Create: `apps/api/src/test/inventory/fg/issuance/issuance.lock.test.ts`

**Produces:** `lock` (POST /lock). Issuance deletion is intentionally removed; corrections use PUT and parent FG hard-delete cascades.

- [ ] Write unit test RED: lock single row, lock period-wide, unlock, lock 0 rows → affected=0
- [ ] Implement `lock`: resolve FG → if channel_code present: findFirst by unique key, update locked_at/ locked_by. If absent: updateMany WHERE (fg_id, year, month). Action=unlock clears locked_at and locked_by. Return affected count.
- [ ] Run unit tests → GREEN
- [ ] Implement controller + route for POST /lock; add a 404 DELETE `/` tombstone guard to prevent fallback to parent FG `/:slug`
- [ ] Write integration tests: lock 200, unlock 200, DELETE `/` 404 without changing data, RBAC
- [ ] Commit

---

### Task 5: Export CSV

**Files:**
- Modify: `apps/api/src/modules/application/inventory/fg/issuance/issuance.service.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/issuance/issuance.controller.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/issuance/issuance.route.ts`
- Create: `apps/api/src/test/inventory/fg/issuance/issuance.export.test.ts`

**Produces:** `exportCsv` (list + rekap export endpoints).

- [ ] Write CSV export RED: UTF-8 BOM, CRLF, header match spec, round-trip parse valid
- [ ] Implement `exportCsv`: reuse list/rekap query → build CSV with manual RFC 4180 (not exceljs), BOM + CRLF, bounded rows
- [ ] Implement controller: return native `Response` with `Content-Type: text/csv` and `Content-Disposition: attachment`
- [ ] Add routes: GET /export and GET /rekap/export with `requirePerm("inventory:fg-issuance:export")`
- [ ] Write integration tests: round-trip (export → parse → header + data validate)
- [ ] Commit

---

### Task 6: FG Clean Cascade Cleanup

**Files:**
- Modify: `apps/api/prisma/schema.prisma`
- Create: `apps/api/prisma/migrations/20260722000000_fg_issuance_fg_cascade/migration.sql`
- Modify: `packages/shared/src/rbac/permissions.ts`
- Modify: `packages/shared/src/inventory/fg/issuance/issuance.schema.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/issuance/issuance.service.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/issuance/issuance.controller.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/issuance/issuance.route.ts`
- Modify: `apps/api/src/test/inventory/fg/issuance/issuance.lock.test.ts`
- Modify: `apps/api/src/test/migration/fg-issuance.test.ts`
- Create: `apps/api/src/test/inventory/fg/fg.clean.references.test.ts`
- Modify: `docs/superpowers/specs/2026-07-21-fg-issuance-design.md`

**Produces:** FG `clean()` hard-deletes trashed FGs and database-cascades their issuance rows.

- [ ] Write tests: soft-delete/restore preserve issuance; clean FG with locked and unlocked issuances deletes FG + child rows; other FG issuance rows remain
- [ ] Modify `schema.prisma`: `FGIssuance.fg onDelete: Cascade`; create migration replacing existing FK and removing stale `inventory:fg-issuance:delete` from `positions.permissions`
- [ ] Add DELETE `/issuance` 404 guard test; remove row-delete service/controller/route/schema/permission/tests
- [ ] Update migration test to assert FG FK CASCADE and channel FK RESTRICT
- [ ] Run test → GREEN
- [ ] Commit

---

### Task 7: Cross-Layer RBAC Matrix + Contract Fixtures

**Files:**
- Create: `apps/api/src/test/fixtures/fg-issuance-contract.ts`
- Create: `apps/api/src/test/inventory/fg/issuance/issuance.rbac.test.ts`

**Produces:** Fixture constants for valid/invalid payloads; table-driven RBAC test for all 11 active endpoints. The four import endpoints are added in Task 8, which must extend this matrix to 15 endpoints.

- [ ] Create fixture file: valid + invalid request/response examples for every endpoint
- [ ] Create RBAC matrix test: for each of 11 active endpoints, test unauthenticated 401, missing exact perm 403, unrelated registered perm 403, exact perm success, superadmin bypass. Exclude the DELETE `/` issuance tombstone because it intentionally has no authorization/business behavior.
- [ ] Run full backend gate: `cd apps/api && bun run gate`
- [ ] Commit

---

### Task 8: Import Pipeline (BullMQ)

**Files:**
- Create: `packages/shared/src/inventory/fg/issuance/import/import.schema.ts`
- Create: `apps/api/src/modules/application/inventory/fg/issuance/import/import.schema.ts`
- Create: `apps/api/src/modules/application/inventory/fg/issuance/import/import.service.ts`
- Create: `apps/api/src/modules/application/inventory/fg/issuance/import/import.controller.ts`
- Create: `apps/api/src/modules/application/inventory/fg/issuance/import/import.route.ts`
- Create: `apps/api/src/modules/application/inventory/fg/issuance/import/queue/issuance-import.queue.ts`
- Create: `apps/api/src/modules/application/inventory/fg/issuance/import/queue/issuance-import.worker.ts`
- Create: `apps/api/src/modules/application/inventory/fg/issuance/import/bulk/bulk.upsert.ts`
- Modify: `apps/api/src/config/queue.ts`
- Modify: `apps/api/src/lib/get.file.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/issuance/issuance.route.ts`
- Modify: `apps/api/src/worker.ts`
- Create: `apps/api/src/test/inventory/fg/issuance/import/import.service.test.ts`
- Create: `apps/api/src/test/inventory/fg/issuance/import/import.routes.test.ts`
- Create: `apps/api/src/test/inventory/fg/issuance/import/import.bulk.test.ts`
- Create: `apps/api/src/test/inventory/fg/issuance/import/import.worker.test.ts`
- Modify: `apps/api/src/test/inventory/fg/issuance/issuance.rbac.test.ts`

**Produces:** Full async import pipeline cloning the `fg/stock/import/` pattern.

- [ ] Clone `stock/import/import.schema.ts` pattern → issuance import schema in `@erp/shared` (CSV headers: CODE, QTY; MAX_ROWS=5000); keep only worker payload schema internal to BE
- [ ] Clone service: `preview` (parse CSV → validate rows → resolve FG codes → cache Redis), `getPreview` (fetch cached), `execute` (lock SET NX → enqueue → return 202), `getStatus` (job state + progress)
- [ ] Create queue + worker (concurrency 1, attempts 3, exponential backoff)
- [ ] Worker: validate payload with Zod; chunked bulk upsert via `Prisma.sql` + `Prisma.join` + `INSERT ... ON CONFLICT DO UPDATE`; skip locked rows atomically
- [ ] Register worker in `apps/api/src/worker.ts`
- [ ] Create controller + routes (4 endpoints: POST /preview, GET /preview/:id, POST /execute, GET /status/:id)
- [ ] Mount in `issuance.route.ts`: `issuanceRoute.route("/import", importRoute)`
- [ ] Write tests: preview happy 201, invalid rows, lock conflict 409, no cache 400, status 404, >MAX_ROWS 413, worker bulk upsert logic
- [ ] Extend `issuance.rbac.test.ts` with the four import endpoints; the complete matrix then covers 15 active endpoints.
- [ ] Commit

---

### Task 9: Frontend — Schema + Service + Queries + Hooks

**Files:**
- Create: `apps/web/src/features/inventory/fg/issuance/issuance.schema.ts`
- Create: `apps/web/src/features/inventory/fg/issuance/issuance.service.ts`
- Create: `apps/web/src/features/inventory/fg/issuance/issuance.queries.ts`
- Create: `apps/web/src/features/inventory/fg/issuance/use.issuance.ts`
- Create: `apps/web/src/features/inventory/fg/issuance/channel/channel.service.ts`
- Create: `apps/web/src/features/inventory/fg/issuance/channel/channel.queries.ts`
- Create: `apps/web/src/features/inventory/fg/issuance/channel/use.channel.ts`
- Create: `apps/web/src/test/inventory/fg/issuance/issuance.service.test.ts`
- Create: `apps/web/src/test/inventory/fg/issuance/use.issuance.test.ts`

**Produces:** Data layer complete — schemas from @erp/shared, apiFetch services, queryOptions factories, 5-way hooks.

- [ ] Create `issuance.schema.ts`: import DTOs directly from `@erp/shared/inventory/fg/issuance/issuance.schema` — no mirror
- [ ] Create `issuance.service.ts`: functional exports with `apiFetch` — `list(params)`, `saveBulk(body)`, `rekap(params)`, `lock(body)`, `exportCsv(params)` (raw fetch blob)
- [ ] Create `issuance.queries.ts`: `issuanceQueries.list(params)`, `issuanceQueries.rekap(params)` — queryOptions factory
- [ ] Create `use.issuance.ts` 5-way hooks:
  - `useIssuance` (READ: list + rekap via skipToken gating)
  - `useFormIssuance` (WRITE: saveBulk mutation)
  - `useActionIssuance` (ACTION: lock, export)
  - `useIssuanceTableState` (URL state via useSearch/navigate + useDebounce)
  - `useIssuanceQuery` (wrapper)
- [ ] Create channel sub-module: `channel.service.ts`, `channel.queries.ts`, `use.channel.ts`
- [ ] Write FE tests: service mock apiFetch, hooks queryOptions + mutation, skipToken gating
- [ ] Commit

---

### Task 10: Frontend — Routes + Components

**Files:**
- Create: `apps/web/src/app/(application)/inventory/fg/issuance/index.tsx`
- Create: `apps/web/src/app/(application)/inventory/fg/issuance/channels/index.tsx`
- Create: `apps/web/src/app/(application)/inventory/fg/issuance/import/index.tsx`
- Create: `apps/web/src/features/inventory/fg/issuance/components/index.tsx`
- Create: `apps/web/src/features/inventory/fg/issuance/components/table/columns.tsx`
- Create: `apps/web/src/features/inventory/fg/issuance/components/form/bulk-save.tsx`
- Create: `apps/web/src/features/inventory/fg/issuance/components/form/bulk-save-dialog.tsx`
- Create: `apps/web/src/test/inventory/fg/issuance/components/index.test.tsx`

**Produces:** Route entries + components — IssuanceList, channel manager, import UI.

- [ ] Create list route: `createFileRoute` + `validateSearch` using `QueryIssuanceSchema` + `loaderDeps` + `loader ensureQueryData(issuanceQueries.list(...))` + `component IssuancePage`
- [ ] Create `IssuanceList` component: Card header (search + channel filter dropdown from GET /channels + date range), DataTable with per-month columns + total, locked badge, action buttons (Edit/Lock/Export)
- [ ] Create bulk-save dialog: FG slug picker → form qty per channel → PUT / → success toast + invalidate
- [ ] Create `table/columns.tsx`: ColumnDef with SortableHeader, amber locked badge, action buttons gated by `<Can>`
- [ ] Create channel manager route + table (CRUD with active/inactive toggle)
- [ ] Create import route: file upload → preview table → execute with progress bar polling
- [ ] Add sidebar entry in `sidebar.config.ts` with `perm: inventory.fgIssuanceRead`
- [ ] Add `beforeLoad: requirePermission(context.store, PERMISSIONS.inventory.fgIssuanceRead)` to all routes
- [ ] Write component tests: render rows, open/close dialog, `handleApiFormError` display
- [ ] Commit

---

### Task 11: Final Gate

- [ ] Run `cd apps/api && bun run gate`
- [ ] Run `cd apps/web && bun run test && bun run build`
- [ ] Verify `git diff --check`, no secrets, no `_temp` files staged
- [ ] Run `bun run check:conventions` in both apps
- [ ] Independent final review
- [ ] PR to `dev`

---

## Release Gates

- [ ] Commit only reviewed exact-scope files
- [ ] Push to `feature/fg-issuance`
- [ ] Open PR to `dev`
- [ ] Require GitHub checks PASS
- [ ] Merge, migration, promote, deploy, QA each require separate approval
