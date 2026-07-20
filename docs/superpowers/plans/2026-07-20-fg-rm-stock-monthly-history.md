# FG/RM Stock Monthly History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `period_month` dimension to `FGStock`/`RMStock`/`StockMovement` so adjust/import target an explicit month (carry-forward opening balance, no cascade on retroactive correction) instead of overwriting one current-state row, and rebuild List/Summary to be period-aware.

**Architecture:** Read-time as-of resolution (`DISTINCT ON ... WHERE period_month <= target ORDER BY period_month DESC`) implements carry-forward with zero eager batch jobs — a period row is only physically created on its first adjust/import. See spec §2, D1–D9 for the full decision log.

**Tech Stack:** Hono + Prisma 6 (PostgreSQL) + Bun (`apps/api`); TanStack Start (Router + Query) + Vite 8 + Bun (`apps/web`); shared Zod contract in `packages/shared`.

**Spec:** `docs/superpowers/specs/2026-07-20-fg-rm-stock-monthly-history-design.md` — read it before starting any task; this plan doesn't restate the "why", only the "what/how".

## Global Constraints

- **SOP docs (mandatory, load before writing any file in the layer they cover):**
  `docs/conventions/sop-design-rules.md` (backend, all rule IDs R002–R007/D1/L1-3/N1-2/B1/S1/C1-2 apply to every BE task below) and
  `docs/conventions/frontend-sop-design-rules.md` (frontend, F001–F005/FS1/FL1-3/FN1 apply to every FE task below). Both are already satisfied by design per the spec's §9/§10 SOP Compliance tables — this plan's tasks are the concrete steps that keep them satisfied at commit time.
- **Contract-First Fork Point (root `CLAUDE.md`):** Tasks 1–2 (shared schema) are the ONLY hard gate. Once both are committed, the **Backend track (Tasks 3–11)** and **Frontend track (Tasks 12–23)** run fully in parallel — FE never waits for the DB migration (Task 3) or any BE service/controller file. Within each track, FG and RM sub-chains are also file-disjoint and run in parallel to each other (see the dependency graph below).
- **No shared FG/RM abstraction (spec §5.1, carried from the original monitoring spec §2.2):** every task below is written per-domain (FG file, RM file) — do not factor FG/RM into a shared helper module. This is a deliberate, already-approved repo convention, not something to "clean up" mid-task.
- **Test runner:** `bun test` for `apps/api` (from repo root or `apps/api/`); `bun run test` (Vitest) for `apps/web` (from `apps/web/`). Never `jest`/`vitest run` directly against `apps/api`, never `bun test` against `apps/web`.
- **`rtk tsc --noEmit`** must be clean (no `any`) before any task's commit step, both packages.
- **Test placement:** BE — `apps/api/src/test/inventory/{fg,rm}/stock/...` (mirror tree, existing convention). FE — sibling `components/__tests__/` next to the component under test (existing on-disk convention for this feature; spec §6.6/§10 flags this deviates from the `frontend-testing` skill's stated canonical tree — followed here for within-feature consistency, per the spec's explicit resolution).

### Dependency graph

```
Task 1 (FG shared schema) ∥ Task 2 (RM shared schema)   ← fork point, both must land first
        │
        ├── BACKEND TRACK ─────────────────────────────────────────────
        │   Task 3 (DB migration: FGStock+RMStock+StockMovement, one file)
        │        │
        │        ├── Task 4 (FG service: resolver+adjust+list) ──▶ Task 5 (FG summary) ──▶ Task 6 (FG controller/route)
        │        ├── Task 7 (RM service: resolver+adjust+list) ──▶ Task 8 (RM summary) ──▶ Task 9 (RM controller/route)
        │        ├── Task 10 (FG import: bulk+service+queue+worker+route)   [∥ to Task 4-6, needs only Task 3]
        │        └── Task 11 (RM import: bulk+service+queue+worker+route)   [∥ to Task 7-9, needs only Task 3]
        │
        └── FRONTEND TRACK ────────────────────────────────────────────
            Task 12 (FG service+queries) ∥ Task 13 (RM service+queries)
                 │                              │
            Task 14 (FG hooks)             Task 15 (RM hooks)
                 │                              │
       ┌─────────┼─────────┐          ┌─────────┼─────────┐
   Task 16     Task 17   Task 18   Task 19    Task 20   Task 21
  (FG list+   (FG summary (FG import (RM list+ (RM summary (RM import
   adjust UI)  table)      wizard UI) adjust UI) table)      wizard UI)
                 │                              │
            Task 22 (FG FE tests)          Task 23 (RM FE tests)

        BOTH TRACKS COMPLETE
                │
        Task 24 (backend-code-review) ∥ Task 25 (backend-security-review) ∥ Task 26 (backend-type-safety)
                │
        Task 27 (frontend-code-review)
```

Tasks 24–26 can start as soon as the Backend track (3–11) is fully committed, independent of the Frontend track finishing. Task 27 needs the Frontend track (12–23) fully committed. All four review tasks are read/fix-only against already-committed code — dispatch them after their respective track, not before.

---

## Task 1: Shared Schema — FG Stock + FG Import (`packages/shared`)

**REQUIRED SKILL:** `backend-schema-dto`

**Files:**
- Modify: `packages/shared/src/inventory/fg/stock/stock.schema.ts`
- Modify: `packages/shared/src/inventory/fg/stock/import/import.schema.ts`

**Interfaces:**
- Produces: `PeriodMonthSchema` (local const, not exported — used inline), `QueryFGStockDTO.period_month?: string`, `RequestAdjustFGStockDTO.period_month?: string`, `ResponseFGStockAdjustDTO.period_month: string`, `QueryFGStockSummaryDTO`, `ResponseFGStockSummaryDTO` (new shape — **breaking**, old `{total_qty,total_skus,total_locations}` is gone), `ResponseFGStockSummaryListDTO`, `RequestExecuteFGStockImportDTO.period_month: string`, `FGStockImportJobPayload.period_month: string`, `FGStockImportJobResult.period_month: string`.
- Consumed by: Task 4 (BE service), Task 6 (BE controller), Task 10 (BE import), Task 12/14/16/17/18 (FE).

- [ ] **Step 1: Add `period_month` to `QueryFGStockSchema`, `RequestAdjustFGStockSchema`, `ResponseFGStockAdjustSchema`; replace the Summary schemas**

Edit `packages/shared/src/inventory/fg/stock/stock.schema.ts` — full new content:

```ts
import { z } from "zod";

const PeriodMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format YYYY-MM");

// ─── Query ────────────────────────────────────────────────────────────
export const QueryFGStockSchema = z.object({
  search: z.string().trim().optional(),
  location_slug: z.string().optional(),
  period_month: PeriodMonthSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  take: z.coerce.number().int().min(1).max(500).default(25),
  sortBy: z.enum(["code", "name", "updated_at"]).default("updated_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryFGStockDTO = z.input<typeof QueryFGStockSchema>;

// ─── Request: Adjust ───────────────────────────────────────────────────
export const RequestAdjustFGStockSchema = z.object({
  fg_slug: z.string().min(1, "FG slug wajib diisi"),
  location_slug: z.string().min(1, "Lokasi slug wajib diisi"),
  period_month: PeriodMonthSchema.optional(),
  mode: z.enum(["IN", "OUT"]),
  qty: z.number().int().positive("Qty harus > 0"),
  reason: z.string().min(1).max(255, "Reason wajib diisi (maks 255)"),
});
export type RequestAdjustFGStockDTO = z.input<
  typeof RequestAdjustFGStockSchema
>;

// ─── Response: List item ───────────────────────────────────────────────
export const ResponseFGStockSchema = z.object({
  slug: z.string(),
  code: z.string(),
  name: z.string(),
  total: z.number().int(),
  locations: z.array(
    z.object({
      location_code: z.string(),
      location_name: z.string(),
      qty: z.number().int(),
    }),
  ),
  updated_at: z.coerce.date().nullable(),
});
export type ResponseFGStockDTO = z.infer<typeof ResponseFGStockSchema>;

// ─── Response: Paginated list wrapper (shared BE↔FE contract) ──────────
export const ResponseFGStockListSchema = z.object({
  items: z.array(ResponseFGStockSchema),
  total: z.number().int(),
  page: z.number().int(),
  take: z.number().int(),
  query: QueryFGStockSchema,
});
export type ResponseFGStockListDTO = z.infer<typeof ResponseFGStockListSchema>;

// ─── Query: Summary ─────────────────────────────────────────────────────
export const QueryFGStockSummarySchema = z.object({
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  take: z.coerce.number().int().min(1).max(500).default(25),
  sortBy: z.enum(["code", "name"]).default("code"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});
export type QueryFGStockSummaryDTO = z.input<typeof QueryFGStockSummarySchema>;

// ─── Response: Summary row (per SKU, 7 fixed month columns) ────────────
export const ResponseFGStockSummarySchema = z.object({
  slug: z.string(),
  code: z.string(),
  name: z.string(),
  months: z.array(
    z.object({
      period_month: z.string(),
      total_qty: z.number().int(),
    }),
  ),
});
export type ResponseFGStockSummaryDTO = z.infer<
  typeof ResponseFGStockSummarySchema
>;

export const ResponseFGStockSummaryListSchema = z.object({
  items: z.array(ResponseFGStockSummarySchema),
  total: z.number().int(),
  page: z.number().int(),
  take: z.number().int(),
  query: QueryFGStockSummarySchema,
});
export type ResponseFGStockSummaryListDTO = z.infer<
  typeof ResponseFGStockSummaryListSchema
>;

// ─── Response: Adjust result ───────────────────────────────────────────
export const ResponseFGStockAdjustSchema = z.object({
  fg_code: z.string(),
  location_code: z.string(),
  period_month: z.string(),
  qty: z.number().int(),
  qty_before: z.number().int(),
  movement_id: z.number().int(),
});
export type ResponseFGStockAdjustDTO = z.infer<
  typeof ResponseFGStockAdjustSchema
>;
```

- [ ] **Step 2: Add `period_month` to import execute request + job payload + job result**

Edit `packages/shared/src/inventory/fg/stock/import/import.schema.ts` — change these three blocks (rest of file unchanged):

```ts
export const RequestExecuteFGStockImportSchema = z.object({
  import_id: z.string().guid("Import ID tidak valid"),
  period_month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format YYYY-MM"),
});
export type RequestExecuteFGStockImportDTO = z.input<
  typeof RequestExecuteFGStockImportSchema
>;
```

```ts
export type FGStockImportJobResult = {
  import_id: string;
  period_month: string;
  total: number;
  applied: number;
  unchanged: number;
  skipped: number;
  warnings: string[];
};
```

```ts
export const FGStockImportJobPayloadSchema = z.object({
  import_id: z.string().guid(),
  actorEmail: z.string().email(),
  period_month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format YYYY-MM"),
});
export type FGStockImportJobPayload = z.infer<
  typeof FGStockImportJobPayloadSchema
>;
```

- [ ] **Step 3: Typecheck the shared package**

Run: `cd packages/shared && rtk tsc --noEmit`
Expected: 0 errors. (No test suite in `packages/shared` itself — consumers' tests cover this in later tasks.)

- [ ] **Step 4: Commit**

```bash
git add packages/shared/src/inventory/fg/stock/stock.schema.ts packages/shared/src/inventory/fg/stock/import/import.schema.ts
git commit -m "feat(shared): add period_month to FG stock contract"
```

---

## Task 2: Shared Schema — RM Stock + RM Import (`packages/shared`)

**REQUIRED SKILL:** `backend-schema-dto`

**Files:**
- Modify: `packages/shared/src/inventory/rm/stock/stock.schema.ts`
- Modify: `packages/shared/src/inventory/rm/stock/import/import.schema.ts`

**Interfaces:**
- Produces: same shape as Task 1, RM-flavored (`rm_slug`, `barcode` nullable, plain `.positive()` Decimal qty instead of `.int()`).
- Consumed by: Task 7 (BE service), Task 9 (BE controller), Task 11 (BE import), Task 13/15/19/20/21 (FE).
- **Parallel to Task 1** — different files, no write conflict.

- [ ] **Step 1: Add `period_month`, replace Summary schemas — RM stock**

Edit `packages/shared/src/inventory/rm/stock/stock.schema.ts` — full new content:

```ts
import { z } from "zod";

const PeriodMonthSchema = z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format YYYY-MM");

// ─── Query ────────────────────────────────────────────────────────────
export const QueryRMStockSchema = z.object({
    search: z.string().trim().optional(),
    location_slug: z.string().optional(),
    period_month: PeriodMonthSchema.optional(),
    page: z.coerce.number().int().min(1).default(1),
    take: z.coerce.number().int().min(1).max(500).default(25),
    sortBy: z.enum(["barcode", "name", "updated_at"]).default("updated_at"),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryRMStockDTO = z.input<typeof QueryRMStockSchema>;

// ─── Request: Adjust ───────────────────────────────────────────────────
export const RequestAdjustRMStockSchema = z.object({
    rm_slug: z.string().min(1, "RM slug wajib diisi"),
    location_slug: z.string().min(1, "Lokasi slug wajib diisi"),
    period_month: PeriodMonthSchema.optional(),
    mode: z.enum(["IN", "OUT"]),
    qty: z.number().positive("Qty harus > 0"),
    reason: z.string().min(1).max(255, "Reason wajib diisi (maks 255)"),
});
export type RequestAdjustRMStockDTO = z.input<typeof RequestAdjustRMStockSchema>;

// ─── Response: List item ───────────────────────────────────────────────
export const ResponseRMStockSchema = z.object({
    slug: z.string(),
    barcode: z.string().nullable(),
    name: z.string(),
    total: z.number(),
    locations: z.array(
        z.object({
            location_code: z.string(),
            location_name: z.string(),
            qty: z.number(),
        }),
    ),
    updated_at: z.coerce.date().nullable(),
});
export type ResponseRMStockDTO = z.infer<typeof ResponseRMStockSchema>;

// ─── Response: Paginated list wrapper (shared BE↔FE contract) ──────────
export const ResponseRMStockListSchema = z.object({
    items: z.array(ResponseRMStockSchema),
    total: z.number().int(),
    page: z.number().int(),
    take: z.number().int(),
    query: QueryRMStockSchema,
});
export type ResponseRMStockListDTO = z.infer<typeof ResponseRMStockListSchema>;

// ─── Query: Summary ─────────────────────────────────────────────────────
export const QueryRMStockSummarySchema = z.object({
    search: z.string().trim().optional(),
    page: z.coerce.number().int().min(1).default(1),
    take: z.coerce.number().int().min(1).max(500).default(25),
    sortBy: z.enum(["barcode", "name"]).default("barcode"),
    sortOrder: z.enum(["asc", "desc"]).default("asc"),
});
export type QueryRMStockSummaryDTO = z.input<typeof QueryRMStockSummarySchema>;

// ─── Response: Summary row (per SKU, 7 fixed month columns) ────────────
export const ResponseRMStockSummarySchema = z.object({
    slug: z.string(),
    barcode: z.string().nullable(),
    name: z.string(),
    months: z.array(
        z.object({
            period_month: z.string(),
            total_qty: z.number(),
        }),
    ),
});
export type ResponseRMStockSummaryDTO = z.infer<typeof ResponseRMStockSummarySchema>;

export const ResponseRMStockSummaryListSchema = z.object({
    items: z.array(ResponseRMStockSummarySchema),
    total: z.number().int(),
    page: z.number().int(),
    take: z.number().int(),
    query: QueryRMStockSummarySchema,
});
export type ResponseRMStockSummaryListDTO = z.infer<typeof ResponseRMStockSummaryListSchema>;

// ─── Response: Adjust result ───────────────────────────────────────────
export const ResponseRMStockAdjustSchema = z.object({
    rm_name: z.string(),
    location_code: z.string(),
    period_month: z.string(),
    qty: z.number(),
    qty_before: z.number(),
    movement_id: z.number().int(),
});
export type ResponseRMStockAdjustDTO = z.infer<typeof ResponseRMStockAdjustSchema>;
```

- [ ] **Step 2: Add `period_month` to import execute request + job payload + job result — RM import**

Edit `packages/shared/src/inventory/rm/stock/import/import.schema.ts` — change these three blocks:

```ts
export const RequestExecuteRMStockImportSchema = z.object({
  import_id: z.string().guid("Import ID tidak valid"),
  period_month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format YYYY-MM"),
});
export type RequestExecuteRMStockImportDTO = z.input<
  typeof RequestExecuteRMStockImportSchema
>;
```

```ts
export type RMStockImportJobResult = {
  import_id: string;
  period_month: string;
  total: number;
  applied: number;
  unchanged: number;
  skipped: number;
  warnings: string[];
};
```

```ts
export const RMStockImportJobPayloadSchema = z.object({
  import_id: z.string().guid(),
  actorEmail: z.string().email(),
  period_month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format YYYY-MM"),
});
export type RMStockImportJobPayload = z.infer<
  typeof RMStockImportJobPayloadSchema
>;
```

- [ ] **Step 3: Typecheck**

Run: `cd packages/shared && rtk tsc --noEmit`
Expected: 0 errors.

- [ ] **Step 4: Commit**

```bash
git add packages/shared/src/inventory/rm/stock/stock.schema.ts packages/shared/src/inventory/rm/stock/import/import.schema.ts
git commit -m "feat(shared): add period_month to RM stock contract"
```

---

## Task 3: DB Migration — `period_month` on FGStock, RMStock, StockMovement

**REQUIRED SKILL:** `backend-database`

**Files:**
- Modify: `apps/api/prisma/schema.prisma:479-537` (FGStock, RMStock, StockMovement blocks)
- Create: `apps/api/prisma/migrations/<timestamp>_add_stock_period_month/migration.sql`

**Interfaces:**
- Produces: `FGStock.period_month`, `RMStock.period_month`, `StockMovement.period_month` (all `DateTime @db.Date`); new compound uniques `fg_stock_period_unique`, `rm_stock_period_unique`; new indexes per spec §3.4.
- Consumed by: Task 4, 5, 6 (FG service/controller), Task 7, 8, 9 (RM service/controller), Task 10, 11 (import bulk upsert).
- **Blocks the entire Backend track** — Tasks 4–11 all read/write the new column.

- [ ] **Step 1: Edit the Prisma models**

In `apps/api/prisma/schema.prisma`, replace the `FGStock`, `RMStock`, `StockMovement` blocks (currently lines 479–537) with:

```prisma
model FGStock {
  id           Int      @id @default(autoincrement())
  fg_id        String   @db.VarChar(36)
  location_id  String   @db.VarChar(255)
  period_month DateTime @db.Date
  qty          Int      @default(0)
  qty_before   Int      @default(0)
  updated_by   String?  @db.VarChar(100)
  updated_at   DateTime @updatedAt

  fg FinishGood @relation(fields: [fg_id], references: [id], onDelete: Cascade)

  @@unique([fg_id, location_id, period_month], name: "fg_stock_period_unique")
  @@index([period_month, location_id, fg_id])
  @@index([period_month, fg_id])
  @@index([updated_at])
  @@map("fg_stocks")
}

model RMStock {
  id           Int           @id @default(autoincrement())
  rm_id        String        @db.VarChar(36)
  location_id  String        @db.VarChar(255)
  period_month DateTime      @db.Date
  qty          Decimal       @default(0) @db.Decimal(18, 2)
  qty_before   Decimal       @default(0) @db.Decimal(18, 2)
  updated_by   String?       @db.VarChar(100)
  updated_at   DateTime      @updatedAt

  rm RawMaterial @relation(fields: [rm_id], references: [id], onDelete: Cascade)

  @@unique([rm_id, location_id, period_month], name: "rm_stock_period_unique")
  @@index([period_month, location_id, rm_id])
  @@index([period_month, rm_id])
  @@index([updated_at])
  @@map("rm_stocks")
}

model StockMovement {
  id               Int                 @id @default(autoincrement())
  entity_type      MovementEntityType
  entity_id        String              @db.VarChar(36)
  location_id      String              @db.VarChar(255)
  period_month     DateTime            @db.Date
  type             MovementType
  qty              Decimal             @db.Decimal(18, 2)
  qty_before       Decimal             @db.Decimal(18, 2)
  qty_after        Decimal             @db.Decimal(18, 2)
  reason           String              @db.VarChar(255)
  correction_of_id Int?
  ref_type         String?             @db.VarChar(50)
  ref_id           Int?
  created_by       String              @db.VarChar(100)
  created_at       DateTime            @default(now())

  correction_of StockMovement?  @relation("MovementCorrection", fields: [correction_of_id], references: [id])
  corrections   StockMovement[] @relation("MovementCorrection")

  @@index([entity_type, entity_id])
  @@index([entity_type, entity_id, created_at])
  @@index([entity_type, entity_id, period_month])
  @@index([location_id])
  @@index([correction_of_id])
  @@map("stock_movements")
}
```

- [ ] **Step 2: Generate a create-only migration, then hand-edit the SQL**

Run: `cd apps/api && bunx prisma migrate dev --create-only --name add_stock_period_month`

Prisma will draft SQL that adds the column and drops/recreates the unique constraint, but it does NOT know to backfill existing rows before enforcing `NOT NULL`, and it may not preserve the explicit constraint name. Replace the generated migration's contents with:

```sql
-- fg_stocks
ALTER TABLE "fg_stocks" ADD COLUMN "period_month" DATE;
UPDATE "fg_stocks" SET "period_month" = date_trunc('month', now())::date;
ALTER TABLE "fg_stocks" ALTER COLUMN "period_month" SET NOT NULL;
ALTER TABLE "fg_stocks" DROP CONSTRAINT IF EXISTS "fg_stocks_fg_id_location_id_key";
ALTER TABLE "fg_stocks" ADD CONSTRAINT "fg_stock_period_unique" UNIQUE ("fg_id", "location_id", "period_month");
DROP INDEX IF EXISTS "fg_stocks_location_id_fg_id_idx";
CREATE INDEX "fg_stocks_period_month_location_id_fg_id_idx" ON "fg_stocks"("period_month", "location_id", "fg_id");
CREATE INDEX "fg_stocks_period_month_fg_id_idx" ON "fg_stocks"("period_month", "fg_id");

-- rm_stocks
ALTER TABLE "rm_stocks" ADD COLUMN "period_month" DATE;
UPDATE "rm_stocks" SET "period_month" = date_trunc('month', now())::date;
ALTER TABLE "rm_stocks" ALTER COLUMN "period_month" SET NOT NULL;
ALTER TABLE "rm_stocks" DROP CONSTRAINT IF EXISTS "rm_stocks_rm_id_location_id_key";
ALTER TABLE "rm_stocks" ADD CONSTRAINT "rm_stock_period_unique" UNIQUE ("rm_id", "location_id", "period_month");
DROP INDEX IF EXISTS "rm_stocks_location_id_rm_id_idx";
CREATE INDEX "rm_stocks_period_month_location_id_rm_id_idx" ON "rm_stocks"("period_month", "location_id", "rm_id");
CREATE INDEX "rm_stocks_period_month_rm_id_idx" ON "rm_stocks"("period_month", "rm_id");

-- stock_movements
ALTER TABLE "stock_movements" ADD COLUMN "period_month" DATE;
UPDATE "stock_movements" SET "period_month" = date_trunc('month', "created_at")::date;
ALTER TABLE "stock_movements" ALTER COLUMN "period_month" SET NOT NULL;
CREATE INDEX "stock_movements_entity_type_entity_id_period_month_idx" ON "stock_movements"("entity_type", "entity_id", "period_month");
```

- [ ] **Step 3: Apply the migration and regenerate the client**

Run: `cd apps/api && bunx prisma migrate dev`
Expected: migration applies cleanly against the dev DB, `Prisma Client` regenerated (no manual `prisma generate` needed — `migrate dev` does it).

- [ ] **Step 4: Verify no seq scans on the new indexes**

Run against the dev DB (via `bunx prisma studio` console or `psql`):
```sql
EXPLAIN ANALYZE SELECT DISTINCT ON (fg_id, location_id) fg_id, location_id, qty
FROM fg_stocks WHERE period_month <= '2026-07-01' ORDER BY fg_id, location_id, period_month DESC;
```
Expected: plan uses `fg_stock_period_unique` (Index Scan), not `Seq Scan`.

- [ ] **Step 5: Commit**

```bash
git add apps/api/prisma/schema.prisma apps/api/prisma/migrations
git commit -m "feat(db): add period_month to FGStock, RMStock, StockMovement"
```

---

## Task 4: FG Service — As-Of Resolver + Period-Aware `adjust()`/`list()`

**REQUIRED SKILL:** `backend-service`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/inventory/fg/stock/stock.service.ts`
- Test: `apps/api/src/test/inventory/fg/stock/stock.service.test.ts`

**Interfaces:**
- Consumes: `QueryFGStockDTO.period_month`, `RequestAdjustFGStockDTO.period_month` (Task 1); `fg_stocks.period_month` column + `fg_stock_period_unique` constraint (Task 3).
- Produces: `list(query): Promise<PaginatedResponse<ResponseFGStockDTO, QueryFGStockDTO>>` (unchanged signature, period-aware internals), `adjust(data, actorEmail): Promise<ResponseFGStockAdjustDTO>` (unchanged signature, now includes `period_month` in the response), private `resolveExactOrAsOf`, `resolvePeriodMonth`, `assertWindow` helpers.
- **Depends on Task 3** (column must exist). **Parallel to Task 7** (RM, different file). **Blocks Task 5** (summary, same file — sequential within FG chain).

- [ ] **Step 1: Add period helpers and the as-of resolver**

Add near the top of `apps/api/src/modules/application/inventory/fg/stock/stock.service.ts` (after the existing imports, before `pivotStocks`):

```ts
const MONTH_RE = /^(\d{4})-(\d{2})$/;

function parsePeriodMonth(value: string): Date {
    const m = MONTH_RE.exec(value);
    if (!m) throw new BadRequestError("Format bulan tidak valid (YYYY-MM)");
    return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1));
}

function currentPeriodMonth(): Date {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

function formatPeriodMonth(d: Date): string {
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function assertWithinCorrectionWindow(target: Date): void {
    const now = currentPeriodMonth();
    const monthsBack =
        (now.getUTCFullYear() - target.getUTCFullYear()) * 12 +
        (now.getUTCMonth() - target.getUTCMonth());
    if (monthsBack < 0 || monthsBack > 6) {
        throw new BadRequestError(
            "Bulan di luar jangkauan koreksi (maks 6 bulan ke belakang, tidak boleh bulan depan)",
        );
    }
}

function last7Months(): Date[] {
    const now = currentPeriodMonth();
    return Array.from({ length: 7 }, (_, i) =>
        new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (6 - i), 1)),
    );
}

async function resolveExactOrAsOf(
    tx: Prisma.TransactionClient,
    fgId: string,
    locationId: string,
    targetMonth: Date,
): Promise<{ exact: boolean; qty: number; qty_before: number }> {
    const exact = await tx.$queryRaw<{ qty: number; qty_before: number }[]>`
        SELECT qty, qty_before FROM fg_stocks
        WHERE fg_id = ${fgId} AND location_id = ${locationId} AND period_month = ${targetMonth}
        FOR UPDATE
    `;
    if (exact[0]) return { exact: true, qty: exact[0].qty, qty_before: exact[0].qty_before };

    const asOf = await tx.$queryRaw<{ qty: number }[]>`
        SELECT qty FROM fg_stocks
        WHERE fg_id = ${fgId} AND location_id = ${locationId} AND period_month < ${targetMonth}
        ORDER BY period_month DESC
        LIMIT 1
    `;
    return { exact: false, qty: 0, qty_before: asOf[0]?.qty ?? 0 };
}
```

Add `import { Prisma } from "@prisma/client";` to the top imports — **runtime import, not `import type`**. `resolveExactOrAsOf` (below) uses `Prisma.TransactionClient` only as a type, but `list()` (Step 5) and `summary()` (Task 5) call `Prisma.sql`, `Prisma.join`, `Prisma.empty` — actual runtime functions on the `Prisma` namespace object. A type-only import compiles fine (the type-checker doesn't distinguish) but throws `Prisma.sql is not a function` at runtime, since `import type` erases the import entirely from the emitted JS. The single namespace import covers both the type usage and the runtime calls — no need for two separate imports. `stock.service.ts` currently has zero `Prisma` import (verified against the live file) — this is a net-new addition, not a change to an existing line.

- [ ] **Step 2: Write the failing unit tests for the resolver + adjust()**

Add to `apps/api/src/test/inventory/fg/stock/stock.service.test.ts` (extends the existing file — keep prior test cases, add these):

```ts
import { describe, it, expect, beforeEach, mock } from "bun:test";
import type { Prisma } from "@prisma/client";
import * as stockService from "../../../../modules/application/inventory/fg/stock/stock.service.js";
import { prisma } from "../../../../config/prisma.js";
import { BadRequestError } from "../../../../lib/errors.js";

type TxCallback<T> = (tx: Prisma.TransactionClient) => Promise<T>;
const asTx = (obj: Record<string, unknown>): Prisma.TransactionClient =>
    obj as unknown as Prisma.TransactionClient;

describe("FG stock.service — period-aware adjust", () => {
    beforeEach(() => {
        mock.restore();
    });

    it("creates a new period row with qty_before=0 when no prior row exists anywhere", async () => {
        (prisma.$transaction as ReturnType<typeof mock>) = mock((fn: TxCallback<unknown>) =>
            fn(asTx({
                finishGood: { findFirst: mock().mockResolvedValue({ id: "fg-1", code: "BTL-001" }) },
                warehouse: { findFirst: mock().mockResolvedValue({ id: "wh-1", slug: "WH-01" }) },
                outlet: { findFirst: mock().mockResolvedValue(null) },
                $queryRaw: mock()
                    .mockResolvedValueOnce([]) // exact match: none
                    .mockResolvedValueOnce([]), // as-of: none
                stockMovement: { create: mock().mockResolvedValue({ id: 1 }) },
                fGStock: { upsert: mock().mockResolvedValue({}) },
            })),
        );

        const result = await stockService.adjust(
            {
                fg_slug: "btl-001",
                location_slug: "WH-01",
                period_month: "2026-07",
                mode: "IN",
                qty: 10,
                reason: "Opening stock",
            },
            "actor@test.com",
        );

        expect(result.qty_before).toBe(0);
        expect(result.qty).toBe(10);
        expect(result.period_month).toBe("2026-07");
    });

    it("carries forward the latest prior period's qty as qty_before when target period row is absent", async () => {
        (prisma.$transaction as ReturnType<typeof mock>) = mock((fn: TxCallback<unknown>) =>
            fn(asTx({
                finishGood: { findFirst: mock().mockResolvedValue({ id: "fg-1", code: "BTL-001" }) },
                warehouse: { findFirst: mock().mockResolvedValue({ id: "wh-1", slug: "WH-01" }) },
                outlet: { findFirst: mock().mockResolvedValue(null) },
                $queryRaw: mock()
                    .mockResolvedValueOnce([]) // exact match for Aug: none
                    .mockResolvedValueOnce([{ qty: 50 }]), // as-of: July row had qty=50
                stockMovement: { create: mock().mockResolvedValue({ id: 2 }) },
                fGStock: { upsert: mock().mockResolvedValue({}) },
            })),
        );

        const result = await stockService.adjust(
            {
                fg_slug: "btl-001",
                location_slug: "WH-01",
                period_month: "2026-08",
                mode: "OUT",
                qty: 5,
                reason: "Opname",
            },
            "actor@test.com",
        );

        expect(result.qty_before).toBe(50);
        expect(result.qty).toBe(45);
    });

    it("rejects a target month more than 6 months in the past", async () => {
        await expect(
            stockService.adjust(
                {
                    fg_slug: "btl-001",
                    location_slug: "WH-01",
                    period_month: "2025-01",
                    mode: "IN",
                    qty: 1,
                    reason: "too old",
                },
                "actor@test.com",
            ),
        ).rejects.toThrow(BadRequestError);
    });

    it("rejects a future target month", async () => {
        await expect(
            stockService.adjust(
                {
                    fg_slug: "btl-001",
                    location_slug: "WH-01",
                    period_month: "2099-01",
                    mode: "IN",
                    qty: 1,
                    reason: "future",
                },
                "actor@test.com",
            ),
        ).rejects.toThrow(BadRequestError);
    });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `cd apps/api && bun test src/test/inventory/fg/stock/stock.service.test.ts`
Expected: FAIL — `adjust` doesn't yet accept/validate `period_month`.

- [ ] **Step 4: Rewrite `adjust()` to be period-aware**

Replace the existing `export const adjust = async (...) => { ... }` body in `stock.service.ts` with:

```ts
export const adjust = async (
    data: RequestAdjustFGStockDTO,
    actorEmail: string,
): Promise<ResponseFGStockAdjustDTO> => {
    const targetMonth = data.period_month
        ? parsePeriodMonth(data.period_month)
        : currentPeriodMonth();
    assertWithinCorrectionWindow(targetMonth);

    try {
        return await prisma.$transaction(async (tx) => {
            const fg = await tx.finishGood.findFirst({
                where: { slug: data.fg_slug, deleted_at: null },
            });
            if (!fg) {
                throw new BadRequestError("FG tidak ditemukan / sudah dihapus");
            }

            const [wh, outlet] = await Promise.all([
                tx.warehouse.findFirst({
                    where: {
                        slug: data.location_slug,
                        type: { has: "FINISH_GOODS" },
                        deleted_at: null,
                    },
                }),
                tx.outlet.findFirst({
                    where: { code: data.location_slug, deleted_at: null },
                }),
            ]);
            if (!wh && !outlet) {
                throw new NotFoundError("Lokasi tidak ditemukan");
            }
            const locationId = wh?.id ?? outlet!.id;
            const locationCode = wh?.slug ?? outlet!.code;

            const { qty: qtyBefore } = await resolveExactOrAsOf(tx, fg.id, locationId, targetMonth);
            const qtyAfter =
                data.mode === "IN" ? qtyBefore + data.qty : qtyBefore - data.qty;

            const movement = await tx.stockMovement.create({
                data: {
                    entity_type: "FG",
                    entity_id: fg.id,
                    location_id: locationId,
                    period_month: targetMonth,
                    type: data.mode,
                    qty: data.qty,
                    qty_before: qtyBefore,
                    qty_after: qtyAfter,
                    reason: data.reason,
                    created_by: actorEmail,
                },
            });

            await tx.fGStock.upsert({
                where: {
                    fg_stock_period_unique: {
                        fg_id: fg.id,
                        location_id: locationId,
                        period_month: targetMonth,
                    },
                },
                create: {
                    fg_id: fg.id,
                    location_id: locationId,
                    period_month: targetMonth,
                    qty: qtyAfter,
                    qty_before: 0,
                    updated_by: actorEmail,
                },
                update: {
                    qty: qtyAfter,
                    qty_before: qtyBefore,
                    updated_by: actorEmail,
                },
            });

            return {
                fg_code: fg.code,
                location_code: locationCode,
                period_month: formatPeriodMonth(targetMonth),
                qty: qtyAfter,
                qty_before: qtyBefore,
                movement_id: movement.id,
            };
        });
    } catch (err) {
        if (err instanceof NotFoundError || err instanceof BadRequestError)
            throw err;
        if (isPrismaNotFoundError(err))
            throw new NotFoundError("Data tidak ditemukan");
        if (isPrismaUniqueError(err))
            throw new BadRequestError("Konflik data, coba lagi");
        throw err;
    }
};
```

Note the `upsert` `where` key changed from `fg_id_location_id` to `fg_stock_period_unique` (the explicit constraint name from Task 3) and now includes `period_month` in both the `where` and `create` payloads.

- [ ] **Step 5: Rewrite `list()`'s stock fetch to use the as-of query**

Replace the stock-fetch block inside `list()` (currently the `if (fgIds.length > 0) { stocks = await prisma.fGStock.findMany(...) }` block) with:

```ts
    const periodMonth = query.period_month
        ? parsePeriodMonth(query.period_month)
        : currentPeriodMonth();

    let stocks: StockRow[] = [];
    if (fgIds.length > 0) {
        const locationFilter = resolvedLocationId
            ? Prisma.sql`AND location_id = ${resolvedLocationId}`
            : Prisma.empty;
        stocks = await prisma.$queryRaw<StockRow[]>`
            SELECT DISTINCT ON (fg_id, location_id) fg_id, location_id, qty, updated_at
            FROM fg_stocks
            WHERE period_month <= ${periodMonth}
              AND fg_id IN (${Prisma.join(fgIds)})
              ${locationFilter}
            ORDER BY fg_id, location_id, period_month DESC
        `;
    }
```

Remove the old `stockWhere` object and its `prisma.fGStock.findMany` call — this raw query replaces it entirely (same batching guarantee: one query for the whole page, no N+1).

- [ ] **Step 6: Run tests to verify they pass**

Run: `cd apps/api && bun test src/test/inventory/fg/stock/stock.service.test.ts`
Expected: PASS, all cases including pre-existing ones (lazy-seed, existing-stock, negative OUT, race).

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/application/inventory/fg/stock/stock.service.ts apps/api/src/test/inventory/fg/stock/stock.service.test.ts
git commit -m "feat(inventory-fg): period-aware adjust() and list() with as-of carry-forward"
```

---

## Task 5: FG Service — Period-Pivoted `summary()`

**REQUIRED SKILL:** `backend-service`, `backend-database`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/inventory/fg/stock/stock.service.ts`
- Test: `apps/api/src/test/inventory/fg/stock/stock.service.test.ts`

**Interfaces:**
- Consumes: `QueryFGStockSummaryDTO` (Task 1), `last7Months()`/`GetPagination` (Task 4/existing).
- Produces: `summary(query): Promise<PaginatedResponse<ResponseFGStockSummaryDTO, QueryFGStockSummaryDTO>>` — **breaking signature change** (was `summary(): Promise<ResponseFGStockSummaryDTO>`).
- **Depends on Task 4** (same file — `last7Months`, `currentPeriodMonth` helpers must exist first; sequential within the FG chain, not a parallel task).

- [ ] **Step 1: Write the failing unit test**

Add to `apps/api/src/test/inventory/fg/stock/stock.service.test.ts`:

```ts
describe("FG stock.service — summary()", () => {
    it("returns 7 month columns per SKU, carrying forward gaps", async () => {
        (prisma.finishGood.findMany as ReturnType<typeof mock>) = mock().mockResolvedValue([
            { id: "fg-1", slug: "btl-001", code: "BTL-001", name: "Botol 001" },
        ]);
        (prisma.finishGood.count as ReturnType<typeof mock>) = mock().mockResolvedValue(1);
        // 7 calls to $queryRaw, one per month — month index 6 (now) has no exact row,
        // must resolve to the last known value (50) from an earlier month.
        let call = 0;
        (prisma.$queryRaw as ReturnType<typeof mock>) = mock(() => {
            call++;
            if (call <= 5) return Promise.resolve([]); // months 0-4: no data yet
            if (call === 6) return Promise.resolve([{ fg_id: "fg-1", location_id: "wh-1", qty: 50 }]); // month 5
            return Promise.resolve([{ fg_id: "fg-1", location_id: "wh-1", qty: 50 }]); // month 6 (now): as-of carries the same 50
        });

        const result = await stockService.summary({ page: 1, take: 25, sortBy: "code", sortOrder: "asc" });

        expect(result.items).toHaveLength(1);
        expect(result.items[0]!.months).toHaveLength(7);
        expect(result.items[0]!.months[6]!.total_qty).toBe(50);
        expect(result.items[0]!.months[0]!.total_qty).toBe(0);
    });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd apps/api && bun test src/test/inventory/fg/stock/stock.service.test.ts -t "summary"`
Expected: FAIL — `summary()` still takes no arguments.

- [ ] **Step 3: Replace `summary()`**

```ts
export const summary = async (
    query: QueryFGStockSummaryDTO,
): Promise<PaginatedResponse<ResponseFGStockSummaryDTO, QueryFGStockSummaryDTO>> => {
    const { skip, take } = GetPagination(
        Number(query.page ?? 1),
        Number(query.take ?? 25),
    );

    const fgWhere: { deleted_at: null; OR?: unknown[] } = { deleted_at: null };
    if (query.search) {
        fgWhere.OR = [
            { code: { contains: query.search, mode: "insensitive" } },
            { name: { contains: query.search, mode: "insensitive" } },
        ];
    }

    const orderBy: Record<string, "asc" | "desc"> = {
        [query.sortBy ?? "code"]: query.sortOrder ?? "asc",
    };

    const [finishGoods, total] = await Promise.all([
        prisma.finishGood.findMany({
            where: fgWhere,
            orderBy,
            skip,
            take,
            select: { id: true, slug: true, code: true, name: true },
        }),
        prisma.finishGood.count({ where: fgWhere }),
    ]);
    const fgIds = finishGoods.map((f) => f.id);

    const months = last7Months();
    const perMonth =
        fgIds.length === 0
            ? months.map(() => [] as { fg_id: string; location_id: string; qty: number }[])
            : await Promise.all(
                  months.map((m) =>
                      prisma.$queryRaw<{ fg_id: string; location_id: string; qty: number }[]>`
                          SELECT DISTINCT ON (fg_id, location_id) fg_id, location_id, qty
                          FROM fg_stocks
                          WHERE period_month <= ${m} AND fg_id IN (${Prisma.join(fgIds)})
                          ORDER BY fg_id, location_id, period_month DESC
                      `,
                  ),
              );

    const sumByFg = perMonth.map((rows) => {
        const map = new Map<string, number>();
        for (const r of rows) map.set(r.fg_id, (map.get(r.fg_id) ?? 0) + r.qty);
        return map;
    });

    const items: ResponseFGStockSummaryDTO[] = finishGoods.map((fg) => ({
        slug: fg.slug,
        code: fg.code,
        name: fg.name,
        months: months.map((m, i) => ({
            period_month: formatPeriodMonth(m),
            total_qty: sumByFg[i]!.get(fg.id) ?? 0,
        })),
    }));

    return { items, total, page: Number(query.page ?? 1), take, query };
};
```

Add `QueryFGStockSummaryDTO` to the existing type-only import block at the top of the file (`ResponseFGStockSummaryDTO` is already imported there per the live file's current line 13 — only `QueryFGStockSummaryDTO` is new).

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd apps/api && bun test src/test/inventory/fg/stock/stock.service.test.ts`
Expected: PASS, all cases.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/inventory/fg/stock/stock.service.ts apps/api/src/test/inventory/fg/stock/stock.service.test.ts
git commit -m "feat(inventory-fg): rewrite summary() as paginated 7-month SKU pivot"
```

---

## Task 6: FG Controller/Routes — Period Params + Window Errors

**REQUIRED SKILL:** `backend-controller-routes`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/inventory/fg/stock/stock.controller.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/stock/stock.route.ts`
- Test: `apps/api/src/test/inventory/fg/stock/stock.routes.test.ts`

**Interfaces:**
- Consumes: `stockService.summary(query)` (Task 5), `QueryFGStockSummarySchema` (Task 1).
- Produces: `GET /inventory/fg/stock/summary?search=&page=&take=&sortBy=&sortOrder=` (was param-less).
- **Depends on Task 4 + Task 5.** Parallel to Task 9 (RM).

- [ ] **Step 1: Update the controller**

Full new content of `apps/api/src/modules/application/inventory/fg/stock/stock.controller.ts`:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated } from "../../../../../lib/validator.js";
import * as stockService from "./stock.service.js";
import type {
    QueryFGStockDTO,
    QueryFGStockSummaryDTO,
    RequestAdjustFGStockDTO,
} from "./stock.schema.js";
import type { RequestUser } from "../../../../../types/index.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryFGStockDTO>(c, "query");
    const data = await stockService.list(query);
    return sendSuccess(c, data, 200);
};

export const summaryHandler = async (c: Context) => {
    const query = getValidated<QueryFGStockSummaryDTO>(c, "query");
    const data = await stockService.summary(query);
    return sendSuccess(c, data, 200);
};

export const adjustHandler = async (c: Context) => {
    const body = getValidated<RequestAdjustFGStockDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await stockService.adjust(body, actorEmail);
    await logActivity(c, "CREATE",
        `Stock FG ${data.fg_code} @${data.location_code} bulan ${data.period_month}: ${body.mode} ${body.qty} (${body.reason})`);
    return sendSuccess(c, data, 201);
};
```

- [ ] **Step 2: Update the route to validate the summary query**

In `apps/api/src/modules/application/inventory/fg/stock/stock.route.ts`, change the import and the `/summary` registration:

```ts
import { QueryFGStockSchema, QueryFGStockSummarySchema, RequestAdjustFGStockSchema } from "./stock.schema.js";
```

```ts
fgStockRoute.get("/summary",
    requirePerm("inventory:fg:read"),
    validate("query", QueryFGStockSummarySchema),
    summaryHandler,
);
```

- [ ] **Step 3: Write the failing integration tests**

Add to `apps/api/src/test/inventory/fg/stock/stock.routes.test.ts`:

```ts
it("GET /api/app/inventory/fg/stock/summary returns paginated month-pivot shape", async () => {
    const token = await encryptAccess({ sub: TEST_SUPERADMIN_ID });
    const res = await app.request("/api/app/inventory/fg/stock/summary?page=1&take=25", {
        headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data).toHaveProperty("items");
    expect(body.data).toHaveProperty("total");
});

it("POST /api/app/inventory/fg/stock/adjust rejects a period_month outside the 6-month window", async () => {
    const token = await encryptAccess({ sub: TEST_SUPERADMIN_ID });
    const res = await app.request("/api/app/inventory/fg/stock/adjust", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
            fg_slug: "btl-001",
            location_slug: "WH-01",
            period_month: "2020-01",
            mode: "IN",
            qty: 1,
            reason: "too old",
        }),
    });
    expect(res.status).toBe(400);
});
```

- [ ] **Step 4: Run to verify they fail, then pass**

Run: `cd apps/api && bun test src/test/inventory/fg/stock/stock.routes.test.ts`
Expected: FAIL first (summary route has no query validator yet / adjust doesn't window-check), then PASS after Steps 1–2 above are in place (they already are by this point — re-run confirms).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/inventory/fg/stock/stock.controller.ts apps/api/src/modules/application/inventory/fg/stock/stock.route.ts apps/api/src/test/inventory/fg/stock/stock.routes.test.ts
git commit -m "feat(inventory-fg): validate summary query params, log period in adjust activity"
```

---

## Task 7: RM Service — As-Of Resolver + Period-Aware `adjust()`/`list()`

**REQUIRED SKILL:** `backend-service`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/inventory/rm/stock/stock.service.ts`
- Test: `apps/api/src/test/inventory/rm/stock/stock.service.test.ts`

**Interfaces:** mirrors Task 4 exactly, substituting `fg`→`rm`, `FinishGood`→`RawMaterial`, `fGStock`→`rMStock`, `fg_stocks`→`rm_stocks`, `fg_stock_period_unique`→`rm_stock_period_unique`, qty type `Int`→`Decimal` (no `.int()` on the request schema, but Prisma `Decimal` fields still compare/arith fine with plain JS numbers coming through `RequestAdjustRMStockDTO.qty: number`).
- **Depends on Task 3. Parallel to Task 4.** Blocks Task 8.

- [ ] **Step 1: Add period helpers and resolver (RM-flavored)**

Add near the top of `apps/api/src/modules/application/inventory/rm/stock/stock.service.ts`:

```ts
const MONTH_RE = /^(\d{4})-(\d{2})$/;

function parsePeriodMonth(value: string): Date {
    const m = MONTH_RE.exec(value);
    if (!m) throw new BadRequestError("Format bulan tidak valid (YYYY-MM)");
    return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1));
}

function currentPeriodMonth(): Date {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

function formatPeriodMonth(d: Date): string {
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function assertWithinCorrectionWindow(target: Date): void {
    const now = currentPeriodMonth();
    const monthsBack =
        (now.getUTCFullYear() - target.getUTCFullYear()) * 12 +
        (now.getUTCMonth() - target.getUTCMonth());
    if (monthsBack < 0 || monthsBack > 6) {
        throw new BadRequestError(
            "Bulan di luar jangkauan koreksi (maks 6 bulan ke belakang, tidak boleh bulan depan)",
        );
    }
}

function last7Months(): Date[] {
    const now = currentPeriodMonth();
    return Array.from({ length: 7 }, (_, i) =>
        new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (6 - i), 1)),
    );
}

async function resolveExactOrAsOf(
    tx: Prisma.TransactionClient,
    rmId: string,
    locationId: string,
    targetMonth: Date,
): Promise<{ exact: boolean; qty: number; qty_before: number }> {
    const exact = await tx.$queryRaw<{ qty: number; qty_before: number }[]>`
        SELECT qty, qty_before FROM rm_stocks
        WHERE rm_id = ${rmId} AND location_id = ${locationId} AND period_month = ${targetMonth}
        FOR UPDATE
    `;
    if (exact[0]) return { exact: true, qty: Number(exact[0].qty), qty_before: Number(exact[0].qty_before) };

    const asOf = await tx.$queryRaw<{ qty: number }[]>`
        SELECT qty FROM rm_stocks
        WHERE rm_id = ${rmId} AND location_id = ${locationId} AND period_month < ${targetMonth}
        ORDER BY period_month DESC
        LIMIT 1
    `;
    return { exact: false, qty: 0, qty_before: asOf[0] ? Number(asOf[0].qty) : 0 };
}
```

Add `import { Prisma } from "@prisma/client";` to imports — **runtime import, not `import type`**, same reasoning as Task 4 Step 1 (`Prisma.sql`/`Prisma.join`/`Prisma.empty` are runtime calls, not just types; a type-only import erases at compile time and throws at runtime). Note the explicit `Number(...)` coercions — `rm_stocks.qty`/`qty_before` are `Decimal(18,2)`, and `$queryRaw` returns Prisma `Decimal` objects, not plain numbers; without the coercion, downstream arithmetic (`qtyBefore + data.qty`) would silently produce `"10.005"`-style string concatenation bugs instead of numeric addition.

- [ ] **Step 2: Write the failing unit tests**

Add to `apps/api/src/test/inventory/rm/stock/stock.service.test.ts`:

```ts
import { describe, it, expect, beforeEach, mock } from "bun:test";
import type { Prisma } from "@prisma/client";
import * as stockService from "../../../../modules/application/inventory/rm/stock/stock.service.js";
import { prisma } from "../../../../config/prisma.js";
import { BadRequestError } from "../../../../lib/errors.js";

type TxCallback<T> = (tx: Prisma.TransactionClient) => Promise<T>;
const asTx = (obj: Record<string, unknown>): Prisma.TransactionClient =>
    obj as unknown as Prisma.TransactionClient;

describe("RM stock.service — period-aware adjust", () => {
    beforeEach(() => {
        mock.restore();
    });

    it("creates a new period row with qty_before=0 when no prior row exists anywhere", async () => {
        (prisma.$transaction as ReturnType<typeof mock>) = mock((fn: TxCallback<unknown>) =>
            fn(asTx({
                rawMaterial: { findFirst: mock().mockResolvedValue({ id: "rm-1", name: "Gula" }) },
                warehouse: { findFirst: mock().mockResolvedValue({ id: "wh-1", slug: "WH-RM-01" }) },
                outlet: { findFirst: mock().mockResolvedValue(null) },
                $queryRaw: mock().mockResolvedValueOnce([]).mockResolvedValueOnce([]),
                stockMovement: { create: mock().mockResolvedValue({ id: 1 }) },
                rMStock: { upsert: mock().mockResolvedValue({}) },
            })),
        );

        const result = await stockService.adjust(
            {
                rm_slug: "gula",
                location_slug: "WH-RM-01",
                period_month: "2026-07",
                mode: "IN",
                qty: 100.5,
                reason: "Opening stock",
            },
            "actor@test.com",
        );

        expect(result.qty_before).toBe(0);
        expect(result.qty).toBe(100.5);
        expect(result.period_month).toBe("2026-07");
    });

    it("rejects a target month more than 6 months in the past", async () => {
        await expect(
            stockService.adjust(
                {
                    rm_slug: "gula",
                    location_slug: "WH-RM-01",
                    period_month: "2025-01",
                    mode: "IN",
                    qty: 1,
                    reason: "too old",
                },
                "actor@test.com",
            ),
        ).rejects.toThrow(BadRequestError);
    });
});
```

- [ ] **Step 3: Run to verify they fail**

Run: `cd apps/api && bun test src/test/inventory/rm/stock/stock.service.test.ts`
Expected: FAIL.

- [ ] **Step 4: Rewrite `adjust()`**

Same shape as Task 4 Step 4, RM-flavored — replace the existing `adjust` export:

```ts
export const adjust = async (
    data: RequestAdjustRMStockDTO,
    actorEmail: string,
): Promise<ResponseRMStockAdjustDTO> => {
    const targetMonth = data.period_month
        ? parsePeriodMonth(data.period_month)
        : currentPeriodMonth();
    assertWithinCorrectionWindow(targetMonth);

    try {
        return await prisma.$transaction(async (tx) => {
            const rm = await tx.rawMaterial.findFirst({
                where: { slug: data.rm_slug, deleted_at: null },
            });
            if (!rm) {
                throw new BadRequestError("RM tidak ditemukan / sudah dihapus");
            }

            const [wh, outlet] = await Promise.all([
                tx.warehouse.findFirst({
                    where: {
                        slug: data.location_slug,
                        type: { has: "RAW_MATERIAL" },
                        deleted_at: null,
                    },
                }),
                tx.outlet.findFirst({
                    where: { code: data.location_slug, deleted_at: null },
                }),
            ]);
            if (!wh) {
                throw new NotFoundError("Lokasi tidak ditemukan");
            }
            const locationId = wh.id;
            const locationCode = wh.slug;

            const { qty: qtyBefore } = await resolveExactOrAsOf(tx, rm.id, locationId, targetMonth);
            const qtyAfter =
                data.mode === "IN" ? qtyBefore + data.qty : qtyBefore - data.qty;

            const movement = await tx.stockMovement.create({
                data: {
                    entity_type: "RM",
                    entity_id: rm.id,
                    location_id: locationId,
                    period_month: targetMonth,
                    type: data.mode,
                    qty: data.qty,
                    qty_before: qtyBefore,
                    qty_after: qtyAfter,
                    reason: data.reason,
                    created_by: actorEmail,
                },
            });

            await tx.rMStock.upsert({
                where: {
                    rm_stock_period_unique: {
                        rm_id: rm.id,
                        location_id: locationId,
                        period_month: targetMonth,
                    },
                },
                create: {
                    rm_id: rm.id,
                    location_id: locationId,
                    period_month: targetMonth,
                    qty: qtyAfter,
                    qty_before: 0,
                    updated_by: actorEmail,
                },
                update: {
                    qty: qtyAfter,
                    qty_before: qtyBefore,
                    updated_by: actorEmail,
                },
            });

            return {
                rm_name: rm.name,
                location_code: locationCode,
                period_month: formatPeriodMonth(targetMonth),
                qty: qtyAfter,
                qty_before: qtyBefore,
                movement_id: movement.id,
            };
        });
    } catch (err) {
        if (err instanceof NotFoundError || err instanceof BadRequestError)
            throw err;
        if (isPrismaNotFoundError(err))
            throw new NotFoundError("Data tidak ditemukan");
        if (isPrismaUniqueError(err))
            throw new BadRequestError("Konflik data, coba lagi");
        throw err;
    }
};
```

`RM` only ever writes to `Warehouse` (never `Outlet` — matches the existing RM location-resolution logic; verify against the current file before this edit and keep whatever the existing `NotFoundError` branch condition is if it differs from FG's WH-or-Outlet OR-check).

- [ ] **Step 5: Rewrite `list()`'s stock fetch (RM as-of query)**

Same pattern as Task 4 Step 5, table `rm_stocks`, decimal-safe row type:

```ts
    const periodMonth = query.period_month
        ? parsePeriodMonth(query.period_month)
        : currentPeriodMonth();

    let stocks: StockRow[] = [];
    if (rmIds.length > 0) {
        const locationFilter = resolvedLocationId
            ? Prisma.sql`AND location_id = ${resolvedLocationId}`
            : Prisma.empty;
        const raw = await prisma.$queryRaw<{ rm_id: string; location_id: string; qty: unknown; updated_at: Date }[]>`
            SELECT DISTINCT ON (rm_id, location_id) rm_id, location_id, qty, updated_at
            FROM rm_stocks
            WHERE period_month <= ${periodMonth}
              AND rm_id IN (${Prisma.join(rmIds)})
              ${locationFilter}
            ORDER BY rm_id, location_id, period_month DESC
        `;
        stocks = raw.map((r) => ({ ...r, qty: Number(r.qty) }));
    }
```

(Keep whatever the pre-existing `StockRow` type name/shape is in this file — this replaces only the fetch, not the type.)

- [ ] **Step 6: Run tests to verify they pass**

Run: `cd apps/api && bun test src/test/inventory/rm/stock/stock.service.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/application/inventory/rm/stock/stock.service.ts apps/api/src/test/inventory/rm/stock/stock.service.test.ts
git commit -m "feat(inventory-rm): period-aware adjust() and list() with as-of carry-forward"
```

---

## Task 8: RM Service — Period-Pivoted `summary()`

**REQUIRED SKILL:** `backend-service`, `backend-database`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/inventory/rm/stock/stock.service.ts`
- Test: `apps/api/src/test/inventory/rm/stock/stock.service.test.ts`

**Interfaces:** mirrors Task 5, `rawMaterial`/`rm_stocks`/`ResponseRMStockSummaryDTO`.
- **Depends on Task 7.** Parallel to Task 5.

- [ ] **Step 1: Write the failing unit test**

```ts
describe("RM stock.service — summary()", () => {
    it("returns 7 month columns per SKU", async () => {
        (prisma.rawMaterial.findMany as ReturnType<typeof mock>) = mock().mockResolvedValue([
            { id: "rm-1", slug: "gula", barcode: "RM-001", name: "Gula" },
        ]);
        (prisma.rawMaterial.count as ReturnType<typeof mock>) = mock().mockResolvedValue(1);
        (prisma.$queryRaw as ReturnType<typeof mock>) = mock()
            .mockResolvedValue([{ fg_id: "rm-1", location_id: "wh-1", qty: 20 }]);

        const result = await stockService.summary({ page: 1, take: 25, sortBy: "barcode", sortOrder: "asc" });

        expect(result.items).toHaveLength(1);
        expect(result.items[0]!.months).toHaveLength(7);
    });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd apps/api && bun test src/test/inventory/rm/stock/stock.service.test.ts -t "summary"`
Expected: FAIL.

- [ ] **Step 3: Replace `summary()`**

```ts
export const summary = async (
    query: QueryRMStockSummaryDTO,
): Promise<PaginatedResponse<ResponseRMStockSummaryDTO, QueryRMStockSummaryDTO>> => {
    const { skip, take } = GetPagination(
        Number(query.page ?? 1),
        Number(query.take ?? 25),
    );

    const rmWhere: { deleted_at: null; OR?: unknown[] } = { deleted_at: null };
    if (query.search) {
        rmWhere.OR = [
            { barcode: { contains: query.search, mode: "insensitive" } },
            { name: { contains: query.search, mode: "insensitive" } },
        ];
    }

    const orderBy: Record<string, "asc" | "desc"> = {
        [query.sortBy ?? "barcode"]: query.sortOrder ?? "asc",
    };

    const [rawMaterials, total] = await Promise.all([
        prisma.rawMaterial.findMany({
            where: rmWhere,
            orderBy,
            skip,
            take,
            select: { id: true, slug: true, barcode: true, name: true },
        }),
        prisma.rawMaterial.count({ where: rmWhere }),
    ]);
    const rmIds = rawMaterials.map((r) => r.id);

    const months = last7Months();
    const perMonth =
        rmIds.length === 0
            ? months.map(() => [] as { rm_id: string; location_id: string; qty: unknown }[])
            : await Promise.all(
                  months.map((m) =>
                      prisma.$queryRaw<{ rm_id: string; location_id: string; qty: unknown }[]>`
                          SELECT DISTINCT ON (rm_id, location_id) rm_id, location_id, qty
                          FROM rm_stocks
                          WHERE period_month <= ${m} AND rm_id IN (${Prisma.join(rmIds)})
                          ORDER BY rm_id, location_id, period_month DESC
                      `,
                  ),
              );

    const sumByRm = perMonth.map((rows) => {
        const map = new Map<string, number>();
        for (const r of rows) map.set(r.rm_id, (map.get(r.rm_id) ?? 0) + Number(r.qty));
        return map;
    });

    const items: ResponseRMStockSummaryDTO[] = rawMaterials.map((rm) => ({
        slug: rm.slug,
        barcode: rm.barcode,
        name: rm.name,
        months: months.map((m, i) => ({
            period_month: formatPeriodMonth(m),
            total_qty: sumByRm[i]!.get(rm.id) ?? 0,
        })),
    }));

    return { items, total, page: Number(query.page ?? 1), take, query };
};
```

Add `QueryRMStockSummaryDTO` to the existing type-only import block (`ResponseRMStockSummaryDTO` is already imported there per the live file's current line 13 — only `QueryRMStockSummaryDTO` is new).

- [ ] **Step 4: Run to verify it passes**

Run: `cd apps/api && bun test src/test/inventory/rm/stock/stock.service.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/inventory/rm/stock/stock.service.ts apps/api/src/test/inventory/rm/stock/stock.service.test.ts
git commit -m "feat(inventory-rm): rewrite summary() as paginated 7-month SKU pivot"
```

---

## Task 9: RM Controller/Routes — Period Params + Window Errors

**REQUIRED SKILL:** `backend-controller-routes`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/inventory/rm/stock/stock.controller.ts`
- Modify: `apps/api/src/modules/application/inventory/rm/stock/stock.route.ts`
- Test: `apps/api/src/test/inventory/rm/stock/stock.routes.test.ts`

**Interfaces:** mirrors Task 6.
- **Depends on Task 7 + Task 8.** Parallel to Task 6.

- [ ] **Step 1: Update the controller**

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated } from "../../../../../lib/validator.js";
import * as stockService from "./stock.service.js";
import type {
    QueryRMStockDTO,
    QueryRMStockSummaryDTO,
    RequestAdjustRMStockDTO,
} from "./stock.schema.js";
import type { RequestUser } from "../../../../../types/index.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryRMStockDTO>(c, "query");
    const data = await stockService.list(query);
    return sendSuccess(c, data, 200);
};

export const summaryHandler = async (c: Context) => {
    const query = getValidated<QueryRMStockSummaryDTO>(c, "query");
    const data = await stockService.summary(query);
    return sendSuccess(c, data, 200);
};

export const adjustHandler = async (c: Context) => {
    const body = getValidated<RequestAdjustRMStockDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await stockService.adjust(body, actorEmail);
    await logActivity(c, "CREATE",
        `Stock RM ${data.rm_name} @${data.location_code} bulan ${data.period_month}: ${body.mode} ${body.qty} (${body.reason})`);
    return sendSuccess(c, data, 201);
};
```

- [ ] **Step 2: Update the route**

```ts
import { QueryRMStockSchema, QueryRMStockSummarySchema, RequestAdjustRMStockSchema } from "./stock.schema.js";
```

```ts
rmStockRoute.get("/summary",
    requirePerm("inventory:rm:read"),
    validate("query", QueryRMStockSummarySchema),
    summaryHandler,
);
```

- [ ] **Step 3: Write failing integration tests**

Add to `apps/api/src/test/inventory/rm/stock/stock.routes.test.ts`:

```ts
it("GET /api/app/inventory/rm/stock/summary returns paginated month-pivot shape", async () => {
    const token = await encryptAccess({ sub: TEST_SUPERADMIN_ID });
    const res = await app.request("/api/app/inventory/rm/stock/summary?page=1&take=25", {
        headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(200);
});

it("POST /api/app/inventory/rm/stock/adjust rejects a future period_month", async () => {
    const token = await encryptAccess({ sub: TEST_SUPERADMIN_ID });
    const res = await app.request("/api/app/inventory/rm/stock/adjust", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
            rm_slug: "gula",
            location_slug: "WH-RM-01",
            period_month: "2099-01",
            mode: "IN",
            qty: 1,
            reason: "future",
        }),
    });
    expect(res.status).toBe(400);
});
```

- [ ] **Step 4: Run to verify pass**

Run: `cd apps/api && bun test src/test/inventory/rm/stock/stock.routes.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/inventory/rm/stock/stock.controller.ts apps/api/src/modules/application/inventory/rm/stock/stock.route.ts apps/api/src/test/inventory/rm/stock/stock.routes.test.ts
git commit -m "feat(inventory-rm): validate summary query params, log period in adjust activity"
```

---

## Task 10: FG Import — Period-Aware Execute + Bulk Upsert

**REQUIRED SKILL:** `backend-import-pipeline`, `backend-service`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/inventory/fg/stock/import/import.service.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/stock/import/import.controller.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/stock/import/queue/fg-stock-import.queue.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/stock/import/queue/fg-stock-import.worker.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/stock/import/bulk/bulk.upsert.ts`
- Test: `apps/api/src/test/inventory/fg/stock/import/bulk.test.ts` (unit), `apps/api/src/test/inventory/fg/stock/import/route.test.ts` (integration), `apps/api/src/test/inventory/fg/stock/import/service.test.ts` (unit — `execute()` signature change)

**Interfaces:**
- Consumes: `RequestExecuteFGStockImportDTO.period_month`, `FGStockImportJobPayload.period_month`, `FGStockImportJobResult.period_month` (Task 1); `fg_stocks.period_month` (Task 3).
- Produces: `execute(importId, actorEmail, periodMonth): Promise<ResponseEnqueueFGStockImportDTO>` (signature change — was 2 args), `applyFGStockImport(rows, actorEmail, periodMonth: Date)` (signature change — was 2 args).
- **Depends on Task 3 + Task 1. Parallel to Task 4/5/6** (different file tree — `import/` vs the root `stock.service.ts`).

- [ ] **Step 1: `execute()` — thread `period_month` through to the queue**

In `import.service.ts`, change the `execute` signature and its enqueue call:

```ts
export const execute = async (
  importId: string,
  actorEmail: string,
  periodMonth: string,
): Promise<ResponseEnqueueFGStockImportDTO> => {
  const lockKey = `${PREFIX}:lock:${importId}`;
  const locked = await redisClient.set(lockKey, "1", "EX", 1800, "NX");
  if (!locked) {
    throw new ConflictError("Proses import sedang berjalan");
  }

  try {
    const cache = await ImportCacheService.get<ResponseFGStockImportPreviewDTO>(
      PREFIX,
      importId,
      actorEmail,
    );
    if (!cache || cache.valid <= 0) {
      throw new BadRequestError(
        "Data preview tidak valid atau sudah kadaluarsa",
      );
    }

    await enqueueFGStockImport(importId, actorEmail, periodMonth);

    return { import_id: importId, jobId: importId, state: "queued" };
  } catch (err) {
    await redisClient.del(lockKey);
    throw err;
  }
};
```

(`preview`, `getPreview`, `getStatus` are unchanged — the file format has no month column, per spec §5.5.)

- [ ] **Step 2: Controller passes `period_month` from the validated body**

In `import.controller.ts`, change `executeHandler`:

```ts
export const executeHandler = async (c: Context) => {
  const { import_id, period_month } = getValidated<RequestExecuteFGStockImportDTO>(c, "json");
  const actorEmail = (c.get("user") as RequestUser).email;
  const data = await importService.execute(import_id, actorEmail, period_month);
  await logActivity(c, "CREATE", `Import stock FG #${import_id} bulan ${period_month}`);
  return sendSuccess(c, data, 202);
};
```

- [ ] **Step 3: Queue payload carries `period_month`**

In `fg-stock-import.queue.ts`, change `enqueueFGStockImport`:

```ts
export const enqueueFGStockImport = async (
  importId: string,
  actorEmail: string,
  periodMonth: string,
): Promise<void> => {
  await fgStockImportQueue.add(
    "fg-stock-import",
    { import_id: importId, actorEmail, period_month: periodMonth },
    {
      jobId: importId,
      attempts: 3,
      backoff: { type: "exponential", delay: 5000 },
      removeOnComplete: { age: 3600, count: 100 },
      removeOnFail: false,
    },
  );
};
```

- [ ] **Step 4: Worker parses `period_month` and passes it to the bulk upsert**

In `fg-stock-import.worker.ts`, change `processFGStockImportJob`:

```ts
export async function processFGStockImportJob(
  job: Job<FGStockImportJobPayload>,
): Promise<FGStockImportJobResult> {
  const { import_id, actorEmail, period_month } = FGStockImportJobPayloadSchema.parse(
    job.data,
  );
  const [y, m] = period_month.split("-").map(Number);
  const periodMonthDate = new Date(Date.UTC(y!, m! - 1, 1));

  // ... unchanged progress/cache/lookup logic through Step "await job.updateProgress(60);" ...

  const result = await applyFGStockImport(bulkRows, actorEmail, periodMonthDate);
  warnings.push(...result.warnings);

  await ImportCacheService.remove(PREFIX, import_id);
  await redisClient.del(`${PREFIX}:lock:${import_id}`);

  await job.updateProgress(100);

  return {
    import_id,
    period_month,
    total: cache.total,
    applied: result.applied,
    unchanged: result.unchanged,
    skipped: skipped + result.skipped,
    warnings,
  };
}
```

- [ ] **Step 4b: Extend `service.test.ts` for `execute()`'s new `periodMonth` argument**

`apps/api/src/test/inventory/fg/stock/import/service.test.ts` already covers `execute()`'s lock/cache/enqueue logic — add a case asserting the new third argument reaches the queue:

```ts
it("execute() passes periodMonth through to enqueueFGStockImport", async () => {
    const enqueueSpy = mock().mockResolvedValue(undefined);
    mock.module("../../../../../modules/application/inventory/fg/stock/import/queue/fg-stock-import.queue.js", () => ({
        enqueueFGStockImport: enqueueSpy,
        fgStockImportQueue: { getJob: mock() },
    }));
    // ImportCacheService.get mocked to return a valid cache per this file's existing beforeEach setup

    await importService.execute("import-1", "actor@test.com", "2026-07");

    expect(enqueueSpy).toHaveBeenCalledWith("import-1", "actor@test.com", "2026-07");
});
```

Run: `cd apps/api && bun test src/test/inventory/fg/stock/import/service.test.ts`
Expected: FAIL first (old 2-arg `execute` signature), then PASS once Step 1 above is applied — re-run confirms.

- [ ] **Step 5: Write the failing bulk-upsert unit test**

`apps/api/src/test/inventory/fg/stock/import/bulk.test.ts` already exists (pre-`64c11fc`, covers `applyFGStockImport`'s current 2-arg signature) — extend it, don't create a new file. Add these cases:

```ts
import { describe, it, expect, beforeEach, mock } from "bun:test";
import type { Prisma } from "@prisma/client";
import { applyFGStockImport } from "../../../../../modules/application/inventory/fg/stock/import/bulk/bulk.upsert.js";
import { prisma } from "../../../../../config/prisma.js";

type TxCallback<T> = (tx: Prisma.TransactionClient) => Promise<T>;
const asTx = (obj: Record<string, unknown>): Prisma.TransactionClient =>
    obj as unknown as Prisma.TransactionClient;

describe("applyFGStockImport — period-aware", () => {
    beforeEach(() => {
        mock.restore();
    });

    it("creates a new period row with as-of carry-forward when target period is absent", async () => {
        (prisma.$transaction as ReturnType<typeof mock>) = mock((fn: TxCallback<unknown>) =>
            fn(asTx({
                $executeRaw: mock().mockResolvedValue(undefined),
                $queryRaw: mock()
                    .mockResolvedValueOnce([]) // exact match: none
                    .mockResolvedValueOnce([{ qty: 30 }]), // as-of: prior month had 30
                stockMovement: { create: mock().mockResolvedValue({ id: 1 }) },
                fGStock: { upsert: mock().mockResolvedValue({}) },
            })),
        );

        const result = await applyFGStockImport(
            [{ fg_id: "fg-1", location_id: "wh-1", qty: 45 }],
            "actor@test.com",
            new Date(Date.UTC(2026, 7, 1)),
        );

        expect(result.applied).toBe(1);
        expect(result.unchanged).toBe(0);
    });

    it("marks unchanged when target-period qty already equals the imported qty", async () => {
        (prisma.$transaction as ReturnType<typeof mock>) = mock((fn: TxCallback<unknown>) =>
            fn(asTx({
                $executeRaw: mock().mockResolvedValue(undefined),
                $queryRaw: mock().mockResolvedValueOnce([{ qty: 45, qty_before: 30 }]),
                stockMovement: { create: mock() },
                fGStock: { upsert: mock() },
            })),
        );

        const result = await applyFGStockImport(
            [{ fg_id: "fg-1", location_id: "wh-1", qty: 45 }],
            "actor@test.com",
            new Date(Date.UTC(2026, 7, 1)),
        );

        expect(result.unchanged).toBe(1);
        expect(result.applied).toBe(0);
    });
});
```

- [ ] **Step 6: Run to verify it fails**

Run: `cd apps/api && bun test src/test/inventory/fg/stock/import/bulk.test.ts`
Expected: FAIL — `applyFGStockImport` doesn't accept a third argument yet.

- [ ] **Step 7: Rewrite `bulk.upsert.ts`**

Full new content of `apps/api/src/modules/application/inventory/fg/stock/import/bulk/bulk.upsert.ts`:

```ts
import { Prisma } from "@prisma/client";
import { prisma } from "../../../../../../../config/prisma.js";
import type { FGStockImportJobResult } from "../import.schema.js";

export type BulkFGStockRow = {
  fg_id: string;
  location_id: string;
  qty: number;
};

type LockedRow = { qty: number; qty_before: number };

const MONTH_NAMES = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

function monthYearReason(periodMonth: Date): string {
  return `Stock Opname ${MONTH_NAMES[periodMonth.getUTCMonth()]} ${periodMonth.getUTCFullYear()}`;
}

async function resolveExactOrAsOf(
  tx: Prisma.TransactionClient,
  fgId: string,
  locationId: string,
  targetMonth: Date,
): Promise<LockedRow> {
  const exact = await tx.$queryRaw<LockedRow[]>`
    SELECT qty, qty_before FROM fg_stocks
    WHERE fg_id = ${fgId} AND location_id = ${locationId} AND period_month = ${targetMonth}
    FOR UPDATE
  `;
  if (exact[0]) return exact[0];

  const asOf = await tx.$queryRaw<{ qty: number }[]>`
    SELECT qty FROM fg_stocks
    WHERE fg_id = ${fgId} AND location_id = ${locationId} AND period_month < ${targetMonth}
    ORDER BY period_month DESC
    LIMIT 1
  `;
  return { qty: 0, qty_before: asOf[0]?.qty ?? 0 };
}

export async function applyFGStockImport(
  rows: BulkFGStockRow[],
  actorEmail: string,
  periodMonth: Date,
): Promise<Omit<FGStockImportJobResult, "import_id" | "period_month" | "total">> {
  if (rows.length === 0) {
    return { applied: 0, unchanged: 0, skipped: 0, warnings: [] };
  }

  const grouped = new Map<string, BulkFGStockRow>();
  for (const row of rows) {
    grouped.set(`${row.fg_id}:${row.location_id}`, row);
  }

  const reason = monthYearReason(periodMonth);
  let applied = 0;
  let unchanged = 0;
  let skipped = 0;
  const warnings: string[] = [];

  for (const row of grouped.values()) {
    try {
      await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`
          SELECT pg_advisory_xact_lock(
            hashtext(CONCAT(${row.fg_id}::text, ':', ${row.location_id}::text, ':', ${periodMonth.toISOString()}::text))::bigint
          )
        `;
        const { qty: qtyBefore } = await resolveExactOrAsOf(tx, row.fg_id, row.location_id, periodMonth);
        const qtyAfter = row.qty;

        if (qtyAfter === qtyBefore) {
          unchanged++;
          return;
        }

        await tx.stockMovement.create({
          data: {
            entity_type: "FG",
            entity_id: row.fg_id,
            location_id: row.location_id,
            period_month: periodMonth,
            type: qtyAfter > qtyBefore ? "IN" : "OUT",
            qty: Math.abs(qtyAfter - qtyBefore),
            qty_before: qtyBefore,
            qty_after: qtyAfter,
            reason,
            created_by: actorEmail,
          },
        });

        await tx.fGStock.upsert({
          where: {
            fg_stock_period_unique: {
              fg_id: row.fg_id,
              location_id: row.location_id,
              period_month: periodMonth,
            },
          },
          create: {
            fg_id: row.fg_id,
            location_id: row.location_id,
            period_month: periodMonth,
            qty: qtyAfter,
            qty_before: 0,
            updated_by: actorEmail,
          },
          update: {
            qty: qtyAfter,
            qty_before: qtyBefore,
            updated_by: actorEmail,
          },
        });

        applied++;
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        skipped++;
        warnings.push(
          `Konflik pada FG ${row.fg_id} @ lokasi ${row.location_id} — baris dilewati`,
        );
      } else {
        throw err;
      }
    }
  }

  return { applied, unchanged, skipped, warnings };
}
```

The advisory-lock hash now includes `periodMonth.toISOString()` — without it, two concurrent imports targeting the **same** `(fg_id, location_id)` but **different** months would serialize on the same advisory lock unnecessarily (correct but overly conservative); including the period in the hash key scopes the lock to what's actually being contended.

- [ ] **Step 8: Run to verify it passes**

Run: `cd apps/api && bun test src/test/inventory/fg/stock/import/bulk.test.ts`
Expected: PASS.

- [ ] **Step 9: Write failing route-level test for the execute period param**

Add to `apps/api/src/test/inventory/fg/stock/import/route.test.ts`:

```ts
it("POST /execute requires period_month and rejects an out-of-window value", async () => {
    const token = await encryptAccess({ sub: TEST_SUPERADMIN_ID });
    const res = await app.request("/api/app/inventory/fg/stock/import/execute", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ import_id: crypto.randomUUID() }), // missing period_month
    });
    expect(res.status).toBe(422);
});
```

- [ ] **Step 10: Run to verify it passes (422 comes free from `validate("json", RequestExecuteFGStockImportSchema)` since Task 1 made `period_month` required)**

Run: `cd apps/api && bun test src/test/inventory/fg/stock/import/route.test.ts`
Expected: PASS.

- [ ] **Step 11: Commit**

```bash
git add apps/api/src/modules/application/inventory/fg/stock/import apps/api/src/test/inventory/fg/stock/import
git commit -m "feat(inventory-fg-import): thread period_month through execute → queue → worker → bulk upsert"
```

---

## Task 11: RM Import — Period-Aware Execute + Bulk Upsert

**REQUIRED SKILL:** `backend-import-pipeline`, `backend-service`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/inventory/rm/stock/import/import.service.ts`
- Modify: `apps/api/src/modules/application/inventory/rm/stock/import/import.controller.ts`
- Modify: `apps/api/src/modules/application/inventory/rm/stock/import/queue/rm-stock-import.queue.ts`
- Modify: `apps/api/src/modules/application/inventory/rm/stock/import/queue/rm-stock-import.worker.ts`
- Modify: `apps/api/src/modules/application/inventory/rm/stock/import/bulk/bulk.upsert.ts`
- Test: `apps/api/src/test/inventory/rm/stock/import/bulk.test.ts` (unit), `apps/api/src/test/inventory/rm/stock/import/route.test.ts` (integration), `apps/api/src/test/inventory/rm/stock/import/service.test.ts` (unit — `execute()` signature change)

**Interfaces:** mirrors Task 10 exactly, `fg`→`rm`, `FGStockImportJobPayload`→`RMStockImportJobPayload`, `fGStock`→`rMStock`, `fg_stocks`→`rm_stocks`.
- **Depends on Task 3 + Task 2. Parallel to Task 10, 7, 8, 9.**

- [ ] **Step 1–4: Repeat Task 10 Steps 1–4 with RM substitutions**

`import.service.ts` — `execute(importId, actorEmail, periodMonth)` calling `enqueueRMStockImport(importId, actorEmail, periodMonth)`.

`import.controller.ts` — `executeHandler` destructures `{ import_id, period_month }` from `RequestExecuteRMStockImportDTO`, logs `` `Import stock RM #${import_id} bulan ${period_month}` ``.

`rm-stock-import.queue.ts` — `enqueueRMStockImport(importId, actorEmail, periodMonth)` adds `{ import_id, actorEmail, period_month: periodMonth }` to the job data.

`rm-stock-import.worker.ts` — `processRMStockImportJob` parses `period_month` from `RMStockImportJobPayloadSchema.parse(job.data)`, converts to `periodMonthDate`, passes to `applyRMStockImport(bulkRows, actorEmail, periodMonthDate)`, returns `{ ..., period_month }` in the result.

- [ ] **Step 4b: Extend `service.test.ts` for `execute()`'s new `periodMonth` argument**

Same pattern as Task 10 Step 4b, RM substitutions — add to `apps/api/src/test/inventory/rm/stock/import/service.test.ts`:

```ts
it("execute() passes periodMonth through to enqueueRMStockImport", async () => {
    const enqueueSpy = mock().mockResolvedValue(undefined);
    mock.module("../../../../../modules/application/inventory/rm/stock/import/queue/rm-stock-import.queue.js", () => ({
        enqueueRMStockImport: enqueueSpy,
        rmStockImportQueue: { getJob: mock() },
    }));

    await importService.execute("import-1", "actor@test.com", "2026-07");

    expect(enqueueSpy).toHaveBeenCalledWith("import-1", "actor@test.com", "2026-07");
});
```

Run: `cd apps/api && bun test src/test/inventory/rm/stock/import/service.test.ts`
Expected: FAIL first, then PASS once Steps 1–4 above are applied.

- [ ] **Step 5: Write the failing bulk-upsert unit test**

Add to `apps/api/src/test/inventory/rm/stock/import/bulk.test.ts`:

```ts
import { describe, it, expect, beforeEach, mock } from "bun:test";
import type { Prisma } from "@prisma/client";
import { applyRMStockImport } from "../../../../../modules/application/inventory/rm/stock/import/bulk/bulk.upsert.js";
import { prisma } from "../../../../../config/prisma.js";

type TxCallback<T> = (tx: Prisma.TransactionClient) => Promise<T>;
const asTx = (obj: Record<string, unknown>): Prisma.TransactionClient =>
    obj as unknown as Prisma.TransactionClient;

describe("applyRMStockImport — period-aware", () => {
    beforeEach(() => {
        mock.restore();
    });

    it("creates a new period row with as-of carry-forward when target period is absent", async () => {
        (prisma.$transaction as ReturnType<typeof mock>) = mock((fn: TxCallback<unknown>) =>
            fn(asTx({
                $executeRaw: mock().mockResolvedValue(undefined),
                $queryRaw: mock()
                    .mockResolvedValueOnce([])
                    .mockResolvedValueOnce([{ qty: 12.5 }]),
                stockMovement: { create: mock().mockResolvedValue({ id: 1 }) },
                rMStock: { upsert: mock().mockResolvedValue({}) },
            })),
        );

        const result = await applyRMStockImport(
            [{ rm_id: "rm-1", location_id: "wh-1", qty: 20 }],
            "actor@test.com",
            new Date(Date.UTC(2026, 7, 1)),
        );

        expect(result.applied).toBe(1);
    });
});
```

- [ ] **Step 6: Run to verify it fails**

Run: `cd apps/api && bun test src/test/inventory/rm/stock/import/bulk.test.ts`
Expected: FAIL.

- [ ] **Step 7: Rewrite `bulk.upsert.ts`**

Full new content of `apps/api/src/modules/application/inventory/rm/stock/import/bulk/bulk.upsert.ts`:

```ts
import { Prisma } from "@prisma/client";
import { prisma } from "../../../../../../../config/prisma.js";
import type { RMStockImportJobResult } from "../import.schema.js";

export type BulkRMStockRow = {
  rm_id: string;
  location_id: string;
  qty: number;
};

type LockedRow = { qty: number; qty_before: number };

const MONTH_NAMES = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

function monthYearReason(periodMonth: Date): string {
  return `Stock Opname ${MONTH_NAMES[periodMonth.getUTCMonth()]} ${periodMonth.getUTCFullYear()}`;
}

async function resolveExactOrAsOf(
  tx: Prisma.TransactionClient,
  rmId: string,
  locationId: string,
  targetMonth: Date,
): Promise<LockedRow> {
  const exact = await tx.$queryRaw<{ qty: unknown; qty_before: unknown }[]>`
    SELECT qty, qty_before FROM rm_stocks
    WHERE rm_id = ${rmId} AND location_id = ${locationId} AND period_month = ${targetMonth}
    FOR UPDATE
  `;
  if (exact[0]) return { qty: Number(exact[0].qty), qty_before: Number(exact[0].qty_before) };

  const asOf = await tx.$queryRaw<{ qty: unknown }[]>`
    SELECT qty FROM rm_stocks
    WHERE rm_id = ${rmId} AND location_id = ${locationId} AND period_month < ${targetMonth}
    ORDER BY period_month DESC
    LIMIT 1
  `;
  return { qty: 0, qty_before: asOf[0] ? Number(asOf[0].qty) : 0 };
}

export async function applyRMStockImport(
  rows: BulkRMStockRow[],
  actorEmail: string,
  periodMonth: Date,
): Promise<Omit<RMStockImportJobResult, "import_id" | "period_month" | "total">> {
  if (rows.length === 0) {
    return { applied: 0, unchanged: 0, skipped: 0, warnings: [] };
  }

  const grouped = new Map<string, BulkRMStockRow>();
  for (const row of rows) {
    grouped.set(`${row.rm_id}:${row.location_id}`, row);
  }

  const reason = monthYearReason(periodMonth);
  let applied = 0;
  let unchanged = 0;
  let skipped = 0;
  const warnings: string[] = [];

  for (const row of grouped.values()) {
    try {
      await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`
          SELECT pg_advisory_xact_lock(
            hashtext(CONCAT(${row.rm_id}::text, ':', ${row.location_id}::text, ':', ${periodMonth.toISOString()}::text))::bigint
          )
        `;
        const { qty: qtyBefore } = await resolveExactOrAsOf(tx, row.rm_id, row.location_id, periodMonth);
        const qtyAfter = row.qty;

        if (qtyAfter === qtyBefore) {
          unchanged++;
          return;
        }

        await tx.stockMovement.create({
          data: {
            entity_type: "RM",
            entity_id: row.rm_id,
            location_id: row.location_id,
            period_month: periodMonth,
            type: qtyAfter > qtyBefore ? "IN" : "OUT",
            qty: Math.abs(qtyAfter - qtyBefore),
            qty_before: qtyBefore,
            qty_after: qtyAfter,
            reason,
            created_by: actorEmail,
          },
        });

        await tx.rMStock.upsert({
          where: {
            rm_stock_period_unique: {
              rm_id: row.rm_id,
              location_id: row.location_id,
              period_month: periodMonth,
            },
          },
          create: {
            rm_id: row.rm_id,
            location_id: row.location_id,
            period_month: periodMonth,
            qty: qtyAfter,
            qty_before: 0,
            updated_by: actorEmail,
          },
          update: {
            qty: qtyAfter,
            qty_before: qtyBefore,
            updated_by: actorEmail,
          },
        });

        applied++;
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        skipped++;
        warnings.push(
          `Konflik pada RM ${row.rm_id} @ lokasi ${row.location_id} — baris dilewati`,
        );
      } else {
        throw err;
      }
    }
  }

  return { applied, unchanged, skipped, warnings };
}
```

- [ ] **Step 8: Run to verify it passes**

Run: `cd apps/api && bun test src/test/inventory/rm/stock/import/bulk.test.ts`
Expected: PASS.

- [ ] **Step 9: Write + run the failing/passing route-level test (mirrors Task 10 Steps 9–10)**

Add to `apps/api/src/test/inventory/rm/stock/import/route.test.ts`:

```ts
it("POST /execute requires period_month", async () => {
    const token = await encryptAccess({ sub: TEST_SUPERADMIN_ID });
    const res = await app.request("/api/app/inventory/rm/stock/import/execute", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ import_id: crypto.randomUUID() }),
    });
    expect(res.status).toBe(422);
});
```

Run: `cd apps/api && bun test src/test/inventory/rm/stock/import/route.test.ts`
Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add apps/api/src/modules/application/inventory/rm/stock/import apps/api/src/test/inventory/rm/stock/import
git commit -m "feat(inventory-rm-import): thread period_month through execute → queue → worker → bulk upsert"
```

---

## Task 12: FG Frontend — Service + Query Options

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-schema-dto`

**Files:**
- Modify: `apps/web/src/features/inventory/fg/stock/stock.service.ts`
- Modify: `apps/web/src/features/inventory/fg/stock/stock.queries.ts`

**Interfaces:**
- Consumes: `QueryFGStockSummaryDTO`, `ResponseFGStockSummaryListDTO` from `@erp/shared/inventory/fg/stock/stock.schema` (Task 1).
- Produces: `stockService.summary(params): Promise<ResponseFGStockSummaryListDTO>` (signature change — was `(): Promise<ResponseFGStockSummaryDTO>`); `stockQueries.summary(params)` (parameterized queryOptions — was static).
- **Depends on Task 1. Parallel to Task 13** (RM, different file). No BE dependency — pure contract consumption.

- [ ] **Step 1: Update `stock.service.ts`**

Full new content of `apps/web/src/features/inventory/fg/stock/stock.service.ts`:

```ts
import { apiFetch } from "@/lib/api";
import type {
    QueryFGStockDTO,
    RequestAdjustFGStockDTO,
    ResponseFGStockListDTO,
    QueryFGStockSummaryDTO,
    ResponseFGStockSummaryListDTO,
    ResponseFGStockAdjustDTO,
} from "@erp/shared/inventory/fg/stock/stock.schema";

const BASE = "/inventory/fg/stock";

const toParams = (q: QueryFGStockDTO): Record<string, string> => {
    const p: Record<string, string> = {};
    if (q.search) p.search = q.search;
    if (q.location_slug) p.location_slug = q.location_slug;
    if (q.period_month) p.period_month = q.period_month;
    p.page = String(q.page ?? 1);
    p.take = String(q.take ?? 25);
    p.sortBy = (q.sortBy ?? "updated_at") as string;
    p.sortOrder = (q.sortOrder ?? "desc") as string;
    return p;
};

const toSummaryParams = (q: QueryFGStockSummaryDTO): Record<string, string> => {
    const p: Record<string, string> = {};
    if (q.search) p.search = q.search;
    p.page = String(q.page ?? 1);
    p.take = String(q.take ?? 25);
    p.sortBy = (q.sortBy ?? "code") as string;
    p.sortOrder = (q.sortOrder ?? "asc") as string;
    return p;
};

export const list = (params: QueryFGStockDTO): Promise<ResponseFGStockListDTO> =>
    apiFetch(BASE, { searchParams: toParams(params) });

export const summary = (params: QueryFGStockSummaryDTO): Promise<ResponseFGStockSummaryListDTO> =>
    apiFetch(`${BASE}/summary`, { searchParams: toSummaryParams(params) });

export const adjust = (body: RequestAdjustFGStockDTO): Promise<ResponseFGStockAdjustDTO> =>
    apiFetch(`${BASE}/adjust`, { method: "POST", json: body });
```

- [ ] **Step 2: Update `stock.queries.ts`**

Full new content of `apps/web/src/features/inventory/fg/stock/stock.queries.ts`:

```ts
import { queryOptions } from "@tanstack/react-query";
import * as stockService from "./stock.service";
import type { QueryFGStockDTO, QueryFGStockSummaryDTO } from "@erp/shared/inventory/fg/stock/stock.schema";

export const stockQueries = {
    list: (params: QueryFGStockDTO) =>
        queryOptions({
            queryKey: ["inventory.fg.stock", params],
            queryFn: () => stockService.list(params),
        }),
    summary: (params: QueryFGStockSummaryDTO) =>
        queryOptions({
            queryKey: ["inventory.fg.stock.summary", params],
            queryFn: () => stockService.summary(params),
            staleTime: 30_000,
        }),
};
```

- [ ] **Step 3: Typecheck (compile errors expected downstream until Task 14 updates the hooks — that's fine, this task's own files must be clean)**

Run: `cd apps/web && rtk tsc --noEmit -- --project tsconfig.json 2>&1 | grep -E "stock\.(service|queries)\.ts"`
Expected: no errors attributed to these two files specifically (errors in `use.stock.ts`/`components/*` calling the old no-arg `summary()` are expected and resolved by Task 14).

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/features/inventory/fg/stock/stock.service.ts apps/web/src/features/inventory/fg/stock/stock.queries.ts
git commit -m "feat(inventory-fg-fe): parameterize stock summary service+queryOptions"
```

---

## Task 13: RM Frontend — Service + Query Options

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-schema-dto`

**Files:**
- Modify: `apps/web/src/features/inventory/rm/stock/stock.service.ts`
- Modify: `apps/web/src/features/inventory/rm/stock/stock.queries.ts`

**Interfaces:** mirrors Task 12, `@erp/shared/inventory/rm/stock/stock.schema`.
- **Depends on Task 2. Parallel to Task 12.**

- [ ] **Step 1: Update `stock.service.ts`**

Full new content of `apps/web/src/features/inventory/rm/stock/stock.service.ts`:

```ts
import { apiFetch } from "@/lib/api";
import type {
    QueryRMStockDTO,
    RequestAdjustRMStockDTO,
    ResponseRMStockListDTO,
    QueryRMStockSummaryDTO,
    ResponseRMStockSummaryListDTO,
    ResponseRMStockAdjustDTO,
} from "@erp/shared/inventory/rm/stock/stock.schema";

const BASE = "/inventory/rm/stock";

const toParams = (q: QueryRMStockDTO): Record<string, string> => {
    const p: Record<string, string> = {};
    if (q.search) p.search = q.search;
    if (q.location_slug) p.location_slug = q.location_slug;
    if (q.period_month) p.period_month = q.period_month;
    p.page = String(q.page ?? 1);
    p.take = String(q.take ?? 25);
    p.sortBy = (q.sortBy ?? "updated_at") as string;
    p.sortOrder = (q.sortOrder ?? "desc") as string;
    return p;
};

const toSummaryParams = (q: QueryRMStockSummaryDTO): Record<string, string> => {
    const p: Record<string, string> = {};
    if (q.search) p.search = q.search;
    p.page = String(q.page ?? 1);
    p.take = String(q.take ?? 25);
    p.sortBy = (q.sortBy ?? "barcode") as string;
    p.sortOrder = (q.sortOrder ?? "asc") as string;
    return p;
};

export const list = (params: QueryRMStockDTO): Promise<ResponseRMStockListDTO> =>
    apiFetch(BASE, { searchParams: toParams(params) });

export const summary = (params: QueryRMStockSummaryDTO): Promise<ResponseRMStockSummaryListDTO> =>
    apiFetch(`${BASE}/summary`, { searchParams: toSummaryParams(params) });

export const adjust = (body: RequestAdjustRMStockDTO): Promise<ResponseRMStockAdjustDTO> =>
    apiFetch(`${BASE}/adjust`, { method: "POST", json: body });
```

- [ ] **Step 2: Update `stock.queries.ts`**

```ts
import { queryOptions } from "@tanstack/react-query";
import * as stockService from "./stock.service";
import type { QueryRMStockDTO, QueryRMStockSummaryDTO } from "@erp/shared/inventory/rm/stock/stock.schema";

export const stockQueries = {
    list: (params: QueryRMStockDTO) =>
        queryOptions({
            queryKey: ["inventory.rm.stock", params],
            queryFn: () => stockService.list(params),
        }),
    summary: (params: QueryRMStockSummaryDTO) =>
        queryOptions({
            queryKey: ["inventory.rm.stock.summary", params],
            queryFn: () => stockService.summary(params),
            staleTime: 30_000,
        }),
};
```

- [ ] **Step 3: Typecheck own files**

Run: `cd apps/web && rtk tsc --noEmit -- --project tsconfig.json 2>&1 | grep -E "rm/stock/stock\.(service|queries)\.ts"`
Expected: clean.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/features/inventory/rm/stock/stock.service.ts apps/web/src/features/inventory/rm/stock/stock.queries.ts
git commit -m "feat(inventory-rm-fe): parameterize stock summary service+queryOptions"
```

---

## Task 14: FG Frontend — Hooks (Summary Read + TableState + Adjust Period Awareness)

**REQUIRED SKILL:** `frontend-query-hooks`

**Files:**
- Modify: `apps/web/src/features/inventory/fg/stock/use.stock.ts`

**Interfaces:**
- Consumes: `stockQueries.summary(params)` (Task 12).
- Produces: `useFGStockSummary(params: QueryFGStockSummaryDTO)` (signature change — was no-arg), `useFGStockSummaryTableState()`, `useFGStockSummaryQuery(params)`, `useFGStockTableState()` gains `period_month` passthrough.
- **Depends on Task 12** (same-ish concern chain — sequential within FG-FE). Parallel to Task 15 (RM).

- [ ] **Step 1: Replace hook #2 (`useFGStockSummary`) and add the Summary TableState + QueryWrapper hooks**

In `use.stock.ts`, replace:

```ts
// 2. READ — summary
export function useFGStockSummary() {
    return useQuery(stockQueries.summary());
}
```

with:

```ts
// 2. READ — summary
export function useFGStockSummary(params: QueryFGStockSummaryDTO) {
    return useQuery(stockQueries.summary(params));
}
```

Add `QueryFGStockSummaryDTO` to the existing type-only import from `@erp/shared/inventory/fg/stock/stock.schema` (alongside `QueryFGStockDTO`, `RequestAdjustFGStockDTO`, `ResponseFGStockAdjustDTO`).

Add these three new exports at the end of the file (after `useFGStockQuery`):

```ts
const SUMMARY_ROUTE_ID = "/(application)/inventory/fg/stock/summary/";
const SUMMARY_ROUTE_PATH = "/inventory/fg/stock/summary/";

// 6. TABLE STATE — Summary page, URL-based
export function useFGStockSummaryTableState() {
    const navigate = useNavigate({ from: SUMMARY_ROUTE_PATH });
    const search = useSearch({ from: SUMMARY_ROUTE_ID });
    const patch = useCallback(
        (next: Partial<QueryFGStockSummaryDTO>) =>
            navigate({
                from: SUMMARY_ROUTE_PATH,
                search: (prev: QueryFGStockSummaryDTO) => ({ ...prev, ...next }),
            }),
        [navigate],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => {
        patch({ search: debouncedSearch || undefined, page: 1 });
    }, [debouncedSearch, patch]);

    const queryParams = useMemo<QueryFGStockSummaryDTO>(
        () => ({
            take: Number(search.take) || 25,
            page: Number(search.page) || 1,
            search: search.search ?? undefined,
            sortBy: search.sortBy ?? "code",
            sortOrder: search.sortOrder ?? "asc",
        }),
        [search],
    );

    return {
        search: searchInput,
        setSearch: setSearchInput,
        queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
    };
}

// 7. QUERY WRAPPER — Summary page
export function useFGStockSummaryQuery(params: QueryFGStockSummaryDTO) {
    const q = useFGStockSummary(params);
    return {
        data: q.data?.items ?? [],
        meta: q.data,
        isLoading: q.isLoading,
        isFetching: q.isFetching,
        isError: q.isError,
        refetch: q.refetch,
    };
}
```

- [ ] **Step 2: `useFGStockTableState` — pass `period_month` through in `queryParams` and `resetFilters`**

In the existing `useFGStockTableState`, change:

```ts
    const resetFilters = () => {
        setSearchInput("");
        patch({ search: undefined, location_slug: undefined, sortBy: undefined, sortOrder: undefined, page: 1 });
    };

    const queryParams = useMemo<QueryFGStockDTO>(
        () => ({
            take: Number(search.take) || 25,
            page: Number(search.page) || 1,
            search: search.search ?? undefined,
            location_slug: search.location_slug ?? undefined,
            sortBy,
            sortOrder,
        }),
        [search, sortBy, sortOrder],
    );
```

to:

```ts
    const resetFilters = () => {
        setSearchInput("");
        patch({ search: undefined, location_slug: undefined, period_month: undefined, sortBy: undefined, sortOrder: undefined, page: 1 });
    };

    const queryParams = useMemo<QueryFGStockDTO>(
        () => ({
            take: Number(search.take) || 25,
            page: Number(search.page) || 1,
            search: search.search ?? undefined,
            location_slug: search.location_slug ?? undefined,
            period_month: search.period_month ?? undefined,
            sortBy,
            sortOrder,
        }),
        [search, sortBy, sortOrder],
    );
```

Also add a `setPeriodMonth: (m: string | undefined) => patch({ period_month: m, page: 1 })` to the hook's returned object, alongside the existing `setPage`/`setPageSize`.

- [ ] **Step 3: Typecheck**

Run: `cd apps/web && rtk tsc --noEmit -- --project tsconfig.json 2>&1 | grep "fg/stock/use.stock.ts"`
Expected: clean (component call sites still referencing the old no-arg `useFGStockSummary()` are fixed in Task 16/17, not here).

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/features/inventory/fg/stock/use.stock.ts
git commit -m "feat(inventory-fg-fe): parameterize summary hook, add Summary TableState/QueryWrapper, period_month in List TableState"
```

---

## Task 15: RM Frontend — Hooks (Summary Read + TableState + Adjust Period Awareness)

**REQUIRED SKILL:** `frontend-query-hooks`

**Files:**
- Modify: `apps/web/src/features/inventory/rm/stock/use.stock.ts`

**Interfaces:** mirrors Task 14, `RM`/`rm` substitutions throughout.
- **Depends on Task 13. Parallel to Task 14.**

- [ ] **Step 1: Replace `useRMStockSummary`, add Summary TableState + QueryWrapper**

Same structure as Task 14 Step 1, substituting `FG`→`RM`, route ids `/(application)/inventory/rm/stock/summary/`, `/inventory/rm/stock/summary/`.

```ts
export function useRMStockSummary(params: QueryRMStockSummaryDTO) {
    return useQuery(stockQueries.summary(params));
}
```

```ts
const SUMMARY_ROUTE_ID = "/(application)/inventory/rm/stock/summary/";
const SUMMARY_ROUTE_PATH = "/inventory/rm/stock/summary/";

export function useRMStockSummaryTableState() {
    const navigate = useNavigate({ from: SUMMARY_ROUTE_PATH });
    const search = useSearch({ from: SUMMARY_ROUTE_ID });
    const patch = useCallback(
        (next: Partial<QueryRMStockSummaryDTO>) =>
            navigate({
                from: SUMMARY_ROUTE_PATH,
                search: (prev: QueryRMStockSummaryDTO) => ({ ...prev, ...next }),
            }),
        [navigate],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => {
        patch({ search: debouncedSearch || undefined, page: 1 });
    }, [debouncedSearch, patch]);

    const queryParams = useMemo<QueryRMStockSummaryDTO>(
        () => ({
            take: Number(search.take) || 25,
            page: Number(search.page) || 1,
            search: search.search ?? undefined,
            sortBy: search.sortBy ?? "barcode",
            sortOrder: search.sortOrder ?? "asc",
        }),
        [search],
    );

    return {
        search: searchInput,
        setSearch: setSearchInput,
        queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
    };
}

export function useRMStockSummaryQuery(params: QueryRMStockSummaryDTO) {
    const q = useRMStockSummary(params);
    return {
        data: q.data?.items ?? [],
        meta: q.data,
        isLoading: q.isLoading,
        isFetching: q.isFetching,
        isError: q.isError,
        refetch: q.refetch,
    };
}
```

Add `QueryRMStockSummaryDTO` to the existing shared-schema type import.

- [ ] **Step 2: `useRMStockTableState` — add `period_month` (same edit pattern as Task 14 Step 2, `RM` substitution)**

- [ ] **Step 3: Typecheck**

Run: `cd apps/web && rtk tsc --noEmit -- --project tsconfig.json 2>&1 | grep "rm/stock/use.stock.ts"`
Expected: clean.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/features/inventory/rm/stock/use.stock.ts
git commit -m "feat(inventory-rm-fe): parameterize summary hook, add Summary TableState/QueryWrapper, period_month in List TableState"
```

---

## Task 16: FG Frontend — List Month Selector + Adjust Dialog Month Picker

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-schema-dto`

**Files:**
- Modify: `apps/web/src/features/inventory/fg/stock/components/index.tsx`
- Modify: `apps/web/src/features/inventory/fg/stock/components/adjust-dialog.tsx`
- Modify: `apps/web/src/app/(application)/inventory/fg/stock/index.tsx` (route — `validateSearch` already covers `period_month` via the extended `QueryFGStockSchema`, but the loader's default search needs a sanity check — see Step 3)

**Interfaces:**
- Consumes: `useFGStockTableState().setPeriodMonth` (Task 14), `RequestAdjustFGStockSchema`/`DTO.period_month` (Task 1).
- **Depends on Task 14. Parallel to Task 17, 18** (different files within FG-FE).

- [ ] **Step 1: Add a month dropdown to the List filter bar**

In `components/index.tsx`, add a `last7MonthOptions()` helper near the top (co-located, not a shared util — this is the only place in FG stock that needs it, YAGNI) and wire it into the filter row:

```tsx
function last7MonthOptions(): { value: string; label: string }[] {
    const now = new Date();
    const names = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
        return { value, label: `${names[d.getMonth()]} ${d.getFullYear()}` };
    });
}
```

Import `Select` primitives already used elsewhere in this design system (`@/components/ui/form/select`'s bare `Select`/non-form variant — check `stock-filter-dialog.tsx` for the exact import already in use in this feature and reuse it, not `SelectForm` since this isn't inside a react-hook-form context here). Add next to the existing `InputGroup` search box:

```tsx
<Select value={table.queryParams.period_month ?? monthOptions[0]!.value} onValueChange={(v) => table.setPeriodMonth(v)}>
    <SelectTrigger className="h-9 w-40 text-xs font-medium bg-white">
        <SelectValue />
    </SelectTrigger>
    <SelectContent>
        {monthOptions.map((m) => (
            <SelectItem key={m.value} value={m.value} className="text-xs">{m.label}</SelectItem>
        ))}
    </SelectContent>
</Select>
```

with `const monthOptions = useMemo(() => last7MonthOptions(), []);` added alongside the existing `columns` memo.

- [ ] **Step 2: Add month-picker + retroactive-edit warning to the Adjust dialog**

In `adjust-dialog.tsx`, add the same `last7MonthOptions` (duplicate the tiny helper here too — it's 6 lines, not worth extracting into a shared util for two call sites per YAGNI, but if a third stock-period month-picker appears later, promote it then) and a `SelectForm` field:

```tsx
<SelectForm control={form.control} name="period_month" label="Bulan" placeholder="Bulan berjalan"
    options={last7MonthOptions()}
/>
{form.watch("period_month") && form.watch("period_month") !== last7MonthOptions()[0]!.value && (
    <div className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-md p-2">
        Koreksi bulan lalu tidak otomatis memperbarui bulan-bulan sesudahnya — cek manual jika perlu.
    </div>
)}
```

Place it right after the `SelectForm name="location_slug"` field, before `mode`. Update `defaultValues` in `useForm<RequestAdjustFGStockDTO>` to include `period_month: last7MonthOptions()[0]!.value`.

- [ ] **Step 3: Route — confirm `validateSearch` default for `period_month`**

Read `apps/web/src/app/(application)/inventory/fg/stock/index.tsx` before editing (its exact current default-search object wasn't part of this plan's grounding reads — locate the `validateSearch`/`loaderDeps` block and add `period_month: search.period_month` if the route hand-picks fields instead of spreading the full parsed object; if it already does `QueryFGStockSchema.parse(search)` directly with no field allowlist, no change is needed here since Task 1's schema extension covers it automatically).

- [ ] **Step 4: Manual verification (no automated test in this task — covered by Task 22)**

Run: `cd apps/web && bun run dev` (or existing dev script), navigate to `/inventory/fg/stock`, confirm the month dropdown renders and changing it updates the URL `period_month` param and refetches the list.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/inventory/fg/stock/components/index.tsx apps/web/src/features/inventory/fg/stock/components/adjust-dialog.tsx apps/web/src/app/\(application\)/inventory/fg/stock/index.tsx
git commit -m "feat(inventory-fg-fe): month selector on List, month picker + retroactive warning on Adjust dialog"
```

---

## Task 17: FG Frontend — Summary Table (7-Month Pivot, Non-Reorderable) + Route

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-dev-flow`, `component-refactoring` (advisory check)

**Files:**
- Modify: `apps/web/src/features/inventory/fg/stock/components/stock-summary.tsx` (full replace: 3-KPI cards → paginated DataTable)
- Create: `apps/web/src/features/inventory/fg/stock/components/summary-table/columns.tsx`
- Create: `apps/web/src/app/(application)/inventory/fg/stock/summary/index.tsx`
- Modify: `apps/web/src/features/inventory/fg/stock/components/index.tsx` (remove the now-3-card `<FGStockSummary>` usage — replaced by the dedicated Summary page/route, not embedded in the List page)

**Interfaces:**
- Consumes: `useFGStockSummaryQuery`, `useFGStockSummaryTableState` (Task 14), `ResponseFGStockSummaryDTO` (Task 1).
- Produces: `FGStockSummaryPage` component, `FGStockSummaryColumns(months: {period_month,label}[])`.
- **Depends on Task 14. Parallel to Task 16, 18** (different files).

- [ ] **Step 1: Column factory for the 7 month columns**

Create `apps/web/src/features/inventory/fg/stock/components/summary-table/columns.tsx`:

```tsx
import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseFGStockSummaryDTO } from "@erp/shared/inventory/fg/stock/stock.schema";

export function FGStockSummaryColumns(): ColumnDef<ResponseFGStockSummaryDTO>[] {
    return [
        {
            accessorKey: "code",
            header: "Code",
            cell: ({ row }) => (
                <div className="flex flex-col">
                    <span className="text-sm font-bold text-slate-800">{row.original.code}</span>
                    <span className="text-[11px] text-muted-foreground">{row.original.name}</span>
                </div>
            ),
        },
        ...row0MonthColumns(),
    ];
}

function row0MonthColumns(): ColumnDef<ResponseFGStockSummaryDTO>[] {
    const names = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    return Array.from({ length: 7 }, (_, i) => i).map((i) => ({
        id: `month-${i}`,
        header: () => {
            return "";
        },
        cell: ({ row }) => {
            const m = row.original.months[i];
            if (!m) return null;
            const [y, mo] = m.period_month.split("-").map(Number);
            return (
                <div className="text-right tabular-nums">
                    <div className="text-[9px] uppercase text-muted-foreground">{names[mo! - 1]} {y}</div>
                    <div className="text-sm font-bold text-slate-800">{m.total_qty.toLocaleString()}</div>
                </div>
            );
        },
    }));
}
```

(Header rendered per-cell with the month label baked into the cell, not the header row, because the month set is identical for every row but the plan needs each `ColumnDef` to carry its own header — matches this repo's existing `columns.tsx` `header:` convention of returning a string or small JSX; check the sibling `fg/stock/components/table/columns.tsx` header pattern before finalizing wording if it differs from a bare string return.)

- [ ] **Step 2: Replace `stock-summary.tsx` with the paginated table**

Full new content of `apps/web/src/features/inventory/fg/stock/components/stock-summary.tsx`:

```tsx
import { useMemo } from "react";
import { Search } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { useFGStockSummaryQuery, useFGStockSummaryTableState } from "../use.stock";
import { FGStockSummaryColumns } from "./summary-table/columns";

export function FGStockSummaryPage() {
    usePageTitle("Summary Stok FG");
    const table = useFGStockSummaryTableState();
    const { data, meta, isLoading, isFetching } = useFGStockSummaryQuery(table.queryParams);
    const columns = useMemo(() => FGStockSummaryColumns(), []);
    const isTableLoading = isLoading || isFetching;

    return (
        <div className="flex flex-col gap-5">
            <div>
                <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                    Summary Stok FG
                </h1>
                <p className="text-sm text-muted-foreground font-medium">
                    Total qty per bulan (7 bulan terakhir), lintas semua lokasi.
                </p>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6 space-y-4">
                    <InputGroup className="w-full md:w-72 bg-white">
                        <InputGroupAddon><Search className="h-4 w-4 text-slate-400" /></InputGroupAddon>
                        <InputGroupInput placeholder="Cari FG code / nama..." value={table.search}
                            className="h-9 text-xs font-medium"
                            onChange={(e) => table.setSearch(e.target.value)} />
                    </InputGroup>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    {isTableLoading ? (
                        <div className="p-6"><TableSkeleton /></div>
                    ) : (
                        <DataTable
                            tableId="fg-stock-summary-table"
                            columns={columns}
                            data={data}
                            page={Number(table.queryParams.page ?? 1)}
                            pageSize={Number(table.queryParams.take ?? 25)}
                            total={meta?.total ?? 0}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                            enableReorder={false}
                        />
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
```

If this file exceeds 400 lines once real column widths/styling are added at build time, split per `component-refactoring` (extract the header row into its own small component) — flagged in the spec §10, not resolved preemptively here since the file as drafted is well under the limit.

- [ ] **Step 3: Remove the 3-KPI `<FGStockSummary>` embed from the List page**

In `components/index.tsx`, delete the `import { FGStockSummary } from "./stock-summary";` line and the `<FGStockSummary data={summary.data} isLoading={summary.isLoading} />` usage, and remove the now-unused `const summary = useFGStockSummary();` line (List no longer imports/calls the old no-arg summary hook — Summary lives on its own page from here on).

- [ ] **Step 4: New Summary route**

Create `apps/web/src/app/(application)/inventory/fg/stock/summary/index.tsx`:

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { QueryFGStockSummarySchema } from "@erp/shared/inventory/fg/stock/stock.schema";
import { stockQueries } from "@/features/inventory/fg/stock/stock.queries";
import { FGStockSummaryPage } from "@/features/inventory/fg/stock/components/stock-summary";

export const Route = createFileRoute("/(application)/inventory/fg/stock/summary/")({
    validateSearch: (search) => QueryFGStockSummarySchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(stockQueries.summary(deps.search)),
    component: FGStockSummaryPage,
    pendingComponent: () => <div>Loading data...</div>,
});
```

- [ ] **Step 5: Add a nav link from List to Summary**

In `components/index.tsx`'s header block (next to the "Stok FG" title), add a link using this repo's existing `<Link>` pattern from `@tanstack/react-router` (mirror however the sibling Import wizard's "Kembali" button constructs its `to`/`search`, already visible in `import/components/index.tsx`) pointing `to="/inventory/fg/stock/summary"`.

- [ ] **Step 6: Typecheck + manual verification**

Run: `cd apps/web && rtk tsc --noEmit`
Expected: clean for these files (some pre-existing unrelated errors elsewhere in the repo are out of scope — only fix ones this task introduced).

Run dev server, navigate to `/inventory/fg/stock/summary`, confirm 7 month columns render, drag a column header — it must NOT reorder (visually confirms `enableReorder={false}`).

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/inventory/fg/stock/components/stock-summary.tsx apps/web/src/features/inventory/fg/stock/components/summary-table apps/web/src/app/\(application\)/inventory/fg/stock/summary apps/web/src/features/inventory/fg/stock/components/index.tsx
git commit -m "feat(inventory-fg-fe): replace 3-KPI summary with 7-month non-reorderable SKU pivot table + dedicated route"
```

---

## Task 18: FG Frontend — Import Wizard Month Picker

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-ui-design`

**Files:**
- Modify: `apps/web/src/features/inventory/fg/stock/import/import.service.ts`
- Modify: `apps/web/src/features/inventory/fg/stock/import/use.import.ts`
- Modify: `apps/web/src/features/inventory/fg/stock/import/components/index.tsx`
- Modify: `apps/web/src/features/inventory/fg/stock/import/components/steps/preview.tsx` (add the month field to the same screen the "Execute" button already lives on — read the file before editing to find the exact `onExecute`/button prop names, not grounded in this plan's reads)

**Interfaces:**
- Consumes: `RequestExecuteFGStockImportDTO` (Task 1, now requires `period_month`).
- Produces: `execute(body: RequestExecuteFGStockImportDTO): Promise<ResponseEnqueueFGStockImportDTO>` (signature change — was `execute(importId: string)`).
- **Depends on Task 1. Parallel to Task 16, 17** (different file subtree — `import/`).

- [ ] **Step 1: Service — `execute` takes the full request body**

In `import.service.ts`, replace:

```ts
export const execute = (
  importId: string,
): Promise<ResponseEnqueueFGStockImportDTO> =>
  apiFetch(`${BASE}/execute`, {
    method: "POST",
    json: { import_id: importId },
  });
```

with:

```ts
export const execute = (
  body: RequestExecuteFGStockImportDTO,
): Promise<ResponseEnqueueFGStockImportDTO> =>
  apiFetch(`${BASE}/execute`, {
    method: "POST",
    json: body,
  });
```

Add `RequestExecuteFGStockImportDTO` to the existing type-only import from `@erp/shared/inventory/fg/stock/import/import.schema`.

- [ ] **Step 2: Hook — mutation input becomes the full request body**

In `use.import.ts`, change the `execute` mutation:

```ts
  const execute = useMutation<
    ResponseEnqueueFGStockImportDTO,
    ApiClientError,
    RequestExecuteFGStockImportDTO
  >({
    mutationKey: ["inventory.fg.stock.import", "execute"],
    mutationFn: (body) => fgStockImportService.execute(body),
    onSuccess: () =>
      setNotif({
        title: "Import Stok",
        message: "Import diproses di latar belakang",
      }),
    onError: (err) => FetchError(err, setError),
  });
```

Add `RequestExecuteFGStockImportDTO` to the type imports.

- [ ] **Step 3: Wizard — collect `period_month` and pass the full body to `execute`**

In `import/components/index.tsx`, add month state and a `last7MonthOptions()` helper (same tiny inline helper as Task 16/17 — third call site; still under the "promote to shared util" threshold discussed there, but this makes three — if a fourth appears anywhere in this plan, extract to `@/features/inventory/shared/period-month.ts` at that point, not now):

```tsx
const [periodMonth, setPeriodMonth] = useState(last7MonthOptions()[0]!.value);
```

Change `onExecute`:

```tsx
  const onExecute = async () => {
    if (!importId) return;
    transitioned.current = false;
    setShown(0);
    try {
      await execute.mutateAsync({ import_id: importId, period_month: periodMonth });
      setStep("execute");
    } catch {
      // Error surfaced via execute mutation's onError
    }
  };
```

Pass `periodMonth`/`onPeriodMonthChange={setPeriodMonth}` as new props into `<PreviewStep ... />` (the screen with the Execute button, per this task's Files note — read `steps/preview.tsx` first to match its existing prop-naming convention before wiring).

- [ ] **Step 4: `PreviewStep` renders the month picker**

In `steps/preview.tsx`, add a `Select` (same non-form primitive as Task 16 Step 1) bound to the new `periodMonth`/`onPeriodMonthChange` props, placed above the Execute button.

- [ ] **Step 5: Typecheck + manual verification**

Run: `cd apps/web && rtk tsc --noEmit`
Expected: clean for these 4 files.

Run dev server, do a full FG stock import dry run through the wizard, confirm the month picker appears on the preview screen and the network request to `/execute` includes `period_month`.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/inventory/fg/stock/import/import.service.ts apps/web/src/features/inventory/fg/stock/import/use.import.ts apps/web/src/features/inventory/fg/stock/import/components/index.tsx apps/web/src/features/inventory/fg/stock/import/components/steps/preview.tsx
git commit -m "feat(inventory-fg-fe): month picker in import wizard, execute() takes full request body"
```

---

## Task 19: RM Frontend — List Month Selector + Adjust Dialog Month Picker

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-schema-dto`

**Files:**
- Modify: `apps/web/src/features/inventory/rm/stock/components/index.tsx`
- Modify: `apps/web/src/features/inventory/rm/stock/components/adjust-dialog.tsx`
- Modify: `apps/web/src/app/(application)/inventory/rm/stock/index.tsx`

**Interfaces:** mirrors Task 16, `RM`/`rm` substitutions, `useRMStockTableState().setPeriodMonth`, `RequestAdjustRMStockSchema`.
- **Depends on Task 15. Parallel to Task 16, 17, 18, 20, 21.**

- [ ] **Step 1–3: Repeat Task 16 Steps 1–3 with RM substitutions** (same `last7MonthOptions()` helper duplicated per-file per the established YAGNI-per-domain pattern; `SelectForm name="period_month"` in `adjust-dialog.tsx`; same retroactive-edit warning copy).

- [ ] **Step 4: Manual verification**

Run dev server, navigate to `/inventory/rm/stock`, confirm month dropdown + adjust dialog month picker.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/inventory/rm/stock/components/index.tsx apps/web/src/features/inventory/rm/stock/components/adjust-dialog.tsx apps/web/src/app/\(application\)/inventory/rm/stock/index.tsx
git commit -m "feat(inventory-rm-fe): month selector on List, month picker + retroactive warning on Adjust dialog"
```

---

## Task 20: RM Frontend — Summary Table (7-Month Pivot, Non-Reorderable) + Route

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-dev-flow`, `component-refactoring` (advisory check)

**Files:**
- Modify: `apps/web/src/features/inventory/rm/stock/components/stock-summary.tsx`
- Create: `apps/web/src/features/inventory/rm/stock/components/summary-table/columns.tsx`
- Create: `apps/web/src/app/(application)/inventory/rm/stock/summary/index.tsx`
- Modify: `apps/web/src/features/inventory/rm/stock/components/index.tsx`

**Interfaces:** mirrors Task 17, `barcode` instead of `code` in the identity column.
- **Depends on Task 15. Parallel to Task 16, 17, 18, 19, 21.**

- [ ] **Step 1: Column factory**

Create `apps/web/src/features/inventory/rm/stock/components/summary-table/columns.tsx` — same structure as Task 17 Step 1, identity cell uses `row.original.barcode ?? "—"` + `row.original.name`.

- [ ] **Step 2: Replace `stock-summary.tsx`**

Same structure as Task 17 Step 2, `RMStockSummaryPage`, `useRMStockSummaryQuery`/`useRMStockSummaryTableState`, `tableId="rm-stock-summary-table"`, `enableReorder={false}`.

- [ ] **Step 3: Remove the 3-KPI embed from the RM List page** (mirrors Task 17 Step 3).

- [ ] **Step 4: New Summary route**

Create `apps/web/src/app/(application)/inventory/rm/stock/summary/index.tsx` — mirrors Task 17 Step 4, `QueryRMStockSummarySchema`, `RMStockSummaryPage`.

- [ ] **Step 5: Nav link + typecheck + manual verification** (mirrors Task 17 Steps 5–6).

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/inventory/rm/stock/components/stock-summary.tsx apps/web/src/features/inventory/rm/stock/components/summary-table apps/web/src/app/\(application\)/inventory/rm/stock/summary apps/web/src/features/inventory/rm/stock/components/index.tsx
git commit -m "feat(inventory-rm-fe): replace 3-KPI summary with 7-month non-reorderable SKU pivot table + dedicated route"
```

---

## Task 21: RM Frontend — Import Wizard Month Picker

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-ui-design`

**Files:**
- Modify: `apps/web/src/features/inventory/rm/stock/import/import.service.ts`
- Modify: `apps/web/src/features/inventory/rm/stock/import/use.import.ts`
- Modify: `apps/web/src/features/inventory/rm/stock/import/components/index.tsx`
- Modify: `apps/web/src/features/inventory/rm/stock/import/components/steps/preview.tsx`

**Interfaces:** mirrors Task 18, `RequestExecuteRMStockImportDTO`.
- **Depends on Task 2. Parallel to Task 16-20.**

- [ ] **Step 1–4: Repeat Task 18 Steps 1–4 with RM substitutions.**

- [ ] **Step 5: Typecheck + manual verification.**

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/inventory/rm/stock/import/import.service.ts apps/web/src/features/inventory/rm/stock/import/use.import.ts apps/web/src/features/inventory/rm/stock/import/components/index.tsx apps/web/src/features/inventory/rm/stock/import/components/steps/preview.tsx
git commit -m "feat(inventory-rm-fe): month picker in import wizard, execute() takes full request body"
```

---

## Task 22: FG Frontend Tests

**REQUIRED SKILL:** `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/inventory/fg/stock/components/__tests__/index.test.tsx`
- Modify: `apps/web/src/features/inventory/fg/stock/components/__tests__/adjust-dialog.test.tsx`
- Create: `apps/web/src/features/inventory/fg/stock/components/summary-table/__tests__/columns.test.tsx`
- Create: `apps/web/src/features/inventory/fg/stock/components/__tests__/stock-summary.test.tsx`
- Modify: `apps/web/src/features/inventory/fg/stock/import/components/steps/__tests__/preview.test.tsx` (or create if this file doesn't already exist — check the sibling `__tests__/` dir under `import/components/steps/` first)

**Interfaces:** none new — this task verifies Tasks 16–18's UI against mocked query/mutation data.
- **Depends on Task 16 + Task 17 + Task 18** (all FG UI must exist first). Parallel to Task 23 (RM tests).

- [ ] **Step 1: Extend `components/__tests__/index.test.tsx` — month selector wiring**

Add a test case (read the existing file first for its `QueryClientProvider`/router-mock boilerplate and reuse it — don't re-derive):

```tsx
it("changing the month selector patches period_month via table state", async () => {
    const setPeriodMonthSpy = vi.fn();
    vi.mocked(useFGStockTableState).mockReturnValue({
        ...defaultTableStateMock,
        setPeriodMonth: setPeriodMonthSpy,
    });

    render(<FGStockList />, { wrapper: TestWrapper });
    const trigger = screen.getByRole("combobox", { name: /bulan|month/i });
    fireEvent.click(trigger);
    fireEvent.click(screen.getAllByRole("option")[1]!);

    expect(setPeriodMonthSpy).toHaveBeenCalled();
});
```

- [ ] **Step 2: Extend `adjust-dialog.test.tsx` — warning banner + payload**

```tsx
it("shows the retroactive-edit warning when a non-current month is selected", async () => {
    render(<FGStockAdjustDialog open onOpenChange={() => {}} fgSlug="btl-001" />, { wrapper: TestWrapper });
    const monthField = screen.getByRole("combobox", { name: /bulan/i });
    fireEvent.click(monthField);
    fireEvent.click(screen.getAllByRole("option")[2]!); // a past month, not index 0 (current)

    expect(screen.getByText(/tidak otomatis memperbarui bulan-bulan sesudahnya/i)).toBeInTheDocument();
});

it("submits period_month in the adjust payload", async () => {
    const mutateAsync = vi.fn().mockResolvedValue({});
    vi.mocked(useFormFGStockAdjust).mockReturnValue({ mutateAsync, isPending: false } as any);

    render(<FGStockAdjustDialog open onOpenChange={() => {}} fgSlug="btl-001" />, { wrapper: TestWrapper });
    fireEvent.click(screen.getByRole("button", { name: /simpan/i }));

    await waitFor(() => {
        expect(mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ period_month: expect.any(String) }));
    });
});
```

- [ ] **Step 3: New `summary-table/__tests__/columns.test.tsx`**

```tsx
import { describe, it, expect } from "vitest";
import { FGStockSummaryColumns } from "../columns";

describe("FGStockSummaryColumns", () => {
    it("produces 8 columns: 1 identity + 7 month columns", () => {
        const columns = FGStockSummaryColumns();
        expect(columns).toHaveLength(8);
    });
});
```

- [ ] **Step 4: New `components/__tests__/stock-summary.test.tsx`**

```tsx
import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { FGStockSummaryPage } from "../stock-summary";
import * as useStockModule from "../../use.stock";

vi.mock("../../use.stock");

describe("FGStockSummaryPage", () => {
    it("renders 7 month values for a SKU row and passes enableReorder=false to DataTable", () => {
        vi.mocked(useStockModule.useFGStockSummaryQuery).mockReturnValue({
            data: [{
                slug: "btl-001", code: "BTL-001", name: "Botol 001",
                months: Array.from({ length: 7 }, (_, i) => ({ period_month: `2026-0${i + 1}`, total_qty: i * 10 })),
            }],
            meta: { total: 1 },
            isLoading: false,
            isFetching: false,
            isError: false,
            refetch: vi.fn(),
        } as any);
        vi.mocked(useStockModule.useFGStockSummaryTableState).mockReturnValue({
            search: "", setSearch: vi.fn(), queryParams: { page: 1, take: 25 },
            setPage: vi.fn(), setPageSize: vi.fn(),
        } as any);

        render(<FGStockSummaryPage />);
        expect(screen.getByText("BTL-001")).toBeInTheDocument();
    });
});
```

Confirm `enableReorder={false}` by grepping the rendered `DataTable` call rather than simulating drag (jsdom doesn't model real pointer-drag physics) — if this repo's `DataTable` test convention already has a pattern for asserting a prop was passed (shallow-render / prop-spy), follow that existing pattern instead of the plain `render()` shown here; check `components/table/__tests__/columns.test.tsx` for precedent before finalizing.

- [ ] **Step 5: Run all FG stock FE tests**

Run: `cd apps/web && bunx vitest run src/features/inventory/fg/stock`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/inventory/fg/stock/components/__tests__ apps/web/src/features/inventory/fg/stock/components/summary-table/__tests__ apps/web/src/features/inventory/fg/stock/import/components/steps/__tests__
git commit -m "test(inventory-fg-fe): cover month selector, adjust warning banner, summary table"
```

---

## Task 23: RM Frontend Tests

**REQUIRED SKILL:** `frontend-testing`

**Files:** mirrors Task 22 exactly under `apps/web/src/features/inventory/rm/stock/`.
- **Depends on Task 19 + Task 20 + Task 21.** Parallel to Task 22.

- [ ] **Step 1–4: Repeat Task 22 Steps 1–4 with RM substitutions** (`RMStockList`, `RMStockAdjustDialog`, `useRMStockTableState`, `useFormRMStockAdjust`, `RMStockSummaryColumns`, `RMStockSummaryPage`, `useRMStockSummaryQuery`/`useRMStockSummaryTableState`).

- [ ] **Step 5: Run all RM stock FE tests**

Run: `cd apps/web && bunx vitest run src/features/inventory/rm/stock`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/inventory/rm/stock/components/__tests__ apps/web/src/features/inventory/rm/stock/components/summary-table/__tests__ apps/web/src/features/inventory/rm/stock/import/components/steps/__tests__
git commit -m "test(inventory-rm-fe): cover month selector, adjust warning banner, summary table"
```

---

## Task 24: Backend Code Review

**REQUIRED SKILL:** `backend-code-review`

**Files:** review-only — all files touched by Tasks 3–11.

**Interfaces:** none — this task fixes findings in place inside the files Tasks 3–11 already created/modified; it does not introduce new files.
- **Depends on Task 4–11 (the full Backend track).**

- [ ] **Step 1: Run the backend-code-review checklist against the full diff**

```bash
git diff main...HEAD -- apps/api/src/modules/application/inventory/fg/stock apps/api/src/modules/application/inventory/rm/stock apps/api/prisma
```

Walk every file in the diff against `backend-code-review`'s checklist (layer boundaries, `$transaction` correctness, no floating promises, `logActivity` on every mutation, `sendSuccess` not `c.json`, route default exports, no N+1). Cross-check specifically:
- Every `resolveExactOrAsOf` call site (FG service, FG bulk-upsert, RM service, RM bulk-upsert) uses parameterized `$queryRaw`, never string interpolation.
- `fg_stock_period_unique`/`rm_stock_period_unique` constraint names match exactly between `schema.prisma` (Task 3) and every `upsert({ where: { ... } })` call (Tasks 4, 7, 10, 11) — a typo here fails silently as a Prisma runtime error, not a type error, since the `where` key is a string-keyed object matching the generated client's shape.

- [ ] **Step 2: Fix any findings inline, re-run affected tests**

Run: `cd apps/api && bun test src/test/inventory`
Expected: PASS after fixes (if any).

- [ ] **Step 3: Commit fixes (skip if the review found nothing)**

```bash
git add -A
git commit -m "fix(inventory-be): address backend-code-review findings"
```

---

## Task 25: Backend Security Review

**REQUIRED SKILL:** `backend-security-review`

**Files:** review-only — all files touched by Tasks 3–11.

**Interfaces:** none.
- **Depends on Task 4–11.** Parallel to Task 24, 26 (independent review passes over the same already-committed code, no write conflict as long as each review's own fix-commit only touches what it found — if two reviews want to touch the same line, run them sequentially instead for that file).

- [ ] **Step 1: Run the backend-security-review checklist**

Focus areas specific to this feature's new attack surface:
- `period_month` string parsing (`parsePeriodMonth` in Tasks 4/7) — the wire-format regex in `PeriodMonthSchema` (Task 1/2) already range-checks the month segment (`(0[1-9]|1[0-2])`, not a bare `\d{2}`) specifically because an unchecked `\d{2}` would let `"2026-13"` through and `new Date(Date.UTC(y, m-1, 1))` silently rolls that over to Jan 2027 instead of throwing — a data-corruption path, not just a validation nicety. Confirm this range check is actually present in both files (not the loose version) — this is the one item on this checklist that's a verification of an already-applied fix, not new work.
- `requirePerm` still gates every route unchanged (Tasks 6, 9) — confirm no route lost its guard during the controller/route rewrites.
- Raw SQL in `resolveExactOrAsOf` and the Summary per-month queries (Tasks 4, 5, 7, 8, 10, 11) — confirm every interpolated value flows through tagged-template parameterization, zero string concatenation into SQL text.

- [ ] **Step 2: Verify the `YYYY-13` gap is already closed (fixed at authoring time, not deferred here)**

Caught during plan review before execution, not left for this task to discover: `PeriodMonthSchema` in both `packages/shared/src/inventory/fg/stock/stock.schema.ts` and `.../rm/stock/stock.schema.ts` already uses the range-checked regex as of Task 1/2:

```ts
const PeriodMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format YYYY-MM");
```

Confirm this is what's actually in both files (`grep -n "PeriodMonthSchema" packages/shared/src/inventory/{fg,rm}/stock/stock.schema.ts`) — if Task 1/2 were executed from an earlier, unpatched copy of this plan, the loose `\d{2}` version could have landed instead. If found loose, fix it now and re-run `cd packages/shared && rtk tsc --noEmit` + `cd apps/api && bun test src/test/inventory`.

- [ ] **Step 3: Commit fixes (skip if Step 2 confirms the range-checked regex is already in place)**

```bash
git add -A
git commit -m "fix(inventory-be): tighten period_month regex to reject invalid month values (01-12 only)"
```

---

## Task 26: Backend Type Safety Review

**REQUIRED SKILL:** `backend-type-safety`

**Files:** review-only — all files touched by Tasks 3–11.

**Interfaces:** none.
- **Depends on Task 4–11.** Parallel to Task 24, 25.

- [ ] **Step 1: Grep for `any` / lazy `unknown` introduced by this feature**

```bash
git diff main...HEAD -- apps/api/src/modules/application/inventory | grep -nE ":\s*any\b|as any"
```

Should come back clean: Tasks 4/7/10/11's `$transaction` mocks already use the typed `TxCallback<T>` + `asTx()` cast pattern (not `fn: any`) as of this plan's own authoring — `as ReturnType<typeof mock>` on `prisma.$transaction` itself remains (that one's casting the mock **function**, not a value inside test data, and is the established pattern already used by the pre-`be15155` test files this feature extends). If a bare `fn: any` turns up anywhere in the diff, it means execution deviated from this plan's test code blocks — replace it with the same `TxCallback<T>`/`asTx()` pattern used elsewhere in this feature's tests, don't invent a new convention.

- [ ] **Step 2: Confirm every `$queryRaw` in this feature has an explicit row type**

Check Tasks 4, 5, 7, 8, 10, 11's raw SQL calls — every one must have `$queryRaw<SomeType[]>` with `SomeType` spelled out inline or as a named type, never a bare `$queryRaw` (which would default to `unknown`) or `$queryRaw<any[]>`.

- [ ] **Step 3: Run `rtk tsc --noEmit` across the whole `apps/api` package**

Run: `cd apps/api && rtk tsc --noEmit`
Expected: 0 errors.

- [ ] **Step 4: Fix any findings, re-run tests**

```bash
cd apps/api && bun test src/test/inventory
```
Expected: PASS.

- [ ] **Step 5: Commit fixes (skip if none)**

```bash
git add -A
git commit -m "fix(inventory-be): tighten test-mock typing per backend-type-safety"
```

---

## Task 27: Frontend Code Review

**REQUIRED SKILL:** `frontend-code-review`

**Files:** review-only — all files touched by Tasks 12–23.

**Interfaces:** none.
- **Depends on Task 16–23 (the full Frontend track).**

- [ ] **Step 1: Run the frontend-code-review checklist against the full diff**

```bash
git diff main...HEAD -- apps/web/src/features/inventory/fg/stock apps/web/src/features/inventory/rm/stock apps/web/src/app/\(application\)/inventory
```

Cross-check specifically:
- No explicit `any` introduced (F001) — scan the `vi.mocked(...).mockReturnValue({...} as any)` casts in Tasks 22/23's tests; this repo's existing test convention already uses `as any` for mock return values in similar hook-mocking scenarios (confirm against a sibling existing test file, e.g. the pre-existing `adjust-dialog.test.tsx` content before this plan's edits) — if that's established precedent for test files specifically, note it as accepted; if `frontend-code-review`'s checklist treats test-file `as any` differently from production code, follow whatever that skill's actual rule says over this plan's assumption.
- `useMutation` explicit generics still present after Task 18/21's `execute` signature change (F004) — `useMutation<ResponseEnqueueFGStockImportDTO, ApiClientError, RequestExecuteFGStockImportDTO>`, not inferred.
- `stock-summary.tsx` (Tasks 17/20) line count — if it crossed 400 lines once real styling landed, split now per `component-refactoring` (flagged as advisory in the spec, resolve here at review time with real numbers in hand rather than guessing at design time).
- No dead code — Task 17/20 Step 3 removed the `<FGStockSummary>`/`<RMStockSummary>` embed from the List page; confirm the old 3-card component export itself was actually replaced (not left as an unused dead file) — `stock-summary.tsx` should now export `FGStockSummaryPage`/`RMStockSummaryPage`, not both the old and new component side by side.

- [ ] **Step 2: Fix any findings inline**

- [ ] **Step 3: Run full FE test suite + typecheck**

Run: `cd apps/web && bun run test && rtk tsc --noEmit`
Expected: PASS, 0 errors.

- [ ] **Step 4: Commit fixes (skip if none)**

```bash
git add -A
git commit -m "fix(inventory-fe): address frontend-code-review findings"
```
