# Shared-Types SOP (SP1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `@erp/shared` the single source of truth for the BE↔FE contract (zod schemas + enums + HTTP envelope); migrate all 28 BE-backed module schemas into it and have the backend consume them via re-export.

**Architecture:** Contract schemas live in `packages/shared/src/<be-module-path>/<feature>.schema.ts` (mirroring the BE module tree). Each BE `apps/api/src/modules/.../<feature>.schema.ts` becomes `export * from "@erp/shared/<path>/<feature>.schema"` (+ any BE-internal schemas). Enums move to `@erp/shared/enums.ts` as canonical `const [...] as const` arrays value-matched to Prisma; the 6 BE schemas that use Prisma enums are rewritten to use the shared enums so `@erp/shared` stays zod-only. The frontend is **not touched** in SP1 (its repoint happens in SP4 alongside the FE reorg).

**Tech Stack:** Bun, Turborepo, TypeScript 6, zod 4.4.3, Hono 4 (validate), Prisma 7 (enum source of truth). Consumed as source `.ts` (no build).

## Global Constraints

- `@erp/shared` is **zod-only**: no `@prisma/client`, no Hono, no framework imports. Enforced.
- Enum source of truth = **Prisma** (`apps/api/prisma/schema.prisma`); shared enums are `const [...] as const` value-matched to it.
- Response dates use **`z.date()`** (works both sides). Request/Query/Param use `z.input<>`; Response uses `z.infer<>`.
- **Base schema only** — no `RequestCreate*`/`RequestUpdate*` variants; consumers apply `.partial()`/`.pick()`/`.omit()`.
- R005 pairing preserved (every `XSchema` has `XDTO`); the BE re-export surfaces both. `check:conventions` + `check:arch` stay **unchanged and green**.
- **Do NOT touch `apps/web`** in SP1 (FE mirror stays until SP4).
- Migration limited to the **28 BE-backed module schema files** (list in File Structure). Premature FE-only modules are out of scope.
- Wildcard export `"./*": "./src/*.ts"` — verified on the pilot before mass migration.
- Explicit git staging only (concurrent external tooling active); never `git add -A`. Commit trailer: `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`.

---

## File Structure

**Created in `packages/shared/src/`:**

- `enums.ts` — all canonical enums + `z.enum` wrappers.
- `http.ts` — `ApiSuccessResponse<T>`, `Errors` envelope.
- One `<be-path>/<feature>.schema.ts` per BE module (28 files), e.g. `master/unit/unit.schema.ts`.

**Modified:**

- `packages/shared/package.json` — add `"./*"` export.
- `packages/shared/src/index.ts` — re-export `./enums`, `./http`.
- 28 × `apps/api/src/modules/application/**/<feature>.schema.ts` — become re-exports (+ retain BE-internal schemas).

**The 28 BE schema files** (source → shared target = same relative path minus `application/`):

```
activity-log/activity-log            inventory/fg/fg                 inventory/fg/import/import
inventory/fg/sheet/sheet             inventory/rm/rm                 inventory/rm/import/import
inventory/rm/sheet/sheet             master/exchange-rate/exchange-rate   master/fg-category/fg-category
master/rm-category/rm-category       master/size/size                master/unit/unit
master/user/user                     me/address/address              me/me
outlet/outlet                        rbac/division/division          rbac/permission/permission
rbac/position/position               suppliers/supplier              suppliers/fragrance/fragrance
suppliers/fragrance/import/import    suppliers/fragrance/sheet/sheet suppliers/import/import
suppliers/sheet/sheet                user/user                       warehouse/warehouse
auth/auth
```

(Note: `auth/auth.schema.ts` lives at `apps/api/src/modules/auth/…`, not under `application/`; its shared path is `auth/auth.schema.ts`.)

**Prisma-enum-coupled BE schemas (6)** — detect with `grep -l 'from "@prisma/client"'`; rewrite `z.enum(PrismaEnum)` → `z.enum(SHARED_ENUM)`: enums seen are `SupplierSource`, `SupplierCurrency`, `WarehouseType`, `OutletType`, `FGStatus`, `GENDER`.

---

## Migration Recipe (apply per module in Tasks 3+)

For a BE schema at `apps/api/src/modules/<be-path>/<feature>.schema.ts` with shared path `<shared-path>` (= `<be-path>` minus `application/`):

1. **Read** the current BE schema file.
2. **Create** `packages/shared/src/<shared-path>/<feature>.schema.ts` with the BE schema's content, transformed:
   - Remove any `import { X } from "@prisma/client";`. For each `z.enum(PrismaEnum)`, import the matching array from `@erp/shared/enums` and use `z.enum(SHARED_ENUM)` (e.g. `z.enum(SupplierSource)` where `SupplierSource` is now the shared const array — same identifier, different import).
   - Ensure response date fields use `z.date()` (already the BE norm).
   - Keep the 4-pair export contract + DTOs exactly (`Request/Query/Param` → `z.input`, `Response` → `z.infer`).
   - Any **BE-internal** schema (not part of the request/response/query/param contract, e.g. service-only helpers, sort-key consts used only in BE) → do NOT move; leave it in the BE file (step 3).
3. **Replace** the BE file body with `export * from "@erp/shared/<shared-path>/<feature>.schema";` followed by any BE-internal schemas retained from step 2.
4. **Verify**: `cd apps/api && bun run typecheck` (0 errors) and `cd packages/shared && bun run typecheck` (0). Run the module's existing BE tests if present: `apps/api/src/test/**/<feature>*`.
5. **Commit** (explicit paths): the new shared file + the modified BE file.

**Worked example = Task 2 (master/unit).** Every later task applies this recipe to its files.

---

### Task 1: Scaffold `@erp/shared` (enums, http, exports)

**Files:**

- Create: `packages/shared/src/enums.ts`, `packages/shared/src/http.ts`
- Modify: `packages/shared/src/index.ts`, `packages/shared/package.json`

**Interfaces:**

- Produces: `@erp/shared/enums` (const arrays `STATUS, FG_STATUS, ROLE, GENDER, ISSUANCE_TYPE, SupplierSource, SupplierCurrency, TRANSFER_STATUS, TRANSFER_LOCATION_TYPE, MOVEMENT_TYPE, MOVEMENT_ENTITY_TYPE, MOVEMENT_LOCATION_TYPE, MOVEMENT_REF_TYPE, WAREHOUSE_TYPE, OUTLET_TYPE` + `z.enum` wrappers); `@erp/shared/http` (`ApiSuccessResponse<T>`, `Errors`). Both reachable via `@erp/shared` and `@erp/shared/enums` / `@erp/shared/http`.

- [ ] **Step 1: Write `packages/shared/src/enums.ts`**

```ts
import { z } from "zod";

// Canonical enums — value-matched to apps/api/prisma/schema.prisma. Source of
// truth is Prisma; keep these arrays in sync (SP3 adds a parity check).
export const STATUS = [
  "PENDING",
  "ACTIVE",
  "FAVOURITE",
  "BLOCK",
  "DELETE",
] as const;
export const FG_STATUS = ["PENDING", "ACTIVE", "FAVOURITE"] as const;
export const ROLE = ["STAFF", "SUPER_ADMIN", "OWNER", "DEVELOPER"] as const;
export const GENDER = ["WOMEN", "MEN", "UNISEX"] as const;
export const ISSUANCE_TYPE = [
  "OFFLINE",
  "ONLINE",
  "SPIN_WHEEL",
  "GARANSI_OUT",
  "B2B",
  "LAIN_LAIN",
  "BAGI_VIAL",
] as const;
export const SupplierSource = ["LOCAL", "IMPORT"] as const;
export const SupplierCurrency = ["IDR", "USD", "CNY", "EUR"] as const;
export const TRANSFER_STATUS = [
  "PENDING",
  "APPROVED",
  "SHIPMENT",
  "RECEIVED",
  "FULFILLMENT",
  "COMPLETED",
  "PARTIAL",
  "MISSING",
  "REJECTED",
  "CANCELLED",
] as const;
export const TRANSFER_LOCATION_TYPE = ["WAREHOUSE", "OUTLET"] as const;
export const MOVEMENT_TYPE = [
  "IN",
  "OUT",
  "TRANSFER_IN",
  "TRANSFER_OUT",
  "ADJUSTMENT",
  "OPNAME",
  "INITIAL",
  "POS_SALE",
] as const;
export const MOVEMENT_ENTITY_TYPE = ["PRODUCT", "RAW_MATERIAL"] as const;
export const MOVEMENT_LOCATION_TYPE = ["WAREHOUSE", "OUTLET"] as const;
export const MOVEMENT_REF_TYPE = [
  "PURCHASE_ORDER",
  "STOCK_TRANSFER",
  "STOCK_ADJUSTMENT",
  "ISSUANCE_TRANSACTION",
  "MANUAL",
] as const;
export const WAREHOUSE_TYPE = ["FINISH_GOODS", "RAW_MATERIAL"] as const;
export const OUTLET_TYPE = ["RETAIL", "ONLINE", "POPUP"] as const;

// z.enum wrappers + DTOs
export const StatusEnumSchema = z.enum(STATUS);
export const FGStatusEnumSchema = z.enum(FG_STATUS);
export const RoleEnumSchema = z.enum(ROLE);
export const GenderEnumSchema = z.enum(GENDER);
export const IssuanceTypeEnumSchema = z.enum(ISSUANCE_TYPE);
export const SupplierSourceEnumSchema = z.enum(SupplierSource);
export const SupplierCurrencyEnumSchema = z.enum(SupplierCurrency);
export const TransferStatusEnumSchema = z.enum(TRANSFER_STATUS);
export const TransferLocationTypeEnumSchema = z.enum(TRANSFER_LOCATION_TYPE);
export const MovementTypeEnumSchema = z.enum(MOVEMENT_TYPE);
export const MovementEntityTypeEnumSchema = z.enum(MOVEMENT_ENTITY_TYPE);
export const MovementLocationTypeEnumSchema = z.enum(MOVEMENT_LOCATION_TYPE);
export const MovementRefTypeEnumSchema = z.enum(MOVEMENT_REF_TYPE);
export const WarehouseTypeEnumSchema = z.enum(WAREHOUSE_TYPE);
export const OutletTypeEnumSchema = z.enum(OUTLET_TYPE);

export type StatusEnumDTO = z.infer<typeof StatusEnumSchema>;
export type FGStatusEnumDTO = z.infer<typeof FGStatusEnumSchema>;
export type RoleEnumDTO = z.infer<typeof RoleEnumSchema>;
export type GenderEnumDTO = z.infer<typeof GenderEnumSchema>;
export type SupplierSourceDTO = z.infer<typeof SupplierSourceEnumSchema>;
export type SupplierCurrencyDTO = z.infer<typeof SupplierCurrencyEnumSchema>;
export type WarehouseTypeDTO = z.infer<typeof WarehouseTypeEnumSchema>;
export type OutletTypeDTO = z.infer<typeof OutletTypeEnumSchema>;
```

- [ ] **Step 2: Verify enum values match Prisma**

Run: `grep -A8 -E "^enum (STATUS|SupplierCurrency|WarehouseType|OutletType|FGStatus|GENDER|SupplierSource)" apps/api/prisma/schema.prisma`
Expected: each Prisma enum's members equal the arrays above (STATUS, SupplierCurrency IDR/USD/CNY/EUR, WarehouseType FINISH_GOODS/RAW_MATERIAL, OutletType RETAIL/ONLINE/POPUP, FGStatus PENDING/ACTIVE/FAVOURITE, GENDER WOMEN/MEN/UNISEX, SupplierSource LOCAL/IMPORT). Fix any array that differs to match Prisma.

- [ ] **Step 3: Write `packages/shared/src/http.ts`**

```ts
export interface ApiSuccessResponse<T = unknown> {
  status: true;
  data: T;
}

export interface Errors {
  path: string | undefined;
  message: string;
}
```

- [ ] **Step 4: Update `packages/shared/src/index.ts`** — append re-exports (keep existing `idParamSchema`/`paginationQuerySchema`):

```ts
export * from "./enums";
export * from "./http";
```

- [ ] **Step 5: Add the wildcard export to `packages/shared/package.json`**

Change `"exports": { ".": "./src/index.ts" }` to:

```json
"exports": {
  ".": "./src/index.ts",
  "./*": "./src/*.ts"
}
```

- [ ] **Step 6: Verify**

Run: `bun install && cd packages/shared && bun run typecheck && bun test`
Expected: typecheck 0 errors; existing 3 tests pass.

- [ ] **Step 7: Commit**

```bash
git add packages/shared/src/enums.ts packages/shared/src/http.ts packages/shared/src/index.ts packages/shared/package.json bun.lock
git commit -m "feat(shared): add canonical enums + http envelope + wildcard export

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 2: Pilot — migrate `master/unit` (worked example of the recipe)

**Files:**

- Create: `packages/shared/src/master/unit/unit.schema.ts`
- Modify: `apps/api/src/modules/application/master/unit/unit.schema.ts`

**Interfaces:**

- Consumes: nothing from Task 1 (unit has no enums).
- Produces: `@erp/shared/master/unit/unit.schema` exporting `QueryUnitSchema/DTO`, `ResponseUnitSchema/DTO`. Proves the `"./*"` wildcard resolves from BE (nodenext).

- [ ] **Step 1: Create `packages/shared/src/master/unit/unit.schema.ts`** (moved verbatim from BE — no enums, no Prisma):

```ts
import { z } from "zod";

export const QueryUnitSchema = z.object({
  search: z.string().trim().optional(),
  page: z.number().int().min(1).default(1).optional(),
  take: z.number().int().min(1).max(100).default(20).optional(),
});
export type QueryUnitDTO = z.input<typeof QueryUnitSchema>;

export const ResponseUnitSchema = z.object({
  slug: z.string(),
  name: z.string(),
});
export type ResponseUnitDTO = z.infer<typeof ResponseUnitSchema>;
```

- [ ] **Step 2: Replace `apps/api/src/modules/application/master/unit/unit.schema.ts`** with the re-export:

```ts
export * from "@erp/shared/master/unit/unit.schema";
```

- [ ] **Step 3: Verify the wildcard export resolves from BE (load-bearing)**

Run: `bun install && cd apps/api && bun run typecheck`
Expected: 0 errors. If it fails with "Cannot find module '@erp/shared/master/unit/unit.schema'", the `"./*"` export is wrong — fix Task 1 Step 5 before proceeding. This gate protects all later tasks.

- [ ] **Step 4: Verify shared + consumers still typecheck**

Run: `bunx turbo run typecheck`
Expected: 4/4 pass (shared, api, web — web still uses its own mirror, unaffected).

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/master/unit/unit.schema.ts apps/api/src/modules/application/master/unit/unit.schema.ts
git commit -m "refactor(shared): migrate master/unit schema to @erp/shared (pilot)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Tasks 3–11: Migrate remaining modules by domain (apply the Recipe)

Each task migrates the listed BE schema files using the **Migration Recipe** above: create the shared file (transforming Prisma enums → shared enums where flagged), switch the BE file to `export *` (+ retain BE-internal schemas), then `cd apps/api && bun run typecheck` (0) + `bunx turbo run typecheck` (4/4) + run any existing tests for the module, then commit the shared + BE files with a `refactor(shared): migrate <domain> schemas to @erp/shared` message + trailer.

- [ ] **Task 3 — rbac + me + activity-log + auth** (no Prisma enums expected; confirm with `grep -l '@prisma/client'`):
      `rbac/division/division`, `rbac/permission/permission`, `rbac/position/position`, `me/me`, `me/address/address`, `activity-log/activity-log`, `auth/auth`.
- [ ] **Task 4 — master (simple)**: `master/size/size`, `master/exchange-rate/exchange-rate`, `master/rm-category/rm-category`, `master/fg-category/fg-category`. (`fg-category` may use `FGStatus` — if it imports `@prisma/client`, apply the enum rewrite.)
- [ ] **Task 5 — master/user + user**: `master/user/user`, `user/user`. (May use `GENDER`/`ROLE`/`STATUS` — apply enum rewrite if `@prisma/client` imported.)
- [ ] **Task 6 — suppliers (core)**: `suppliers/supplier`. **Prisma-coupled:** rewrite `z.enum(SupplierSource)` + `z.enum(SupplierCurrency)` to import those arrays from `@erp/shared/enums`. Keep BE-internal `SUPPLIER_SORT_KEYS` in the BE file (it is a BE query-sort helper, not part of the shared contract — verify by checking whether the FE needs it; if the FE `QuerySupplierSchema` references it, move it to shared instead).
- [ ] **Task 7 — suppliers (sub)**: `suppliers/fragrance/fragrance`, `suppliers/fragrance/import/import`, `suppliers/fragrance/sheet/sheet`, `suppliers/import/import`, `suppliers/sheet/sheet`.
- [ ] **Task 8 — inventory/fg**: `inventory/fg/fg`, `inventory/fg/import/import`, `inventory/fg/sheet/sheet`. (`fg` may use `FGStatus` — apply enum rewrite if `@prisma/client` imported.)
- [ ] **Task 9 — inventory/rm**: `inventory/rm/rm`, `inventory/rm/import/import`, `inventory/rm/sheet/sheet`.
- [ ] **Task 10 — outlet + warehouse (Prisma-coupled)**: `outlet/outlet` (rewrite `z.enum(OutletType)` → shared `OUTLET_TYPE`/`OutletTypeEnumSchema`), `warehouse/warehouse` (rewrite `z.enum(WarehouseType)` → shared `WAREHOUSE_TYPE`).
- [ ] **Task 11 — sweep**: any BE `*.schema.ts` not yet migrated. Run `for f in $(find apps/api/src/modules -name "*.schema.ts"); do grep -q "@erp/shared" "$f" || echo "NOT MIGRATED: $f"; done` — migrate each remaining file via the recipe. Expected after: only files with BE-internal-only schemas (no contract) may legitimately remain; list them in the commit message.

For each of Tasks 3–11, at completion:
Run: `cd apps/api && bun run typecheck` → 0 errors; `bunx turbo run typecheck` → 4/4.
Commit (explicit paths for that task's shared + BE files) with the trailer.

---

### Task 12: Full verification

**Files:** none (verification only)

- [ ] **Step 1: Every BE contract schema now re-exports from shared**

Run: `for f in $(find apps/api/src/modules -name "*.schema.ts"); do grep -q "@erp/shared" "$f" || echo "MISSING RE-EXPORT: $f"; done`
Expected: empty, OR only files that contain exclusively BE-internal schemas (documented in Task 11).

- [ ] **Step 2: No Prisma leak into shared**

Run: `grep -rn "@prisma/client\|hono" packages/shared/src || echo "CLEAN (zod-only)"`
Expected: `CLEAN (zod-only)`.

- [ ] **Step 3: Backend SOP gate unchanged + green**

Run: `bunx turbo run check`
Expected: 4/4 — `apps/api` `check:conventions` (incl. R005) + `check:arch` pass; web/shared tsc pass.

- [ ] **Step 4: Type graph green**

Run: `bunx turbo run typecheck`
Expected: 4/4.

- [ ] **Step 5: Backend tests green (needs test DB — same as CI)**

Run: `cd apps/api && bun run check:arch` (arch subset, no DB) — expected pass. Full `bun test` requires the Postgres/Redis test DB (`bun run test:setup` first); run it if the DB is available, otherwise note it as deferred to CI.

- [ ] **Step 6: Confirm FE untouched**

Run: `git diff --name-only main -- apps/web | grep -v "^$" || echo "apps/web UNCHANGED"`
Expected: `apps/web UNCHANGED` (FE repoint is SP4).

- [ ] **Step 7: Commit any fixups**

```bash
git add packages/shared apps/api
git commit -m "chore(shared-types): finalize SP1 migration verification

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>" || echo "nothing to commit"
```

---

## Self-Review Notes

- **Spec coverage:** §4.1 layout → Task 1 + per-module files. §4.2 exports → Task 1 Step 5, verified Task 2 Step 3. §4.3 BE re-export → Recipe step 3, all module tasks. §5 rules → Recipe (wire-shape `z.date`, base-only, enums from shared, zod-only) + Task 12 Step 2. §6 scope (BE-backed only, FE untouched) → Global Constraints + Task 12 Step 6. §7 gate → Task 12. §10 SOP (R005 preserved, no arch/conventions change) → Global Constraints + Task 12 Step 3.
- **Enum decoupling:** the 6 Prisma-coupled schemas are flagged in File Structure + Tasks 6/10 (and detected generically in Tasks 4/5/8 via `grep -l '@prisma/client'`).
- **No FE changes** — enforced by Global Constraints + Task 12 Step 6.
- **Type consistency:** shared enum identifiers (`SupplierSource`, `SupplierCurrency`, `OUTLET_TYPE`, `WAREHOUSE_TYPE`, `FG_STATUS`, `GENDER`) match the names used in the enum-rewrite steps; DTO helpers (`z.input` Request/Query/Param, `z.infer` Response) consistent across Recipe and pilot.
- **Bulk-migration structure:** the Recipe is stated once and applied per module (explicit procedure, not "similar to Task N"); the pilot (Task 2) is the fully-coded worked example.
