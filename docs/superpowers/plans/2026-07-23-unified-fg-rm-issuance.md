# Unified FG/RM Issuance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move FG Issuance into a neutral Issuance domain, add full RM Issuance parity, and expose both through one permission-aware frontend workspace without stock mutation.

**Architecture:** `@erp/shared` is the contract gate. After Task 1 commits, backend and frontend are independent tracks: backend composes isolated `fg`, `rm`, and `channel` services under `inventory/issuance`, while frontend composes domain-specific feature folders through a shared pathname-tab shell. FG and RM retain separate persistence, services, imports, queues, Redis namespaces, query roots, and quantity rules.

**Tech Stack:** Bun, TypeScript, Zod 4, Hono, Prisma 7/PostgreSQL, Redis/ioredis, BullMQ, TanStack Start/Router/Query, React 19, Jotai, React Hook Form, Tailwind/Shadcn, Bun Test, Vitest/React Testing Library.

---

## Global Constraints and Execution Order

- Source of truth: `docs/superpowers/specs/2026-07-23-unified-fg-rm-issuance-design.md`.
- Work only on `feature/unified-issuance`. Do not edit or commit `.kilo/`.
- TDD is mandatory: add or move the focused test, run it red for the intended reason, implement the minimum behavior, then run it green.
- Task 1 is the only cross-track fork gate. Commit it before dispatching backend and frontend tasks.
- After Task 1, Task 2 starts the backend track and Task 9 starts the frontend track in parallel. Frontend does not wait for Prisma generation, migrations, backend services, or a running API.
- Backend dependency chain: Task 2, then Tasks 3 and 4 may proceed in parallel. Task 5 starts after both finish; Task 6 follows Task 5; Task 7 follows Task 6 because both extend the RM route. Task 8 follows Tasks 3-7.
- Frontend dependency chain: Task 9, then Tasks 10 and 11 may proceed in parallel, then Tasks 12 and 13. Task 14 runs after all backend and frontend consumers move.
- Never hand-edit `apps/web/src/routeTree.gen.ts`; regenerate it through `bun run build` or the configured TanStack Router plugin.
- All backend wire schemas live in `packages/shared`; backend schema files only re-export shared contracts plus internal worker schemas.
- No `any`, `as any`, `Record<string, any>`, bare `Function`, cross-feature service imports, raw SQL unsafe interpolation, or stock service calls from issuance.
- Keep FG route registration order `/rekap/export`, `/export`, `/rekap`, `/lock`, `/`, then `DELETE /` tombstone.
- Preserve FG integer behavior and formula safety. RM quantity is non-negative `Decimal(18,2)` and accepts at most two decimals.
- RM eligibility filters list, save, rekap, export, preview, execute, and selectors. Disabling eligibility preserves issuance and lock history.
- Mutations log activity. Multiple DB writes use transactions. Expected business errors remain 400/404/409 and are not translated into manual 500 responses.
- Import pipelines remain domain-isolated. Both use Redis `SET NX`, release in `finally`, bounded transaction chunks with explicit timeout, and registered workers.
- Action hooks own global errors exactly once; `notificationAtom` remains success-only.

## File Map

### Shared Contract Gate

- Move FG contracts from `packages/shared/src/inventory/fg/issuance/**` to `packages/shared/src/inventory/issuance/fg/**`.
- Create RM issuance contracts under `packages/shared/src/inventory/issuance/rm/**`.
- Rename channel contracts under `packages/shared/src/inventory/issuance/channel/**`.
- Extend `packages/shared/src/inventory/rm/rm.schema.ts` and `packages/shared/src/inventory/rm/import/import.schema.ts` for eligibility.
- Extend `packages/shared/src/rbac/permissions.ts` with RM issuance and neutral channel permissions.

### Backend Track

- Modify `apps/api/prisma/schema.prisma`, add one migration, update `apps/api/prisma/seed.ts`, and replace migration expectations.
- Relocate `apps/api/src/modules/application/inventory/fg/issuance/**` to `apps/api/src/modules/application/inventory/issuance/fg/**`.
- Relocate channel CRUD to `apps/api/src/modules/application/inventory/issuance/channel/**`.
- Create RM issuance route/controller/service/schema/import files under `apps/api/src/modules/application/inventory/issuance/rm/**`.
- Mount the neutral route from `apps/api/src/modules/application/inventory/inventory.route.ts` and remove the FG child mount.
- Extend RM master CRUD/import/sheet files for `is_can_forecast`.
- Add `RM_ISSUANCE_IMPORT` to `apps/api/src/config/queue.ts` and register its worker in `apps/api/src/worker.ts`.

### Frontend Track

- Relocate `apps/web/src/features/inventory/fg/issuance/**` to `apps/web/src/features/inventory/issuance/fg/**` and channel files to `inventory/issuance/channel/**`.
- Create shell and RM domain files under `apps/web/src/features/inventory/issuance/**`.
- Replace old route files with `apps/web/src/app/(application)/inventory/issuance/**`.
- Update `apps/web/src/components/layout/sidebar.config.ts`, permission tests, RM master forms/table/import, and all moved tests.

---

### Task 1: Commit Shared Contracts and Permission Registry

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `rbac-permissions`, `test-driven-development`

**Files:**

- Create: `packages/shared/src/inventory/issuance/fg/issuance.schema.ts`
- Create: `packages/shared/src/inventory/issuance/fg/import/import.schema.ts`
- Create: `packages/shared/src/inventory/issuance/channel/channel.schema.ts`
- Create: `packages/shared/src/inventory/issuance/rm/issuance.schema.ts`
- Create: `packages/shared/src/inventory/issuance/rm/import/import.schema.ts`
- Modify: `packages/shared/src/inventory/rm/rm.schema.ts`
- Modify: `packages/shared/src/inventory/rm/import/import.schema.ts`
- Modify: `packages/shared/src/rbac/permissions.ts`
- Create: `packages/shared/src/inventory/issuance/issuance.schema.test.ts`
- Modify: `packages/shared/src/rbac/permissions.test.ts`

- [ ] **Step 1: Write failing contract and permission tests**

Test exact invariants, not snapshots:

```ts
expect(
  RequestFGIssuanceSchema.safeParse({
    fg_slug: "fg-a",
    channels: [{ channel_code: "WEB", qty: 1.5 }],
  }).success,
).toBe(false);
expect(
  RequestRMIssuanceSchema.safeParse({
    rm_slug: "rm-a",
    channels: [{ channel_code: "WEB", qty: 1.25 }],
  }).success,
).toBe(true);
expect(
  RequestRMIssuanceSchema.safeParse({
    rm_slug: "rm-a",
    channels: [{ channel_code: "WEB", qty: 1.234 }],
  }).success,
).toBe(false);
expect(
  RMImportRowSchema.parse({
    SLUG: "",
    BARCODE: "RM-001",
    "MATERIAL NAME": "Alcohol",
    CATEGORY: "Solvent",
    UOM: "L",
    MOQ: 0,
    "MIN STOCK": 0,
    "LEAD TIME": 0,
    SUPPLIER: "",
    PRICE: 0,
    "CAN FORECAST": "TRUE",
  })["CAN FORECAST"],
).toBe(true);
expect(PERMISSIONS.inventory.rmIssuanceRead).toBe("inventory:rm-issuance:read");
expect(PERMISSIONS.inventory.issuanceChannelManage).toBe(
  "inventory:issuance-channel:manage",
);
```

Also assert the four Request/Response/Query/Param pairs are exported for FG, RM, and channel, and that RM issuance import headers are exactly `BARCODE,QTY`.

- [ ] **Step 2: Run the shared tests and verify red**

Run: `rtk test bun test src/inventory/issuance/issuance.schema.test.ts src/rbac/permissions.test.ts` from `packages/shared`.

Expected: FAIL because neutral paths, RM contracts, and permission leaves do not exist.

- [ ] **Step 3: Move and normalize FG/channel contracts**

Copy current behavior into the neutral paths, then rename public symbols consistently:

```ts
export const RequestFGIssuanceSchema = /* existing FG request shape */;
export type RequestFGIssuanceDTO = z.input<typeof RequestFGIssuanceSchema>;

export const RequestIssuanceChannelSchema = /* current channel request shape */;
export type RequestIssuanceChannelDTO = z.input<typeof RequestIssuanceChannelSchema>;
```

Preserve current FG list, rekap, lock, import, status, and response semantics. Do not leave duplicate exports under the old path after Task 14.

- [ ] **Step 4: Add RM issuance and RM eligibility contracts**

Use a decimal refinement that rejects finite values with more than two decimals:

```ts
const RM_ISSUANCE_QTY = z
  .number()
  .finite()
  .min(0)
  .refine(
    (value) => Number.isInteger(value * 100),
    "QTY maksimal dua angka desimal",
  );

export const RequestRMIssuanceSchema = z
  .object({
    rm_slug: z.string().trim().min(1),
    year: z.number().int().min(2020).max(2099),
    month: z.number().int().min(1).max(12),
    channels: z
      .array(
        z.object({
          channel_code: z.string().trim().min(1).max(40),
          qty: RM_ISSUANCE_QTY,
        }),
      )
      .min(1),
  })
  .strict();
```

Add `is_can_forecast` to `RequestRMSchema` with default `false`, `ResponseRMSchema`, and `QueryRMSchema`. Add a bounded bulk action schema `{ slugs: string[1..100], is_can_forecast: boolean }`. Add `CAN FORECAST` to RM master import, parse trimmed case-insensitive `TRUE`/`FALSE`, and expose `is_can_forecast` in preview rows.

- [ ] **Step 5: Add neutral and RM permissions**

Replace `fgIssuanceChManage` with `issuanceChannelManage` and add `rmIssuanceRead`, `rmIssuanceWrite`, `rmIssuanceLock`, `rmIssuanceExport`, and `rmIssuanceImport`. Keep FG permission keys unchanged.

- [ ] **Step 6: Run the contract gate**

Run: `rtk test bun test src/inventory/issuance/issuance.schema.test.ts src/rbac/permissions.test.ts && rtk tsc --noEmit` from `packages/shared`.

Expected: all tests PASS and typecheck exits 0.

- [ ] **Step 7: Commit the fork point**

```bash
rtk git add packages/shared/src/inventory packages/shared/src/rbac
rtk git commit -m "feat(issuance): add shared FG RM contracts"
```

---

### Task 2: Add Safe Database Migration and Prisma Models

**REQUIRED SKILL:** `backend-database`, `backend-testing`, `test-driven-development`

**Files:**

- Modify: `apps/api/prisma/schema.prisma`
- Create: `apps/api/prisma/migrations/20260723110000_unified_fg_rm_issuance/migration.sql`
- Modify: `apps/api/prisma/seed.ts`
- Replace: `apps/api/src/test/migration/fg-issuance.test.ts`
- Create: `apps/api/src/test/migration/unified-issuance.test.ts`

- [ ] **Step 1: Write migration preservation tests first**

Capture channel `(id, code)` and FG issuance references before applying the migration fixture, then assert after migration:

```ts
expect(afterChannels).toEqual(beforeChannels);
expect(afterFGCount).toBe(beforeFGCount);
expect(orphanedFGChannels).toBe(0);
expect(
  await prisma.rawMaterial.count({
    where: { is_can_forecast: { not: false } },
  }),
).toBe(0);
await expect(createRMQty("-0.01")).rejects.toThrow();
await expect(createDuplicateRMIssuance()).rejects.toThrow();
```

- [ ] **Step 2: Run migration tests and verify red**

Run: `rtk test bun test src/test/migration/unified-issuance.test.ts` from `apps/api`.

Expected: FAIL because `issuance_channels`, `RMIssuance`, and `is_can_forecast` do not exist.

- [ ] **Step 3: Update Prisma schema**

Apply the exact models and indexes from the spec: `RawMaterial.is_can_forecast`, `rm_issuances`, `IssuanceChannel`, and `RMIssuance`. Keep FG quantity `Int`; use `Decimal @db.Decimal(18,2)` for RM.

- [ ] **Step 4: Write the in-place SQL migration**

The migration must use this sequence:

```sql
ALTER TABLE "fg_issuance_channels" RENAME TO "issuance_channels";
ALTER INDEX "fg_issuance_channels_pkey" RENAME TO "issuance_channels_pkey";
ALTER INDEX "fg_issuance_channels_code_key" RENAME TO "issuance_channels_code_key";
ALTER TABLE "raw_materials" ADD COLUMN "is_can_forecast" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "raw_materials_is_can_forecast_deleted_at_idx" ON "raw_materials"("is_can_forecast", "deleted_at");
CREATE TABLE "rm_issuances" (/* columns exactly matching schema.prisma */);
ALTER TABLE "rm_issuances" ADD CONSTRAINT "rm_issuances_qty_nonnegative" CHECK ("qty" >= 0);
```

Create unique/index/FK constraints without dropping the renamed channel table. Add SQL to migrate every `positions.permissions` array occurrence from `inventory:fg-issuance-channel:manage` to `inventory:issuance-channel:manage` while preserving all other entries and avoiding duplicates.

- [ ] **Step 5: Update seed safety**

Rename the Prisma delegate to `issuanceChannel`, retain idempotent channel upserts with `update: {}`, and do not create or modify FG/RM issuance rows. Existing RM seed rows rely on the database default `false`.

- [ ] **Step 6: Validate and run migration tests**

Run from `apps/api`:

```bash
rtk prisma format
rtk prisma validate
rtk prisma generate
rtk test bun test src/test/migration/unified-issuance.test.ts
```

Expected: all commands exit 0 and migration tests PASS.

- [ ] **Step 7: Commit**

```bash
rtk git add apps/api/prisma apps/api/src/test/migration
rtk git commit -m "feat(issuance): add RM issuance persistence"
```

---

### Task 3: Extend RM Master Eligibility, Import, and Sheet Sync

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-import-pipeline`, `backend-sheet-sync`, `backend-testing`, `backend-type-safety`, `rbac-permissions`, `test-driven-development`

**Files:**

- Modify: `apps/api/src/modules/application/inventory/rm/rm.schema.ts`
- Modify: `apps/api/src/modules/application/inventory/rm/rm.service.ts`
- Modify: `apps/api/src/modules/application/inventory/rm/rm.controller.ts`
- Modify: `apps/api/src/modules/application/inventory/rm/rm.route.ts`
- Modify: `apps/api/src/modules/application/inventory/rm/import/import.service.ts`
- Modify: `apps/api/src/modules/application/inventory/rm/import/bulk/bulk.upsert.ts`
- Modify: `apps/api/src/modules/application/inventory/rm/sheet/sheet.service.ts`
- Modify: `apps/api/src/modules/application/inventory/rm/sheet/sheet.utils.ts`
- Modify: `apps/api/src/test/inventory/rm/rm.service.test.ts`
- Modify: `apps/api/src/test/inventory/rm/rm.routes.test.ts`
- Modify: `apps/api/src/test/inventory/rm/import/import.service.test.ts`
- Modify: `apps/api/src/test/inventory/rm/import/import.worker.test.ts`
- Modify: `apps/api/src/test/inventory/rm/sheet/sheet.utils.test.ts`
- Modify: `apps/api/src/test/inventory/rm/sheet/sheet.service.resync.test.ts`

- [ ] **Step 1: Add failing eligibility lifecycle tests**

Test create default false, explicit true, query filtering, bulk selected slugs, disable preserving RM issuance/locks, hard-delete cascade, and sheet enqueue. Test import blank semantics: new row false, update existing preserves current value, explicit `TRUE`/`FALSE` updates it.

- [ ] **Step 2: Run focused RM tests red**

Run: `rtk test bun test src/test/inventory/rm/rm.service.test.ts src/test/inventory/rm/rm.routes.test.ts src/test/inventory/rm/import src/test/inventory/rm/sheet` from `apps/api`.

Expected: FAIL on missing eligibility fields/action/header mapping.

- [ ] **Step 3: Implement CRUD and bulk eligibility**

Map `is_can_forecast` in `mapResponse`, `buildRMWhere`, create, update, and export rows. Add service:

```ts
export const setForecastEligibility = async (
  slugs: string[],
  isCanForecast: boolean,
  actorEmail: string,
): Promise<{ affected: number }> => {
  const result = await prisma.rawMaterial.updateMany({
    where: { slug: { in: slugs }, deleted_at: null },
    data: { is_can_forecast: isCanForecast, updated_by: actorEmail },
  });
  return { affected: result.count };
};
```

Expose `PATCH /forecast-eligibility` before `/:slug`, require `inventory:rm:write`, validate the derived shared action schema, and log the successful mutation.

- [ ] **Step 4: Persist eligibility in RM master import**

Add `is_can_forecast` to preview parsing. Extend both Phase U update values and Phase I insert values/column lists in `bulk.upsert.ts`. Preserve existing eligibility for blank update cells; explicit values override. Skip mode never changes existing rows.

- [ ] **Step 5: Expand RM Sheet to A:M**

Set expected headers to include `CAN FORECAST` after `LOCAL/IMPORT`. Update `HEADER_RANGE`, `APPEND_ANCHOR`, `rowDataRange`, resync write/clear ranges, and append `rm.is_can_forecast ? "TRUE" : "FALSE"` in `rmToDataRow`.

- [ ] **Step 6: Run focused RM tests green**

Run the Step 2 command again.

Expected: all focused RM tests PASS.

- [ ] **Step 7: Commit**

```bash
rtk git add apps/api/src/modules/application/inventory/rm apps/api/src/test/inventory/rm
rtk git commit -m "feat(rm): add forecast eligibility"
```

---

### Task 4: Relocate FG Backend and Neutralize Channel CRUD

**REQUIRED SKILL:** `backend-dev-flow`, `backend-service`, `backend-controller-routes`, `backend-testing`, `backend-type-safety`, `rbac-permissions`, `test-driven-development`

**Files:**

- Create/move: `apps/api/src/modules/application/inventory/issuance/issuance.route.ts`
- Move: `apps/api/src/modules/application/inventory/fg/issuance/{issuance.*,import/**}` to `apps/api/src/modules/application/inventory/issuance/fg/**`
- Move: `apps/api/src/modules/application/inventory/fg/issuance/channel/**` to `apps/api/src/modules/application/inventory/issuance/channel/**`
- Modify: `apps/api/src/modules/application/inventory/inventory.route.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/fg.route.ts`
- Modify: `apps/api/src/worker.ts`
- Move/update: `apps/api/src/test/inventory/fg/issuance/**` to `apps/api/src/test/inventory/issuance/fg/**`
- Modify: `apps/api/src/test/fixtures/fg-issuance-contract.ts`
- Modify: `apps/api/src/test/inventory/fg/fg.clean.references.test.ts`

- [ ] **Step 1: Move tests and change expected paths first**

Change bases to `/api/app/inventory/issuance/fg`, `/api/app/inventory/issuance/fg/import`, and `/api/app/inventory/issuance/channels`. Add an assertion that `/api/app/inventory/fg/issuance` returns 404. Update shared imports to `@erp/shared/inventory/issuance/**`.

- [ ] **Step 2: Run the moved FG suite red**

Run: `rtk test bun test src/test/inventory/issuance/fg src/test/inventory/fg/fg.clean.references.test.ts` from `apps/api`.

Expected: FAIL because neutral backend routes are not mounted.

- [ ] **Step 3: Move FG files with behavior preserved**

Update relative imports and Prisma delegate names only. Preserve typed paged SQL, SQL sort whitelists, FG integer quantity, locks, export cap/format, formula defenses, Redis prefix, queue identity, and existing import result behavior.

- [ ] **Step 4: Neutralize channel service**

Rename public schemas and Prisma delegates. Channel delete must rely on FK restriction or count both `fg_issuances` and `rm_issuances`, then map the referenced case to `409 CHANNEL_HAS_ISSUANCES`. Read routes allow FG read, RM read, or manage; writes require neutral manage permission.

- [ ] **Step 5: Mount neutral composition route**

```ts
const issuanceRoute = new Hono<{ Variables: { user: RequestUser } }>();
issuanceRoute.route("/fg", fgIssuanceRoute);
issuanceRoute.route("/channels", channelRoute);
export default issuanceRoute;
```

Mount at `/issuance` in `inventory.route.ts`; remove `/issuance` from `fg.route.ts`. Preserve route ordering and root tombstone in the FG child router. Update worker import path.

- [ ] **Step 6: Run FG regression and architecture tests**

Run from `apps/api`:

```bash
rtk test bun test src/test/inventory/issuance/fg src/test/inventory/fg/fg.clean.references.test.ts
rtk test bun test src/test/arch/
```

Expected: all tests PASS.

- [ ] **Step 7: Commit**

```bash
rtk git add apps/api/src/modules/application/inventory apps/api/src/test/inventory apps/api/src/test/fixtures apps/api/src/worker.ts
rtk git commit -m "refactor(issuance): move FG to neutral domain"
```

---

### Task 5: Implement RM Issuance Service, Locking, and CSV Export

**REQUIRED SKILL:** `backend-service`, `backend-export-csv`, `backend-testing`, `backend-type-safety`, `test-driven-development`

**Files:**

- Create: `apps/api/src/modules/application/inventory/issuance/rm/issuance.schema.ts`
- Create: `apps/api/src/modules/application/inventory/issuance/rm/issuance.service.ts`
- Create: `apps/api/src/test/inventory/issuance/rm/issuance.service.test.ts`
- Create: `apps/api/src/test/inventory/issuance/rm/issuance.lock.test.ts`
- Create: `apps/api/src/test/inventory/issuance/rm/issuance.export.test.ts`

- [ ] **Step 1: Write failing service tests**

Cover list/rekap paging, eligible-only visibility, disable/re-enable history, missing/deleted/ineligible RM, inactive channel, duplicate channel, period boundary, decimal mapping, direct save lock conflict, period-wide lock with absent `channel_code`, concurrent upsert, CSV BOM/CRLF/header/escaping/row cap, export-to-preview round-trip, and zero stock/movement mutation.

- [ ] **Step 2: Run tests red**

Run: `rtk test bun test src/test/inventory/issuance/rm/issuance.service.test.ts src/test/inventory/issuance/rm/issuance.lock.test.ts src/test/inventory/issuance/rm/issuance.export.test.ts` from `apps/api`.

Expected: FAIL because the RM service does not exist.

- [ ] **Step 3: Implement typed list and rekap reads**

Follow the current FG paged-ID pattern. Use typed `$queryRaw` rows, tagged parameters, `Prisma.join`, and a static sort-expression map. Join `raw_materials` with `is_can_forecast = true AND deleted_at IS NULL`. Convert `Decimal` only in response mapping.

- [ ] **Step 4: Implement bulk save atomically**

Resolve RM by `rm_slug`, channels by code, reject duplicate channels, inactive channels, invalid period, and locked rows. Use a transaction and database unique constraint to handle races. Do not import stock services or write `rm_stocks`/`stock_movements`.

- [ ] **Step 5: Implement lock/unlock**

Apply lock state for one channel when `channel_code` exists, otherwise all rows in the entity-period. Preserve hidden lock rows when eligibility is disabled. Re-enabling must surface existing locks.

- [ ] **Step 6: Implement CSV exports**

Use `BARCODE,QTY`, UTF-8 BOM, CRLF, RFC 4180 escaping, `text/csv`, formula defense, and `EXPORT_MAX_ROWS`. Keep list and rekap exports within the same eligibility filter and stable decimal formatting.

- [ ] **Step 7: Run service tests green**

Run the Step 2 command again.

Expected: all tests PASS.

- [ ] **Step 8: Commit**

```bash
rtk git add apps/api/src/modules/application/inventory/issuance/rm apps/api/src/test/inventory/issuance/rm
rtk git commit -m "feat(rm-issuance): add service and export"
```

---

### Task 6: Add RM Issuance Controllers, Routes, and RBAC Matrix

**REQUIRED SKILL:** `backend-controller-routes`, `backend-testing`, `backend-type-safety`, `rbac-permissions`, `test-driven-development`

**Files:**

- Create: `apps/api/src/modules/application/inventory/issuance/rm/issuance.controller.ts`
- Create: `apps/api/src/modules/application/inventory/issuance/rm/issuance.route.ts`
- Modify: `apps/api/src/modules/application/inventory/issuance/issuance.route.ts`
- Create: `apps/api/src/test/inventory/issuance/rm/issuance.routes.test.ts`
- Create: `apps/api/src/test/inventory/issuance/rm/issuance.rbac.test.ts`

- [ ] **Step 1: Write failing route and RBAC tests**

Assert all six RM base endpoints, status codes, validation responses, `DELETE /` tombstone, unauthenticated 401, unrelated 403, exact permission success, and system-admin bypass.

- [ ] **Step 2: Run tests red**

Run: `rtk test bun test src/test/inventory/issuance/rm/issuance.routes.test.ts src/test/inventory/issuance/rm/issuance.rbac.test.ts` from `apps/api`.

Expected: FAIL with 404 for `/api/app/inventory/issuance/rm`.

- [ ] **Step 3: Add thin handlers and ordered routes**

Handlers call service functions, use `getValidated`, derive `actorEmail` from `RequestUser`, call `logActivity` after successful save/lock, and return `sendSuccess`. Register `/rekap/export`, `/export`, `/rekap`, `/lock`, `/`, and tombstone in that order.

- [ ] **Step 4: Mount RM child route and run tests green**

Mount `issuanceRoute.route("/rm", rmIssuanceRoute)`, then rerun Step 2.

Expected: all route and RBAC tests PASS.

- [ ] **Step 5: Commit**

```bash
rtk git add apps/api/src/modules/application/inventory/issuance apps/api/src/test/inventory/issuance/rm
rtk git commit -m "feat(rm-issuance): add routes and RBAC"
```

---

### Task 7: Add Isolated RM Issuance Import Pipeline

**REQUIRED SKILL:** `backend-import-pipeline`, `backend-service`, `backend-controller-routes`, `backend-testing`, `backend-type-safety`, `rbac-permissions`, `test-driven-development`

**Files:**

- Create: `apps/api/src/modules/application/inventory/issuance/rm/import/import.schema.ts`
- Create: `apps/api/src/modules/application/inventory/issuance/rm/import/import.service.ts`
- Create: `apps/api/src/modules/application/inventory/issuance/rm/import/import.controller.ts`
- Create: `apps/api/src/modules/application/inventory/issuance/rm/import/import.route.ts`
- Create: `apps/api/src/modules/application/inventory/issuance/rm/import/bulk/bulk.upsert.ts`
- Create: `apps/api/src/modules/application/inventory/issuance/rm/import/queue/issuance-import.queue.ts`
- Create: `apps/api/src/modules/application/inventory/issuance/rm/import/queue/issuance-import.worker.ts`
- Modify: `apps/api/src/modules/application/inventory/issuance/rm/issuance.route.ts`
- Modify: `apps/api/src/config/queue.ts`
- Modify: `apps/api/src/worker.ts`
- Create: `apps/api/src/test/inventory/issuance/rm/import/import.service.test.ts`
- Create: `apps/api/src/test/inventory/issuance/rm/import/import.routes.test.ts`
- Create: `apps/api/src/test/inventory/issuance/rm/import/import.worker.test.ts`
- Create: `apps/api/src/test/inventory/issuance/rm/import/import.bulk.test.ts`

- [ ] **Step 1: Write failing import tests**

Cover exact `BARCODE,QTY` headers; duplicate/formula barcode; missing/deleted/ineligible RM; fractional precision; extension, 10 MB, and row caps; preview ownership; Redis lock; execute 202; status; worker revalidation after preview; inactive channel; lock skip warnings/counts; retry/failure; terminal result; and namespace isolation from FG.

- [ ] **Step 2: Run tests red**

Run: `rtk test bun test src/test/inventory/issuance/rm/import` from `apps/api`.

Expected: FAIL because RM issuance import modules and queue are absent.

- [ ] **Step 3: Implement preview and execute service**

Use prefix `rm:issuance:import`. Parse CSV with shared schema, resolve barcodes in one query, attach Indonesian row errors, cache preview by actor, and acquire `${PREFIX}:lock:${importId}` with `SET NX EX`. Release failed enqueue locks in `finally`.

- [ ] **Step 4: Implement worker and chunked upsert**

Add `QUEUES.RM_ISSUANCE_IMPORT`. Worker revalidates RM eligibility/channel/locks, builds Decimal-safe rows, and applies chunks with explicit `{ maxWait: 10_000, timeout: 60_000 }`. Return `{ import_id, year, month, channel_code, total, applied, skipped, warnings }`.

- [ ] **Step 5: Add routes and worker registration**

Mount import under `/rm/import`, require `inventory:rm-issuance:import`, return 201 for preview, 200 for preview/status, and 202 for execute. Register `createRMIssuanceImportWorker()` in `worker.ts`.

- [ ] **Step 6: Run import tests green**

Run Step 2 again.

Expected: all tests PASS.

- [ ] **Step 7: Commit**

```bash
rtk git add apps/api/src/modules/application/inventory/issuance/rm apps/api/src/test/inventory/issuance/rm/import apps/api/src/config/queue.ts apps/api/src/worker.ts
rtk git commit -m "feat(rm-issuance): add async CSV import"
```

---

### Task 8: Complete Backend Security and Regression Gate

**REQUIRED SKILL:** `backend-security-review`, `backend-code-review`, `requesting-code-review`, `verification-before-completion`

**Files:**

- Verify/fix only: all backend/shared files changed in Tasks 1-7

- [ ] **Step 1: Search forbidden old and unsafe patterns**

Run repository searches for `@erp/shared/inventory/fg/issuance`, `/inventory/fg/issuance`, `prisma.fGIssuanceChannel`, `$queryRawUnsafe`, issuance imports of `stock.service`, explicit `any`, and missing route permissions. At this stage old frontend references may remain; backend/shared references must be zero.

- [ ] **Step 2: Run backend architecture and focused regression suites**

Run from `apps/api`:

```bash
rtk test bun test src/test/arch/
rtk test bun test src/test/migration/unified-issuance.test.ts
rtk test bun test src/test/inventory/issuance src/test/inventory/rm
```

Expected: all tests PASS.

- [ ] **Step 3: Perform security review and fix findings**

Review route authorization, channel data exposure, upload type/size/row limits, formula injection, Redis ownership/locks, raw SQL parameters and sort whitelist, queue retries, transaction timeouts, Decimal bounds, and stock isolation. Add focused regression tests before each fix.

- [ ] **Step 4: Commit only if review produced fixes**

```bash
rtk git add apps/api packages/shared
rtk git commit -m "fix(issuance): remediate backend review findings"
```

---

### Task 9: Build Permission-Aware Issuance Shell and Route Skeleton

**REQUIRED SKILL:** `frontend-dev-flow`, `frontend-ui-design`, `frontend-testing`, `rbac-permissions`, `test-driven-development`

**Files:**

- Create: `apps/web/src/features/inventory/issuance/components/issuance-shell.tsx`
- Create: `apps/web/src/app/(application)/inventory/issuance/index.tsx`
- Create: `apps/web/src/app/(application)/inventory/issuance/fg/index.tsx`
- Create: `apps/web/src/app/(application)/inventory/issuance/rm/index.tsx`
- Create: `apps/web/src/app/(application)/inventory/issuance/channels/index.tsx`
- Create: `apps/web/src/test/inventory/issuance/issuance-shell.test.tsx`
- Create: `apps/web/src/test/inventory/issuance/issuance-routes.test.tsx`
- Modify: `apps/web/src/components/layout/sidebar.config.ts`
- Modify: `apps/web/src/test/layout/sidebar.permissions.test.ts`

- [x] **Step 1: Write failing shell, redirect, and sidebar tests**

Assert FG-first redirect, RM fallback, 403/no redirect without either read permission, hidden unauthorized tabs, channel tab only with manage, direct route guards, and one sidebar `Issuance` entry pointing to `/inventory/issuance`.

- [x] **Step 2: Run tests red**

Run: `rtk vitest run src/test/inventory/issuance/issuance-shell.test.tsx src/test/inventory/issuance/issuance-routes.test.tsx src/test/layout/sidebar.permissions.test.ts` from `apps/web`.

Expected: FAIL because neutral routes and sidebar entry do not exist.

- [x] **Step 3: Implement route-aware shell**

Use links to `/inventory/issuance/fg`, `/inventory/issuance/rm`, and `/inventory/issuance/channels`; derive visibility from the same auth atoms used by `<Can>` and route guards. Do not store active tab in local state.

- [x] **Step 4: Implement index redirect and guarded route skeletons**

Read current user permissions in `beforeLoad`: redirect to FG first, else RM. If neither data-read permission exists, throw `new ApiClientError(403, "Permission required: inventory issuance read")` so `RouteError` renders the established 403 state instead of redirecting to the dashboard. Guards use FG read, RM read, and channel manage respectively. Skeleton child routes render the shell with temporary child outlets only; domain pages land in later tasks.

- [x] **Step 5: Replace sidebar group**

Remove the four old FG issuance children. Add one `Issuance` item with visibility when the user has FG read, RM read, or channel manage, and URL `/inventory/issuance`.

- [x] **Step 6: Run tests green and architecture gate**

```bash
rtk vitest run src/test/inventory/issuance/issuance-shell.test.tsx src/test/inventory/issuance/issuance-routes.test.tsx src/test/layout/sidebar.permissions.test.ts
rtk vitest run src/test/arch/
```

Expected: all tests PASS.

- [x] **Step 7: Commit**

```bash
rtk git add apps/web/src/features/inventory/issuance apps/web/src/app/'(application)'/inventory/issuance apps/web/src/components/layout/sidebar.config.ts apps/web/src/test
rtk git commit -m "feat(issuance): add unified workspace shell"
```

---

### Task 10: Relocate FG Frontend Without Behavior Regression

**REQUIRED SKILL:** `frontend-dev-flow`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-testing`, `test-driven-development`

**Files:**

- Move: `apps/web/src/features/inventory/fg/issuance/**` to `apps/web/src/features/inventory/issuance/fg/**`
- Move channel files to: `apps/web/src/features/inventory/issuance/channel/**`
- Move/update tests: `apps/web/src/test/inventory/fg/issuance/**` to `apps/web/src/test/inventory/issuance/fg/**`
- Modify: `apps/web/src/app/(application)/inventory/issuance/fg/index.tsx`
- Create: `apps/web/src/app/(application)/inventory/issuance/fg/import/index.tsx`
- Modify: `apps/web/src/app/(application)/inventory/issuance/channels/index.tsx`

- [ ] **Step 1: Move tests and change expected URLs/imports first**

Change API bases to `/inventory/issuance/fg` and `/inventory/issuance/channels`, query root to `["inventory", "issuance", "fg"]`, route links to neutral paths, and shared imports to `@erp/shared/inventory/issuance/**`.

- [ ] **Step 2: Run moved FG tests red**

Run: `rtk vitest run src/test/inventory/issuance/fg` from `apps/web`.

Expected: FAIL because moved feature modules and routes do not exist.

- [ ] **Step 3: Move FG data and UI files**

Update service URLs, query roots, route IDs, import paths, links, guards, and channel invalidation. Keep current list/rekap switch, `rekap.tsx`, dialogs, CSV import safeguards, pending/error states, and terminal recovery behavior unchanged.

- [ ] **Step 4: Integrate pages with shell**

FG route renders the shell plus current list/rekap page. FG import route requires import permission and prevents shell domain switching during pending preview/execute. Channel route renders neutral channel management and invalidates FG/RM roots after mutations.

- [ ] **Step 5: Run FG tests green**

Run Step 2 again.

Expected: all moved FG tests PASS.

- [ ] **Step 6: Commit**

```bash
rtk git add apps/web/src/features/inventory apps/web/src/app/'(application)'/inventory/issuance apps/web/src/test/inventory/issuance
rtk git commit -m "refactor(issuance): move FG frontend"
```

---

### Task 11: Add RM Issuance Frontend Data Layer

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-query-hooks`, `frontend-testing`, `test-driven-development`

**Files:**

- Create: `apps/web/src/features/inventory/issuance/rm/issuance.service.ts`
- Create: `apps/web/src/features/inventory/issuance/rm/issuance.queries.ts`
- Create: `apps/web/src/features/inventory/issuance/rm/use.issuance.ts`
- Create: `apps/web/src/test/inventory/issuance/rm/issuance.service.test.ts`
- Create: `apps/web/src/test/inventory/issuance/rm/use.issuance.test.tsx`

- [ ] **Step 1: Write failing service and hook tests**

Assert all RM URLs, pagination omission for exports, distinct query root, list/rekap query options, success-only notifications, one global error write, focused invalidation, and table-state route search under `/inventory/issuance/rm`.

- [ ] **Step 2: Run tests red**

Run: `rtk vitest run src/test/inventory/issuance/rm/issuance.service.test.ts src/test/inventory/issuance/rm/use.issuance.test.tsx` from `apps/web`.

Expected: FAIL because RM issuance data modules do not exist.

- [ ] **Step 3: Implement service and query factory**

Import DTOs directly from `@erp/shared/inventory/issuance/rm/issuance.schema`. Use base `/inventory/issuance/rm` and query root `["inventory", "issuance", "rm"]`. Provide list, rekap, bulk save, lock, list export, and rekap export functions.

- [ ] **Step 4: Implement hooks**

Use explicit `useMutation<ResponseDTO, ApiClientError, RequestDTO>` generics. Name writes `useFormRMIssuance` and actions `useActionRMIssuance`. Action `onError` writes `errorAtom`; components do not repeat global errors.

- [ ] **Step 5: Run tests green and commit**

Run Step 2, expect PASS, then:

```bash
rtk git add apps/web/src/features/inventory/issuance/rm apps/web/src/test/inventory/issuance/rm
rtk git commit -m "feat(rm-issuance): add frontend data layer"
```

---

### Task 12: Build RM Issuance List, Rekap, and Dialog UI

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-query-hooks`, `frontend-testing`, `rbac-permissions`, `test-driven-development`

**Files:**

- Create: `apps/web/src/features/inventory/issuance/rm/components/index.tsx`
- Create: `apps/web/src/features/inventory/issuance/rm/components/rekap.tsx`
- Create: `apps/web/src/features/inventory/issuance/rm/components/table/columns.tsx`
- Create: `apps/web/src/features/inventory/issuance/rm/components/table/rekap-columns.tsx`
- Create: `apps/web/src/features/inventory/issuance/rm/components/form/rm-picker.tsx`
- Create: `apps/web/src/features/inventory/issuance/rm/components/form/bulk-save-dialog.tsx`
- Create: `apps/web/src/features/inventory/issuance/rm/components/form/lock-dialog.tsx`
- Modify: `apps/web/src/app/(application)/inventory/issuance/rm/index.tsx`
- Create: `apps/web/src/test/inventory/issuance/rm/components/index.test.tsx`
- Create: `apps/web/src/test/inventory/issuance/rm/components/rekap.test.tsx`
- Create: `apps/web/src/test/inventory/issuance/rm/components/bulk-save-dialog.test.tsx`
- Create: `apps/web/src/test/inventory/issuance/rm/components/lock-dialog.test.tsx`

- [ ] **Step 1: Write failing component tests**

Test eligible selector usage; barcode/name/unit/channel/total/lock columns; up-to-two-decimal display; independent search state; list/rekap switch; `<Can>` gates; absent `channel_code` for period-wide lock; dialogs staying open on failure; 400 field mapping; destructive 409/500/network alerts; and stale alert reset on reopen.

- [ ] **Step 2: Run component tests red**

Run: `rtk vitest run src/test/inventory/issuance/rm/components` from `apps/web`.

Expected: FAIL because RM components do not exist.

- [ ] **Step 3: Implement focused page and table components**

Mirror established FG visual language without a generic conditional table. Format decimal strings/numbers with `Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 })`; never perform quantity mutation arithmetic with binary floating-point accumulation.

- [ ] **Step 4: Implement picker and dialogs**

RM picker queries RM master with `is_can_forecast=true`. Bulk save uses shared schema resolver. Lock form converts an empty selection to `channel_code: undefined`. Map field errors with `handleApiFormError`; show local destructive alerts for non-field failures while the hook remains the sole global error writer.

- [ ] **Step 5: Wire route loader**

Validate RM search with shared schema, guard with RM read, prefetch list/rekap and active channels, and render pending/error states inside `IssuanceShell`.

- [ ] **Step 6: Run tests green and commit**

Run Step 2, expect PASS, then:

```bash
rtk git add apps/web/src/features/inventory/issuance/rm apps/web/src/app/'(application)'/inventory/issuance/rm apps/web/src/test/inventory/issuance/rm
rtk git commit -m "feat(rm-issuance): add list and rekap UI"
```

---

### Task 13: Add RM Issuance Import UI and RM Master Eligibility Controls

**REQUIRED SKILL:** `frontend-query-hooks`, `frontend-ui-design`, `frontend-testing`, `rbac-permissions`, `test-driven-development`

**Files:**

- Create: `apps/web/src/features/inventory/issuance/rm/import/import.service.ts`
- Create: `apps/web/src/features/inventory/issuance/rm/import/import.queries.ts`
- Create: `apps/web/src/features/inventory/issuance/rm/import/use.import.ts`
- Create: `apps/web/src/features/inventory/issuance/rm/import/components/{index,upload-panel,preview-table,progress-panel}.tsx`
- Create: `apps/web/src/app/(application)/inventory/issuance/rm/import/index.tsx`
- Modify: `apps/web/src/features/inventory/rm/rm.service.ts`
- Modify: `apps/web/src/features/inventory/rm/use.rm.ts`
- Modify: `apps/web/src/features/inventory/rm/components/form/create.tsx`
- Modify: `apps/web/src/features/inventory/rm/components/form/edit.tsx`
- Modify: `apps/web/src/features/inventory/rm/components/index.tsx`
- Modify: `apps/web/src/features/inventory/rm/components/table/columns.tsx`
- Modify: `apps/web/src/features/inventory/rm/import/components/index.tsx`
- Create: `apps/web/src/test/inventory/issuance/rm/import/import.service.test.ts`
- Create: `apps/web/src/test/inventory/issuance/rm/import/use.import.test.tsx`
- Create: `apps/web/src/test/inventory/issuance/rm/import/components/index.test.tsx`
- Modify: `apps/web/src/test/inventory/rm/rm.service.test.ts`
- Modify: `apps/web/src/test/inventory/rm/use.rm.test.tsx`
- Modify: `apps/web/src/test/inventory/rm/import/import.service.test.ts`

- [ ] **Step 1: Write failing import and eligibility UI tests**

Assert RM issuance import URLs, active year/month/channel payload, 10 MB client rejection, drop blocking while pending, terminal-without-result recovery, success only with valid result, permission guard, and return path. Assert create default false, edit hydration, eligibility column/filter, selected-row bulk enable/disable, disable confirmation, and RM master import preview showing `CAN FORECAST`.

- [ ] **Step 2: Run tests red**

Run from `apps/web`:

```bash
rtk vitest run src/test/inventory/issuance/rm/import
rtk vitest run src/test/inventory/rm
```

Expected: FAIL on missing import UI and eligibility controls.

- [ ] **Step 3: Implement RM issuance import data flow**

Use base `/inventory/issuance/rm/import`, direct shared DTO imports, explicit mutation generics, separate query root, polling only for non-terminal states, and `done = state === "completed" && result != null`.

- [ ] **Step 4: Implement RM issuance import panels**

Use `BARCODE,QTY`, one selected period/channel, client size guard, disabled drop during preview, preview errors, progress, explicit recovery for completed-without-result, and shell navigation blocking while pending.

- [ ] **Step 5: Implement RM master eligibility controls**

Add a switch/checkbox to create/edit forms, an eligibility badge/filter column, and a selected-row action calling `PATCH /inventory/rm/forecast-eligibility`. Disable requires confirmation; enable may execute directly after selection. Invalidate `inventory.rm` and RM issuance selector queries on success.

- [ ] **Step 6: Update RM master import preview**

Display `CAN FORECAST`, prevent terminal spinner without result using the same valid-result condition, and keep existing CSV mode behavior.

- [ ] **Step 7: Run tests green and commit**

Run Step 2, expect PASS, then:

```bash
rtk git add apps/web/src/features/inventory apps/web/src/app/'(application)'/inventory/issuance/rm/import apps/web/src/test/inventory
rtk git commit -m "feat(rm-issuance): add import and eligibility UI"
```

---

### Task 14: Remove Old Paths, Regenerate Router, and Prove No Stale Consumers

**REQUIRED SKILL:** `frontend-dev-flow`, `backend-dev-flow`, `frontend-testing`, `backend-testing`, `test-driven-development`

**Files:**

- Delete: `packages/shared/src/inventory/fg/issuance/**`
- Delete: `apps/api/src/modules/application/inventory/fg/issuance/**`
- Delete: `apps/web/src/features/inventory/fg/issuance/**`
- Delete: `apps/web/src/app/(application)/inventory/fg/issuance/**`
- Regenerate: `apps/web/src/routeTree.gen.ts`
- Update: any remaining tests, fixtures, docs-as-code imports, or route links found by exact search

- [ ] **Step 1: Add/retain explicit old-route regression assertions**

Backend integration asserts old API paths return 404. Frontend route tests assert old route IDs are absent and all new route IDs are present after generation.

- [ ] **Step 2: Search all stale consumers before deletion**

Search exact strings:

```text
@erp/shared/inventory/fg/issuance
modules/application/inventory/fg/issuance
features/inventory/fg/issuance
/inventory/fg/issuance
fgIssuanceChManage
fGIssuanceChannel
fg_issuance_channels
```

Only migration SQL/spec historical statements may retain old SQL/path names. Runtime code and tests must use neutral names.

- [ ] **Step 3: Delete old trees and regenerate routes**

Delete only after all imports have moved. Run `rtk test bun run build` from `apps/web` so the TanStack plugin regenerates `routeTree.gen.ts`; do not edit it manually.

- [ ] **Step 4: Run stale search again and focused cutover tests**

Expected: zero stale runtime consumers; old API route tests PASS with 404; new route tests PASS; build exits 0.

- [ ] **Step 5: Commit**

```bash
rtk git add packages/shared apps/api apps/web
rtk git commit -m "refactor(issuance): remove legacy FG paths"
```

---

### Task 15: Full Verification and Independent Review

**REQUIRED SKILL:** `verification-before-completion`, `backend-code-review`, `frontend-code-review`, `backend-security-review`, `requesting-code-review`, `finishing-a-development-branch`

**Files:**

- Verify/fix only: all files changed by this plan

- [ ] **Step 1: Run convention and architecture gates**

Run from repository root:

```bash
rtk test bunx turbo run gate
```

Expected: all package checks, architecture tests, and typechecks PASS.

- [ ] **Step 2: Run the complete API suite**

Run: `rtk test bun test` from `apps/api`.

Expected: complete API suite PASS with zero failures. This is mandatory because the turbo gate does not run the complete API suite.

- [ ] **Step 3: Run complete frontend checks**

Run from `apps/web`:

```bash
rtk test bun run check
rtk test bun run test
rtk test bun run build
```

Expected: check, full test suite, and production build all exit 0.

- [ ] **Step 4: Perform independent reviews**

Review backend for business correctness, SQL safety, transactions, authorization, imports, Decimal conversion, lifecycle cascade, and stock isolation. Review frontend for route guards, query ownership, error ownership, accessibility, responsive behavior, generated routes, and schema mirrors. Add a failing regression test before fixing each finding.

- [ ] **Step 5: Re-run every command affected by review fixes**

Do not claim completion from earlier output. Run the full commands from Steps 1-3 after the final fix.

- [ ] **Step 6: Commit review fixes if present**

```bash
rtk git add packages/shared apps/api apps/web
rtk git commit -m "fix(issuance): address final review findings"
```

- [ ] **Step 7: Inspect branch before handoff**

Run:

```bash
rtk git status
rtk git diff main...HEAD
rtk git log --oneline --decorate -20
```

Expected: only `.kilo/` may remain untracked; no implementation changes remain unstaged. Then use `finishing-a-development-branch` to prepare the PR target selected by the user.
