# RM `is_can_forecast` → `is_others` Rename + Forecast RM Gate Removal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rename `RawMaterial.is_can_forecast` to `is_others` end-to-end, remove it as a gate from Forecast RM (which now shows/processes all active RM unconditionally), and re-point RM Issuance's existing eligibility gate at the renamed field.

**Architecture:** One DB column/index rename (data preserved, not reset) cascades through the shared Zod contract (`@erp/shared`), the BE RM/Forecast-RM/Issuance-RM service layers, and the FE RM/Issuance-RM feature layers. Two call sites lose the eligibility predicate entirely (Forecast RM read + run); the rest is a straight identifier + label rename.

**Tech Stack:** Bun, Hono, Prisma 7 + `@prisma/adapter-pg`, Zod (`@erp/shared`), TanStack Start/Query/Router, `bun test`, Vitest.

**Spec:** `docs/superpowers/specs/2026-08-07-rm-is-others-rename-design.md`

**Global constraints:**
- No new files. Every task edits existing files only.
- `is_others` stays a plain boolean — no enum, no new Prisma model.
- Route path `/inventory/rm/forecast-eligibility`, handler name `setForecastEligibilityHandler`, service fn `setForecastEligibility`, FE mutation `bulkForecast`/`mutationKey: ["inventory.rm", "forecast-eligibility"]`, and error code `RM_NOT_FORECASTABLE` are **not** renamed (see spec Non-goals) — only their underlying `is_can_forecast` parameter/field.
- Run `bun test <file>` (BE, from `apps/api/`) or `bunx vitest run <file>` (FE, from `apps/web/`) after each task that touches test-covered code.
- Commit after each task.

---

### Task 1: Database migration — rename column + index

**Files:**
- Modify: `apps/api/prisma/schema.prisma:571-603` (`RawMaterial` model)
- Create: `apps/api/prisma/migrations/<timestamp>_rename_rm_is_can_forecast_to_is_others/migration.sql`

- [ ] **Step 1: Edit the Prisma schema**

In `apps/api/prisma/schema.prisma`, inside `model RawMaterial`, change:

```prisma
  is_can_forecast       Boolean   @default(false)
```
to:
```prisma
  is_others             Boolean   @default(false)
```

and change:

```prisma
  @@index([is_can_forecast, deleted_at])
```
to:
```prisma
  @@index([is_others, deleted_at])
```

- [ ] **Step 2: Generate the migration**

Run (from `apps/api/`):
```bash
bunx prisma migrate dev --name rename_rm_is_can_forecast_to_is_others --create-only
```

- [ ] **Step 3: Replace the generated SQL with an explicit rename**

Prisma's default diff for a field rename is `DROP COLUMN` + `ADD COLUMN`, which loses data. Open the newly created `migration.sql` and replace its contents with:

```sql
ALTER TABLE "raw_materials" RENAME COLUMN "is_can_forecast" TO "is_others";

ALTER INDEX "raw_materials_is_can_forecast_deleted_at_idx" RENAME TO "raw_materials_is_others_deleted_at_idx";
```

- [ ] **Step 4: Apply the migration and regenerate the client**

```bash
bunx prisma migrate dev
bunx prisma generate
```

Expected: migration applies cleanly, Prisma Client regenerates with `RawMaterial.is_others: boolean` (no more `is_can_forecast`).

- [ ] **Step 5: Commit**

```bash
git add apps/api/prisma/schema.prisma apps/api/prisma/migrations
git commit -m "feat(db): rename raw_materials.is_can_forecast to is_others"
```

---

### Task 2: Shared schema rename (`@erp/shared`)

**Files:**
- Modify: `packages/shared/src/inventory/rm/rm.schema.ts:39,69,87,98`
- Modify: `packages/shared/src/inventory/rm/import/import.schema.ts:14,18-25,50,98`

- [ ] **Step 1: Edit `packages/shared/src/inventory/rm/rm.schema.ts`**

Change line 39 (`RequestRMSchema`):
```ts
  is_can_forecast: z.boolean().optional().transform((value) => value ?? false),
```
to:
```ts
  is_others: z.boolean().optional().transform((value) => value ?? false),
```

Change line 69 (`ResponseRMSchema`):
```ts
  is_can_forecast: z.boolean(),
```
to:
```ts
  is_others: z.boolean(),
```

Change line 87 (`QueryRMSchema`):
```ts
  is_can_forecast: queryBool.optional(),
```
to:
```ts
  is_others: queryBool.optional(),
```

Change line 98 (`RequestRMBulkForecastSchema`):
```ts
  is_can_forecast: z.boolean(),
```
to:
```ts
  is_others: z.boolean(),
```

- [ ] **Step 2: Edit `packages/shared/src/inventory/rm/import/import.schema.ts`**

Change line 14:
```ts
  canForecast: "CAN FORECAST",
```
to:
```ts
  others: "OTHERS",
```

Change the preprocessor (lines 18-25) — rename `importCanForecast` to `importOthers`:
```ts
const importOthers = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  const normalized = value.trim().toUpperCase();
  if (normalized === "") return undefined;
  if (normalized === "TRUE") return true;
  if (normalized === "FALSE") return false;
  return value;
}, z.boolean().optional());
```

Change line 50 (`RMImportRowSchema`):
```ts
  [RM_IMPORT_HEADERS.canForecast]: importCanForecast,
```
to:
```ts
  [RM_IMPORT_HEADERS.others]: importOthers,
```

Change line 98 (`RMImportPreviewRow` type):
```ts
  is_can_forecast: boolean | undefined;
```
to:
```ts
  is_others: boolean | undefined;
```

- [ ] **Step 3: Typecheck the shared package**

Run (from `packages/shared/`):
```bash
bun run check
```
Expected: PASS (no type errors) — this only fails if a consumer package is checked too; consumers are fixed in later tasks, so at this point only `packages/shared` itself needs to compile clean.

- [ ] **Step 4: Commit**

```bash
git add packages/shared/src/inventory/rm/rm.schema.ts packages/shared/src/inventory/rm/import/import.schema.ts
git commit -m "feat(shared): rename RM is_can_forecast to is_others in wire schemas"
```

---

### Task 3: Backend RM master service + controller rename

**Files:**
- Modify: `apps/api/src/modules/application/inventory/rm/rm.service.ts:54,62-64,224,284,318-334,462`
- Modify: `apps/api/src/modules/application/inventory/rm/rm.controller.ts:47-53`

- [ ] **Step 1: Edit `rm.service.ts` — `mapResponse` (line 54)**

```ts
    is_can_forecast: row.is_can_forecast,
```
→
```ts
    is_others: row.is_others,
```

- [ ] **Step 2: Edit `rm.service.ts` — `buildRMWhere` (line 64)**

```ts
    ...(typeof query.is_can_forecast === "boolean" ? { is_can_forecast: query.is_can_forecast } : {}),
```
→
```ts
    ...(typeof query.is_others === "boolean" ? { is_others: query.is_others } : {}),
```

- [ ] **Step 3: Edit `rm.service.ts` — `create` (line 224)**

```ts
                    is_can_forecast:       data.is_can_forecast ?? false,
```
→
```ts
                    is_others:             data.is_others ?? false,
```

- [ ] **Step 4: Edit `rm.service.ts` — `update` (line 284)**

```ts
                    ...(data.is_can_forecast  !== undefined && { is_can_forecast:       data.is_can_forecast }),
```
→
```ts
                    ...(data.is_others        !== undefined && { is_others:             data.is_others }),
```

- [ ] **Step 5: Edit `rm.service.ts` — `setForecastEligibility` (lines 318-334)**

```ts
export const setForecastEligibility = async (
    slugs: string[],
    isCanForecast: boolean,
    actorEmail: string,
): Promise<{ affected: number }> => {
    const active = await prisma.rawMaterial.findMany({
        where: { slug: { in: slugs }, deleted_at: null },
        select: { id: true },
    });
    const result = await prisma.rawMaterial.updateMany({
        where: { id: { in: active.map((rm) => rm.id) } },
        data: { is_can_forecast: isCanForecast, updated_by: actorEmail },
    });
    for (const rm of active) {
        void enqueueRMSheetSync({ action: "upsert", rawMaterialId: rm.id });
    }
    return { affected: result.count };
};
```
→
```ts
export const setForecastEligibility = async (
    slugs: string[],
    isOthers: boolean,
    actorEmail: string,
): Promise<{ affected: number }> => {
    const active = await prisma.rawMaterial.findMany({
        where: { slug: { in: slugs }, deleted_at: null },
        select: { id: true },
    });
    const result = await prisma.rawMaterial.updateMany({
        where: { id: { in: active.map((rm) => rm.id) } },
        data: { is_others: isOthers, updated_by: actorEmail },
    });
    for (const rm of active) {
        void enqueueRMSheetSync({ action: "upsert", rawMaterialId: rm.id });
    }
    return { affected: result.count };
};
```

- [ ] **Step 6: Edit `rm.service.ts` — export row mapper (line 462)**

```ts
            canForecast: rm.is_can_forecast ? "TRUE" : "FALSE",
```
→
```ts
            others: rm.is_others ? "TRUE" : "FALSE",
```

- [ ] **Step 7: Edit `rm.controller.ts` — `setForecastEligibilityHandler` (lines 47-53)**

```ts
export const setForecastEligibilityHandler = async (c: Context) => {
    const body = getValidated<RequestRMBulkForecastDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await rmService.setForecastEligibility(body.slugs, body.is_can_forecast, actorEmail);
    await logActivity(c, "UPDATE", `Set forecast eligibility ${body.is_can_forecast} for ${data.affected} RM`);
    return sendSuccess(c, data, 200);
};
```
→
```ts
export const setForecastEligibilityHandler = async (c: Context) => {
    const body = getValidated<RequestRMBulkForecastDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await rmService.setForecastEligibility(body.slugs, body.is_others, actorEmail);
    await logActivity(c, "UPDATE", `Set is_others=${body.is_others} for ${data.affected} RM`);
    return sendSuccess(c, data, 200);
};
```

- [ ] **Step 8: Commit**

```bash
git add apps/api/src/modules/application/inventory/rm/rm.service.ts apps/api/src/modules/application/inventory/rm/rm.controller.ts
git commit -m "feat(api): rename RM is_can_forecast to is_others in master CRUD"
```

---

### Task 4: Backend RM sheet sync + import rename

**Files:**
- Modify: `apps/api/src/modules/application/inventory/rm/sheet/sheet.utils.ts:35`
- Modify: `apps/api/src/modules/application/inventory/rm/import/import.service.ts:55,80,100,120`
- Modify: `apps/api/src/modules/application/inventory/rm/import/bulk/bulk.upsert.ts:60,74,79,118,125,131,138-142,166`

- [ ] **Step 1: Edit `sheet.utils.ts` line 35**

```ts
        rm.is_can_forecast ? "TRUE" : "FALSE",                    // M: CAN FORECAST
```
→
```ts
        rm.is_others ? "TRUE" : "FALSE",                          // M: OTHERS
```

- [ ] **Step 2: Edit `import.service.ts` (RM master import) — colIdx (line 55)**

```ts
        canForecast: headers.indexOf(RM_IMPORT_HEADERS.canForecast),
```
→
```ts
        others: headers.indexOf(RM_IMPORT_HEADERS.others),
```

- [ ] **Step 3: Edit `import.service.ts` — rowObj (line 80)**

```ts
            [RM_IMPORT_HEADERS.canForecast]: colIdx.canForecast >= 0 ? r[colIdx.canForecast] : undefined,
```
→
```ts
            [RM_IMPORT_HEADERS.others]: colIdx.others >= 0 ? r[colIdx.others] : undefined,
```

- [ ] **Step 4: Edit `import.service.ts` — error-branch preview row (line 100)**

```ts
                is_can_forecast: undefined,
```
→
```ts
                is_others: undefined,
```

- [ ] **Step 5: Edit `import.service.ts` — success-branch preview row (line 120)**

```ts
                is_can_forecast: data[RM_IMPORT_HEADERS.canForecast],
```
→
```ts
                is_others: data[RM_IMPORT_HEADERS.others],
```

- [ ] **Step 6: Edit `bulk.upsert.ts` — Phase U update values (line 60)**

```ts
                ${r.is_can_forecast ?? null},
```
→
```ts
                ${r.is_others ?? null},
```

- [ ] **Step 7: Edit `bulk.upsert.ts` — Phase U raw SQL (lines 74, 79)**

```ts
                is_can_forecast       = COALESCE(CAST(v.is_can_forecast AS BOOLEAN), raw_materials.is_can_forecast),
```
→
```ts
                is_others             = COALESCE(CAST(v.is_others AS BOOLEAN), raw_materials.is_others),
```

```ts
                AS v(slug, barcode, name, min_stock, unit_id, cat_id, is_can_forecast, updated_by)
```
→
```ts
                AS v(slug, barcode, name, min_stock, unit_id, cat_id, is_others, updated_by)
```

- [ ] **Step 8: Edit `bulk.upsert.ts` — Phase I insert values + forecastUpdateValues (lines 118, 125)**

```ts
                ${r.is_can_forecast ?? false},
```
→
```ts
                ${r.is_others ?? false},
```

```ts
        const forecastUpdateValues = barcodeRows.map((r) =>
            Prisma.sql`(${r.barcode}, ${r.is_can_forecast ?? null})`,
        );
```
→
```ts
        const forecastUpdateValues = barcodeRows.map((r) =>
            Prisma.sql`(${r.barcode}, ${r.is_others ?? null})`,
        );
```

- [ ] **Step 9: Edit `bulk.upsert.ts` — Phase I raw SQL (lines 131, 138-142, 166)**

Both `INSERT INTO raw_materials (id, barcode, slug, name, min_stock, unit_id, raw_mat_categories_id, is_can_forecast, updated_by, created_at, updated_at)` occurrences (line 131 in the `mode === "update"` branch and line 166 in the `else` branch):
→ rename `is_can_forecast` column to `is_others` in the column list.

```ts
                    is_can_forecast       = COALESCE(
                        (SELECT CAST(f.is_can_forecast AS BOOLEAN)
                         FROM (VALUES ${Prisma.join(forecastUpdateValues)}) AS f(barcode, is_can_forecast)
                         WHERE CAST(f.barcode AS VARCHAR(50)) = EXCLUDED.barcode),
                        raw_materials.is_can_forecast
                    ),
```
→
```ts
                    is_others             = COALESCE(
                        (SELECT CAST(f.is_others AS BOOLEAN)
                         FROM (VALUES ${Prisma.join(forecastUpdateValues)}) AS f(barcode, is_others)
                         WHERE CAST(f.barcode AS VARCHAR(50)) = EXCLUDED.barcode),
                        raw_materials.is_others
                    ),
```

- [ ] **Step 10: Verify no `is_can_forecast` remains in these three files**

```bash
grep -n "is_can_forecast\|canForecast" apps/api/src/modules/application/inventory/rm/sheet/sheet.utils.ts apps/api/src/modules/application/inventory/rm/import/import.service.ts apps/api/src/modules/application/inventory/rm/import/bulk/bulk.upsert.ts
```
Expected: no output.

- [ ] **Step 11: Commit**

```bash
git add apps/api/src/modules/application/inventory/rm/sheet/sheet.utils.ts apps/api/src/modules/application/inventory/rm/import/import.service.ts apps/api/src/modules/application/inventory/rm/import/bulk/bulk.upsert.ts
git commit -m "feat(api): rename RM is_can_forecast to is_others in sheet sync + import/export"
```

---

### Task 5: Forecast RM — remove the eligibility gate (TDD)

**Files:**
- Modify: `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts`
- Modify: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:30,249`
- Modify: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.types.shared.ts:8`
- Modify: `apps/api/src/test/forecast/rm/rm-forecast.run.shared.test.ts:14`
- Modify: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts:275-288,493`

- [ ] **Step 1: Update the failing test for `buildRMSearchWhere`**

Replace `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts` in full:

```ts
import { describe, test, expect } from "bun:test";
import { buildRMSearchWhere } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";

describe("buildRMSearchWhere", () => {
    test("filters deleted_at:null only — no eligibility gate", () => {
        const where = buildRMSearchWhere({});
        expect(where.deleted_at).toBeNull();
        expect(where).not.toHaveProperty("is_can_forecast");
        expect(where).not.toHaveProperty("is_others");
    });

    test("adds a name/barcode OR clause when search is provided", () => {
        const where = buildRMSearchWhere({ search: "katun" });
        expect(where.OR).toBeDefined();
        expect(where.OR).toHaveLength(2);
    });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run (from `apps/api/`):
```bash
bun test src/test/forecast/rm/rm-forecast.read.shared.test.ts
```
Expected: FAIL — `where.is_can_forecast` is still `true`, so `not.toHaveProperty("is_can_forecast")` fails.

- [ ] **Step 3: Remove the gate from `buildRMSearchWhere`**

In `rm-forecast.read.shared.ts`, change:
```ts
export const buildRMSearchWhere = (
    query: QueryForecastRmDTO,
): Prisma.RawMaterialWhereInput => ({
    deleted_at: null,
    is_can_forecast: true,
    ...(query.search && {
```
to:
```ts
export const buildRMSearchWhere = (
    query: QueryForecastRmDTO,
): Prisma.RawMaterialWhereInput => ({
    deleted_at: null,
    ...(query.search && {
```

- [ ] **Step 4: Remove the gate from `getForecastRmDetail`**

Change line 249:
```ts
        where: { slug: rmSlug, deleted_at: null, is_can_forecast: true },
```
to:
```ts
        where: { slug: rmSlug, deleted_at: null },
```

- [ ] **Step 5: Drop `is_can_forecast` from `RM_SELECT`**

In `rm-forecast.types.shared.ts`, change:
```ts
export const RM_SELECT = {
    id: true,
    slug: true,
    barcode: true,
    name: true,
    is_can_forecast: true,
    forecast_param: { select: { z_value: true } },
} as const;
```
to:
```ts
export const RM_SELECT = {
    id: true,
    slug: true,
    barcode: true,
    name: true,
    forecast_param: { select: { z_value: true } },
} as const;
```

- [ ] **Step 6: Run the test to verify it passes**

```bash
bun test src/test/forecast/rm/rm-forecast.read.shared.test.ts
```
Expected: PASS.

- [ ] **Step 7: Update the run-engine fixture test**

In `apps/api/src/test/forecast/rm/rm-forecast.run.shared.test.ts`, the fixture builder around line 14 currently includes `is_can_forecast: true,`. Since `SelectedRM` (built from `RM_SELECT`) no longer has that property, remove the line entirely:

```ts
    slug: "kain-katun",
    barcode: "RM-001",
    name: "Kain Katun",
    is_can_forecast: true,
    forecast_param: null,
    ...overrides,
});
```
→
```ts
    slug: "kain-katun",
    barcode: "RM-001",
    name: "Kain Katun",
    forecast_param: null,
    ...overrides,
});
```

- [ ] **Step 8: Remove the gate from `processRmRunChunk`**

In `rm-forecast.run.shared.ts`, change:
```ts
    const lockedRms = await tx.$queryRaw<
        Array<{ id: string; is_can_forecast: boolean; deleted_at: Date | null }>
    >`
        SELECT id, is_can_forecast, deleted_at
        FROM "raw_materials"
        WHERE id IN (${Prisma.join(chunkRmIds)})
        ORDER BY id ASC
        FOR UPDATE
    `;
    const eligibleRmIds = new Set(
        lockedRms
            .filter((rm) => rm.deleted_at === null && rm.is_can_forecast)
            .map((rm) => rm.id),
    );
```
to:
```ts
    const lockedRms = await tx.$queryRaw<
        Array<{ id: string; deleted_at: Date | null }>
    >`
        SELECT id, deleted_at
        FROM "raw_materials"
        WHERE id IN (${Prisma.join(chunkRmIds)})
        ORDER BY id ASC
        FOR UPDATE
    `;
    const eligibleRmIds = new Set(
        lockedRms
            .filter((rm) => rm.deleted_at === null)
            .map((rm) => rm.id),
    );
```

(`eligibleRmIds`/`concurrentlySkippedRmIds` names stay — they now mean "not soft-deleted" instead of "not soft-deleted and forecast-enabled". No further renames needed in this function; it only guards against a concurrently-deleted RM mid-run.)

- [ ] **Step 9: Remove the gate from `runRmForecast`**

Change line 493:
```ts
    const eligibleWhere = { deleted_at: null, is_can_forecast: true };
```
to:
```ts
    const activeWhere = { deleted_at: null };
```

Then update its two usages immediately below (still in `runRmForecast`):
```ts
    const rms: SelectedRM[] = rm_slug
        ? await db.rawMaterial.findMany({
              where: { ...eligibleWhere, slug: rm_slug },
              select: RM_SELECT,
          })
        : await db.rawMaterial.findMany({
              where: eligibleWhere,
              select: RM_SELECT,
          });
```
→
```ts
    const rms: SelectedRM[] = rm_slug
        ? await db.rawMaterial.findMany({
              where: { ...activeWhere, slug: rm_slug },
              select: RM_SELECT,
          })
        : await db.rawMaterial.findMany({
              where: activeWhere,
              select: RM_SELECT,
          });
```

- [ ] **Step 10: Run the full Forecast RM run-engine test file**

```bash
bun test src/test/forecast/rm/rm-forecast.run.shared.test.ts
```
Expected: PASS.

- [ ] **Step 11: Commit**

```bash
git add apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts apps/api/src/modules/application/forecast/rm/internal/rm-forecast.types.shared.ts apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts apps/api/src/test/forecast/rm/rm-forecast.run.shared.test.ts
git commit -m "feat(forecast): remove is_can_forecast gate from Forecast RM read+run"
```

---

### Task 6: RM Issuance — re-point the eligibility gate (TDD)

**Files:**
- Modify: `apps/api/src/test/inventory/issuance/rm/issuance.service.test.ts:11,30,70,201`
- Modify: `apps/api/src/modules/application/inventory/issuance/rm/issuance.service.ts:104,263,266,315`
- Modify: `apps/api/src/modules/application/inventory/issuance/rm/import/queue/issuance-import.worker.ts:38`
- Modify: `apps/api/src/modules/application/inventory/issuance/rm/import/import.service.ts:59`

- [ ] **Step 1: Update the failing test fixture + assertions**

In `apps/api/src/test/inventory/issuance/rm/issuance.service.test.ts`:

Change line 11:
```ts
async function createEligibleRM(suffix: string, overrides: Partial<{ slug: string; deleted_at: Date | null; is_can_forecast: boolean }> = {}) {
```
→
```ts
async function createEligibleRM(suffix: string, overrides: Partial<{ slug: string; deleted_at: Date | null; is_others: boolean }> = {}) {
```

Change line 30:
```ts
            is_can_forecast: overrides.is_can_forecast ?? true,
```
→
```ts
            is_others: overrides.is_others ?? true,
```

Change line 70:
```ts
        await createEligibleRM("NotForecast", { is_can_forecast: false });
```
→
```ts
        await createEligibleRM("NotForecast", { is_others: false });
```

Change line 201:
```ts
        const rm = await createEligibleRM("Inelig", { is_can_forecast: false });
```
→
```ts
        const rm = await createEligibleRM("Inelig", { is_others: false });
```

- [ ] **Step 2: Run the test to verify it fails**

Run (from `apps/api/`):
```bash
bun test src/test/inventory/issuance/rm/issuance.service.test.ts
```
Expected: FAIL — TS error / runtime mismatch, since `issuance.service.ts` still reads `is_can_forecast` (a column that no longer exists after Task 1's migration) while the test now seeds `is_others`.

- [ ] **Step 3: Re-point `ELIGIBLE_WHERE`**

In `issuance.service.ts`, change line 104:
```ts
const ELIGIBLE_WHERE = Prisma.sql`rm.deleted_at IS NULL AND rm.is_can_forecast = TRUE`;
```
to:
```ts
const ELIGIBLE_WHERE = Prisma.sql`rm.deleted_at IS NULL AND rm.is_others = TRUE`;
```

- [ ] **Step 4: Re-point `resolveRm`**

Change lines 263, 266:
```ts
        select: { id: true, slug: true, barcode: true, name: true, deleted_at: true, is_can_forecast: true, updated_at: true },
    });
    if (!rm || rm.deleted_at) throw new NotFoundError("Raw material tidak ditemukan", "RM_NOT_FOUND");
    if (!rm.is_can_forecast) throw new BadRequestError("Raw material tidak eligible untuk pengeluaran", "RM_NOT_FORECASTABLE");
```
→
```ts
        select: { id: true, slug: true, barcode: true, name: true, deleted_at: true, is_others: true, updated_at: true },
    });
    if (!rm || rm.deleted_at) throw new NotFoundError("Raw material tidak ditemukan", "RM_NOT_FOUND");
    if (!rm.is_others) throw new BadRequestError("Raw material tidak eligible untuk pengeluaran", "RM_NOT_FORECASTABLE");
```

- [ ] **Step 5: Re-point the re-check inside `bulkUpsert`'s transaction**

Change line 315:
```ts
                where: { id: rm.id, deleted_at: null, is_can_forecast: true },
```
to:
```ts
                where: { id: rm.id, deleted_at: null, is_others: true },
```

- [ ] **Step 6: Run the test to verify it passes**

```bash
bun test src/test/inventory/issuance/rm/issuance.service.test.ts
```
Expected: PASS.

- [ ] **Step 7: Re-point the Issuance import worker + service (no test-visible behavior change — same eligibility rule, renamed column)**

In `issuance-import.worker.ts` line 38:
```ts
            where: { barcode: { in: barcodes }, deleted_at: null, is_can_forecast: true },
```
→
```ts
            where: { barcode: { in: barcodes }, deleted_at: null, is_others: true },
```

In `import.service.ts` (issuance RM import) line 59:
```ts
        where: { barcode: { in: barcodes }, deleted_at: null, is_can_forecast: true },
```
→
```ts
        where: { barcode: { in: barcodes }, deleted_at: null, is_others: true },
```

- [ ] **Step 8: Commit**

```bash
git add apps/api/src/modules/application/inventory/issuance/rm/issuance.service.ts apps/api/src/modules/application/inventory/issuance/rm/import/queue/issuance-import.worker.ts apps/api/src/modules/application/inventory/issuance/rm/import/import.service.ts apps/api/src/test/inventory/issuance/rm/issuance.service.test.ts
git commit -m "feat(issuance): re-point RM eligibility gate from is_can_forecast to is_others"
```

---

### Task 7: Backend — mechanical rename sweep across remaining tests

**Files (all pure fixture/assertion field renames — no behavior change, since Issuance keeps the same true/false semantics and these files don't touch the Forecast RM gate removed in Task 5):**
- Modify: `apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts:35`
- Modify: `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts:98`
- Modify: `apps/api/src/test/inventory/issuance/fg/channel.service.test.ts:99`
- Modify: `apps/api/src/test/inventory/issuance/rm/import/import.service.test.ts:27`
- Modify: `apps/api/src/test/inventory/issuance/rm/issuance.routes.test.ts:36`
- Modify: `apps/api/src/test/inventory/rm/rm.routes.test.ts` (5 occurrences)
- Modify: `apps/api/src/test/inventory/issuance/rm/issuance.rbac.test.ts` (2 occurrences)
- Modify: `apps/api/src/test/inventory/rm/rm.service.test.ts` (19 occurrences)
- Modify: `apps/api/src/test/inventory/rm/sheet/sheet.service.test.ts:1 occurrence`
- Modify: `apps/api/src/test/inventory/rm/import/import.service.test.ts` (4 occurrences)
- Modify: `apps/api/src/test/inventory/rm/sheet/sheet.utils.test.ts` (4 occurrences)
- Modify: `apps/api/src/test/inventory/rm/import/import.worker.test.ts` (13 occurrences)
- Modify: `apps/api/src/test/migration/unified-issuance.test.ts:102`

- [ ] **Step 1: Run the rename sweep**

From the repo root:
```bash
FILES="apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts \
apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts \
apps/api/src/test/inventory/issuance/fg/channel.service.test.ts \
apps/api/src/test/inventory/issuance/rm/import/import.service.test.ts \
apps/api/src/test/inventory/issuance/rm/issuance.routes.test.ts \
apps/api/src/test/inventory/rm/rm.routes.test.ts \
apps/api/src/test/inventory/issuance/rm/issuance.rbac.test.ts \
apps/api/src/test/inventory/rm/rm.service.test.ts \
apps/api/src/test/inventory/rm/sheet/sheet.service.test.ts \
apps/api/src/test/inventory/rm/import/import.service.test.ts \
apps/api/src/test/inventory/rm/sheet/sheet.utils.test.ts \
apps/api/src/test/inventory/rm/import/import.worker.test.ts \
apps/api/src/test/migration/unified-issuance.test.ts"
sed -i '' 's/is_can_forecast/is_others/g' $FILES
sed -i '' 's/canForecast/others/g; s/CAN FORECAST/OTHERS/g' $FILES
```

- [ ] **Step 2: Review the diff manually**

```bash
git diff $FILES
```
Read every hunk — confirm each is a straight identifier/label rename with no other side effect (e.g. a test description string like `"filters is_can_forecast:true"` should now read `"filters is_others:true"`; a raw-SQL string like `WHERE "is_can_forecast" IS DISTINCT FROM false` should now read `WHERE "is_others" IS DISTINCT FROM false`).

- [ ] **Step 3: Verify no `is_can_forecast`/`canForecast`/`CAN FORECAST` remains anywhere in `apps/api`**

```bash
grep -rn "is_can_forecast\|canForecast\|CAN FORECAST" apps/api/src --include="*.ts"
```
Expected: no output.

- [ ] **Step 4: Run the full backend test suite**

From `apps/api/`:
```bash
bun test
```
Expected: PASS (all suites green — this also exercises every file touched in Tasks 3-6).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/test
git commit -m "test(api): rename RM is_can_forecast to is_others across test fixtures"
```

---

### Task 8: Frontend shared-adjacent rename (`rm.schema.ts`, `rm.service.ts`)

**Files:**
- Modify: `apps/web/src/features/inventory/rm/rm.schema.ts:12`
- Modify: `apps/web/src/features/inventory/rm/rm.service.ts:27`

- [ ] **Step 1: Edit `rm.schema.ts` — `QueryRMDTO` (line 12)**

```ts
    is_can_forecast?: boolean;
```
→
```ts
    is_others?: boolean;
```

- [ ] **Step 2: Edit `rm.service.ts` — `toParams` (line 27)**

```ts
    is_can_forecast: q.is_can_forecast,
```
→
```ts
    is_others: q.is_others,
```

- [ ] **Step 3: Typecheck**

From `apps/web/`:
```bash
bun run check:conventions && bun run typecheck
```
Expected: FAIL at this point (consumers in Task 9/10 still reference `is_can_forecast`) — that's expected mid-sequence; this step is a checkpoint, not a gate. Proceed to Task 9.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/features/inventory/rm/rm.schema.ts apps/web/src/features/inventory/rm/rm.service.ts
git commit -m "feat(web): rename RM is_can_forecast to is_others in query schema/service"
```

---

### Task 9: Frontend forms + table + bulk actions

**Files:**
- Modify: `apps/web/src/features/inventory/rm/components/form/create.tsx:42,110-111`
- Modify: `apps/web/src/features/inventory/rm/components/form/edit.tsx:46,66,133-134`
- Modify: `apps/web/src/features/inventory/rm/components/table/columns.tsx:89-100`
- Modify: `apps/web/src/features/inventory/rm/components/index.tsx:268,278`

- [ ] **Step 1: Edit `create.tsx` — default value (line 42)**

```ts
            is_can_forecast: false,
```
→
```ts
            is_others: false,
```

- [ ] **Step 2: Edit `create.tsx` — checkbox (lines 110-111)**

```tsx
                    <Checkbox id="rm-create-forecast" checked={form.watch("is_can_forecast")} onCheckedChange={(v) => form.setValue("is_can_forecast", v === true)} />
                    <label htmlFor="rm-create-forecast" className="text-xs font-bold text-muted-foreground cursor-pointer">Dapat digunakan untuk forecasting RM Issuance</label>
```
→
```tsx
                    <Checkbox id="rm-create-others" checked={form.watch("is_others")} onCheckedChange={(v) => form.setValue("is_others", v === true)} />
                    <label htmlFor="rm-create-others" className="text-xs font-bold text-muted-foreground cursor-pointer">Others — dapat digunakan untuk RM Issuance</label>
```

- [ ] **Step 3: Edit `edit.tsx` — default value (line 46) and reset (line 66)**

```ts
            is_can_forecast: false,
```
→
```ts
            is_others: false,
```

```ts
                is_can_forecast: rm.is_can_forecast ?? false,
```
→
```ts
                is_others: rm.is_others ?? false,
```

- [ ] **Step 4: Edit `edit.tsx` — checkbox (lines 133-134)**

```tsx
                    <Checkbox id="rm-edit-forecast" checked={form.watch("is_can_forecast")} onCheckedChange={(v) => form.setValue("is_can_forecast", v === true)} />
                    <label htmlFor="rm-edit-forecast" className="text-xs font-bold text-muted-foreground cursor-pointer">Dapat digunakan untuk forecasting RM Issuance</label>
```
→
```tsx
                    <Checkbox id="rm-edit-others" checked={form.watch("is_others")} onCheckedChange={(v) => form.setValue("is_others", v === true)} />
                    <label htmlFor="rm-edit-others" className="text-xs font-bold text-muted-foreground cursor-pointer">Others — dapat digunakan untuk RM Issuance</label>
```

- [ ] **Step 5: Edit `columns.tsx` — the forecast column (lines 89-100)**

```tsx
    {
        id: "is_can_forecast",
        header: () => <span className="text-[9px] font-black uppercase">FORECAST</span>,
        cell: ({ row }) =>
            row.original.is_can_forecast ? (
                <span className="rounded-full px-2 py-0.5 text-[9px] font-black border uppercase tracking-widest bg-success/10 text-success border-success/25">
                    AKTIF
                </span>
            ) : (
                <span className="rounded-full px-2 py-0.5 text-[9px] font-black border uppercase tracking-widest bg-muted text-muted-foreground border-border">
                    NONAKTIF
                </span>
            ),
    },
```
→
```tsx
    {
        id: "is_others",
        header: () => <span className="text-[9px] font-black uppercase">OTHERS</span>,
        cell: ({ row }) =>
            row.original.is_others ? (
                <span className="rounded-full px-2 py-0.5 text-[9px] font-black border uppercase tracking-widest bg-success/10 text-success border-success/25">
                    AKTIF
                </span>
            ) : (
                <span className="rounded-full px-2 py-0.5 text-[9px] font-black border uppercase tracking-widest bg-muted text-muted-foreground border-border">
                    NONAKTIF
                </span>
            ),
    },
```

- [ ] **Step 6: Edit `components/index.tsx` — bulk action buttons (lines 268, 278)**

```tsx
                                        onClick={() => bulkForecast.mutate({ slugs: selectedSlugs, is_can_forecast: true })}
                                    >
                                        <ToggleLeft className="h-3.5 w-3.5 mr-1.5" />
                                        {bulkForecast.isPending ? "Memproses..." : "Aktifkan Forecast"}
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-8 text-xs font-bold text-foreground hover:bg-muted"
                                        disabled={bulkForecast.isPending}
                                        onClick={() => bulkForecast.mutate({ slugs: selectedSlugs, is_can_forecast: false })}
                                    >
                                        <ToggleLeft className="h-3.5 w-3.5 mr-1.5" />
                                        {bulkForecast.isPending ? "Memproses..." : "Nonaktifkan Forecast"}
```
→
```tsx
                                        onClick={() => bulkForecast.mutate({ slugs: selectedSlugs, is_others: true })}
                                    >
                                        <ToggleLeft className="h-3.5 w-3.5 mr-1.5" />
                                        {bulkForecast.isPending ? "Memproses..." : "Tandai Others"}
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-8 text-xs font-bold text-foreground hover:bg-muted"
                                        disabled={bulkForecast.isPending}
                                        onClick={() => bulkForecast.mutate({ slugs: selectedSlugs, is_others: false })}
                                    >
                                        <ToggleLeft className="h-3.5 w-3.5 mr-1.5" />
                                        {bulkForecast.isPending ? "Memproses..." : "Batal Others"}
```

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/inventory/rm/components/form/create.tsx apps/web/src/features/inventory/rm/components/form/edit.tsx apps/web/src/features/inventory/rm/components/table/columns.tsx apps/web/src/features/inventory/rm/components/index.tsx
git commit -m "feat(web): rename RM is_can_forecast to is_others in RM master form/table/bulk-actions"
```

---

### Task 10: Frontend Issuance RM picker rename

**Files:**
- Modify: `apps/web/src/features/inventory/issuance/rm/components/form/rm-picker.tsx:32`

- [ ] **Step 1: Edit `rm-picker.tsx` line 32**

```ts
        inventoryRmQueries.list({ search: debounced || undefined, take: 50, sortBy: "name", sortOrder: "asc", page: 1, is_can_forecast: true }),
```
→
```ts
        inventoryRmQueries.list({ search: debounced || undefined, take: 50, sortBy: "name", sortOrder: "asc", page: 1, is_others: true }),
```

- [ ] **Step 2: Typecheck the whole FE**

From `apps/web/`:
```bash
bun run check:conventions && bun run check:arch && bun run typecheck
```
Expected: PASS — this is the first point where every FE consumer of `QueryRMDTO`/`RequestRMDTO`/`ResponseRMDTO`/`RequestRMBulkForecastDTO` has been renamed (Tasks 8-10 combined), so the typecheck that was expected to fail at the end of Task 8 should now be clean.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/features/inventory/issuance/rm/components/form/rm-picker.tsx
git commit -m "feat(web): re-point Issuance RM picker filter to is_others"
```

---

### Task 11: Frontend test rename

**Files:**
- Modify: `apps/web/src/test/inventory/rm/rm.schema.test.ts:16`
- Modify: `apps/web/src/test/inventory/rm/components/form/edit.test.tsx:14`

- [ ] **Step 1: Edit `rm.schema.test.ts` line 16**

```ts
        is_can_forecast: false,
```
→
```ts
        is_others: false,
```

- [ ] **Step 2: Edit `edit.test.tsx` line 14**

```tsx
    useInventoryRM: () => ({ rm: { name: "Kain Katun", slug: "kain-katun", unit: "Meter", suppliers: [], is_can_forecast: true, z_value: 1.8 } }),
```
→
```tsx
    useInventoryRM: () => ({ rm: { name: "Kain Katun", slug: "kain-katun", unit: "Meter", suppliers: [], is_others: true, z_value: 1.8 } }),
```

- [ ] **Step 3: Verify no `is_can_forecast`/`canForecast` remains anywhere in `apps/web`**

```bash
grep -rn "is_can_forecast\|canForecast" apps/web/src --include="*.ts" --include="*.tsx"
```
Expected: no output.

- [ ] **Step 4: Run the full frontend test suite**

From `apps/web/`:
```bash
bun run test
```
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/test/inventory/rm/rm.schema.test.ts apps/web/src/test/inventory/rm/components/form/edit.test.tsx
git commit -m "test(web): rename RM is_can_forecast to is_others in test fixtures"
```

---

### Task 12: Full verification

**Files:** none (verification only)

- [ ] **Step 1: Repo-wide grep — confirm zero remaining references**

```bash
grep -rn "is_can_forecast\|canForecast\|CAN FORECAST" apps apps/api/dist packages --include="*.ts" --include="*.tsx" --include="*.prisma" 2>/dev/null | grep -v node_modules
```
Expected: no output (the `apps/api/dist` build artifact will still contain stale references until the next build — that's fine, it's regenerated, not source).

- [ ] **Step 2: Backend gate**

From `apps/api/`:
```bash
bun run gate
```
Expected: PASS (`check:conventions` + `check:arch` + `typecheck`).

- [ ] **Step 3: Frontend gate**

From `apps/web/`:
```bash
bun run gate
```
Expected: PASS (`check` + `vitest run`).

- [ ] **Step 4: Shared package gate**

From `packages/shared/`:
```bash
bun run gate
```
Expected: PASS (`tsc --noEmit` + `bun test`).

- [ ] **Step 5: Backend full test suite (integration, real Postgres)**

From `apps/api/`:
```bash
bun run test
```
Expected: PASS — this is the definitive check that the migration (Task 1) + every service/route change (Tasks 3-6) work together against a real test DB.

- [ ] **Step 6: Manual smoke — Forecast RM shows RM regardless of `is_others`**

Start the dev stack (`bun run dev` from repo root or per-app), open Forecast RM in the browser, and confirm:
- An RM with `is_others: false` still appears in the Forecast RM list/run.
- RM master data (`/inventory/rm`) shows the renamed "OTHERS" column and the create/edit form shows the renamed "Others" checkbox.
- RM Issuance's RM picker only offers RM with `is_others: true`; attempting to record issuance for an `is_others: false` RM (e.g. via API) still returns `RM_NOT_FORECASTABLE`.

- [ ] **Step 7: Commit (only if Step 6 surfaced fixup edits — otherwise nothing to commit)**

If manual smoke testing required any fixes, commit them with a `fix(rm):` message describing what was wrong. If no fixes were needed, skip this step — Task 11's commit is the last one.

---

## Self-Review Notes

- **Spec coverage:** All 5 numbered decisions in the spec map to tasks — (1) DB rename → Task 1-2; (2) Forecast RM ungated → Task 5; (3) Issuance re-pointed → Task 6; (4) RM master UI/CRUD renamed → Tasks 3-4, 8-11; (5) new calc logic is explicitly out of scope, no task implements it.
- **Non-goals honored:** no task renames the `/forecast-eligibility` route, `setForecastEligibility`/`bulkForecast` names, or `RM_NOT_FORECASTABLE` code — verified by name in every relevant step.
- **Type consistency:** `is_others` (not `isOthers`/`is_is_others`) used consistently as the field name across every layer (DB column → Prisma field → Zod schema → service param → controller body → FE query/form field). The one internal param rename (`isCanForecast` → `isOthers` in `setForecastEligibility`) is contained to Task 3 Step 5 and doesn't leak into any external contract.
