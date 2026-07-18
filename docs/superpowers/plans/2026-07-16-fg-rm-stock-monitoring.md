# FG Stock + RM Stock Monitoring — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement FG Stock and RM Stock monitoring (list, summary, adjust) across the monorepo — shared schemas, BE API endpoints, and FE UI.

**Architecture:** Two parallel domains (FG + RM) under `inventory/{fg,rm}/stock/`. Shared Zod schemas in `@erp/shared` enable parallel BE+FE development. Service layer with `$transaction` for adjust. FE imports schemas directly from `@erp/shared` with no local mirror.

**Execution order — read before dispatching:** the shared schema (Task-less, already
committed) is the only real fork point. Task numbers below are sequential *within* a
track for readability, not a global chain — do NOT gate FE tasks behind Task 0 (DB) or
behind any BE task. Three tracks run fully in parallel from the start:

```
Shared schema (@erp/shared) — DONE, already committed
        │
   ┌────┴─────────────────────────┐
   ▼                                ▼
BE track                          FE track — starts immediately, zero DB dependency
Task 0 (DB) ← gate, BE-only         │
   │                              ┌─┴─┐
   ├─ Task 1→2→3→4 (BE FG)        ▼   ▼
   └─ Task 5 (BE RM)          Task 6→7→8   Task 9
                               (FE FG)     (FE RM)
```

- **Track BE:** Task 0 sequential first (DB migration + `prisma generate` — Task 1+
  needs `prisma.fGStock`/`prisma.rMStock` client types). After Task 0: Task 1→2→3→4
  (FG) and Task 5 (RM) are file-disjoint (`fg/stock/*` vs `rm/stock/*`) — safe parallel.
- **Track FE:** Task 6→7→8 (FG) and Task 9 (RM) start immediately, no wait on Task 0
  or any BE task — FE only imports `@erp/shared`, never `apps/api`. File-disjoint
  from each other (`fg/stock/*` vs `rm/stock/*`) — safe parallel.
- **Integration gate:** after all tracks land, run `turbo run gate --filter=@erp/api --filter=@erp/web`
  before `requesting-code-review` — this is the first point BE and FE are validated
  together (FE hitting a live BE endpoint), not a dependency for starting work.

See root `.claude/CLAUDE.md` § "Contract-First Fork Point" for the project-wide rule this follows.

**Tech Stack:** Prisma (PostgreSQL), Hono (BE), TanStack Start + TanStack Query + React 19 (FE), Bun, Zod.

**SOP addendum:** Paginated list wrapper (`ResponseFGStockListSchema` = `{ items, total, page, take, query }`) is allowed in shared schema as shared BE↔FE contract — this is a narrow exception to R005's "no derived exports" rule.

## Global Constraints

Gate rules carried from the design spec's SOP Compliance section (§9) — apply to every task below:

- **R002** — every mutating handler (`adjustHandler`) calls `logActivity` with real interpolated data (`fg_code`/`location_code`, not placeholder text) after service success.
- **R003** — `adjust()` wraps location/FG validation + movement create + stock upsert in one `prisma.$transaction`.
- **R004** — all handlers return `sendSuccess(c, data, status)`, never raw `c.json`.
- **R005 + Iron Law** — schema exports exactly the base pairs (Query/Request/Response + DTO) per `backend-schema-dto`; `ResponseFGStockListSchema`/`ResponseRMStockListSchema` are the one documented addendum, no other derived exports.
- **R006** — route files `export default`.
- **R007** — `adjust()` upsert wrapped in try/catch mapping P2002/P2025 via `prisma-errors.ts`.
- **D1** — only `stock.service.ts` imports `config/prisma.ts`.
- **Race safety** — `adjust()` MUST row-lock via `SELECT ... FOR UPDATE` (raw, parameterized, inside `$transaction`) before computing `qty_after`. A plain `findUnique` → `upsert` is a lost-update bug under concurrent adjusts to the same `(fg_id/rm_id, location_id)` — see Task 3.
- **Sort safety** — `sortBy` enum excludes `"total"` (not a FinishGood/RawMaterial column); never wire an enum value into `orderBy` that isn't a real DB column.
- **Hook naming** — FE hooks carry the entity prefix (`useFGStock*`, `useRMStock*`), per `frontend-query-hooks` sub-module convention — no generic `useStock*`.
- **RBAC FE wiring** — every FE route entry gates via `beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.inventory.{fgRead,rmRead})` (`@/features/auth/require-permission`); every write-only control (Adjust button) wraps in `<Can perm={PERMISSIONS.inventory.{fgWrite,rmWrite}}>` (`@/components/auth/can`); sidebar entry added in `sidebar.config.ts` with matching `perm:` — mirrors the existing pattern in `apps/web/src/app/(application)/inventory/fg/index.tsx:13` and `apps/web/src/features/inventory/fg/components/index.tsx:110-133`. BE already reuses `inventory:{fg,rm}:{read,write}` (no new permission keys) — see Task 4/Task 5 routes.
- **Migration prerequisite** — `FinishGood`/`RawMaterial` need reciprocal relation fields (`fg_stocks`/`rm_stocks`) added before `FGStock`/`RMStock` relations validate — see Task 0 Step 1.
- **Testing** — every service test file includes a race-condition case (2 parallel `adjust()` calls, assert no lost update), per `backend-testing`.

---

## File Map

### Shared schemas (DONE — already created)
- `packages/shared/src/inventory/fg/stock/stock.schema.ts`
- `packages/shared/src/inventory/rm/stock/stock.schema.ts`

### Database
- Modify: `apps/api/prisma/schema.prisma` — add `MovementEntityType`, `MovementType` enums + `FGStock`, `RMStock`, `StockMovement` models
- Create: `prisma/migrations/<ts>_stock_fg_rm_init/migration.sql` (auto-generated)

### BE — FG Stock domain
| File | Action |
|------|--------|
| `apps/api/src/modules/application/inventory/fg/stock/stock.schema.ts` | Create — re-export from `@erp/shared` |
| `apps/api/src/modules/application/inventory/fg/stock/stock.service.ts` | Create — list, summary, adjust |
| `apps/api/src/modules/application/inventory/fg/stock/stock.controller.ts` | Create — thin handler delegation |
| `apps/api/src/modules/application/inventory/fg/stock/stock.route.ts` | Create — Hono router + validate |
| Modify: `apps/api/src/modules/application/inventory/fg/fg.route.ts` | Add `.route("/stock", fgStockRoute)` |
| `apps/api/src/test/inventory/fg/stock/stock.service.test.ts` | Create — unit tests |
| `apps/api/src/test/inventory/fg/stock/stock.routes.test.ts` | Create — integration tests |

### BE — RM Stock domain
Same as FG, mirror `fg` → `rm` in path and content.

### FE — FG Stock domain
| File | Action |
|------|--------|
| `apps/web/src/features/inventory/fg/stock/stock.service.ts` | Create — apiFetch calls |
| `apps/web/src/features/inventory/fg/stock/stock.queries.ts` | Create — queryOptions factory |
| `apps/web/src/features/inventory/fg/stock/use.stock.ts` | Create — 5-way hooks |
| `apps/web/src/features/inventory/fg/stock/components/index.tsx` | Create — StockList page |
| `apps/web/src/features/inventory/fg/stock/components/stock-summary.tsx` | Create — KPI cards |
| `apps/web/src/features/inventory/fg/stock/components/adjust-dialog.tsx` | Create — adjust form dialog |
| `apps/web/src/features/inventory/fg/stock/components/table/columns.tsx` | Create — ColumnDef |
| `apps/web/src/app/(application)/inventory/fg/stock/index.tsx` | Create — route entry |

### FE — RM Stock domain
Same as FG, mirror `fg` → `rm`, `fg_id` → `rm_id`, `code` → `barcode`.

---

## Tasks

### TASK 0: Database — Prisma models + migration

**REQUIRED SKILL:** `backend-database`

**Files:**
- Modify: `apps/api/prisma/schema.prisma`
- Auto-generated: `prisma/migrations/<ts>_stock_fg_rm_init/`

- [ ] **Step 1: Add enums + models to schema.prisma, plus reciprocal relations**

**First**, add the back-relation fields Prisma requires on the existing models (one-sided
`@relation` is rejected by `prisma validate`):

```prisma
// In model FinishGood (schema.prisma:236-239), add to the relations block:
  fg_stocks      FGStock[]

// In model RawMaterial (schema.prisma:452-454), add to the relations block:
  rm_stocks      RMStock[]
```

**Then**, add these **before** the closing of the file (before `model SupplierMaterial`):

```prisma
enum MovementEntityType { FG RM }
enum MovementType { IN OUT CORRECTION }

model FGStock {
  id          Int      @id @default(autoincrement())
  fg_id       String   @db.VarChar(36)
  location_id String   @db.VarChar(255)
  qty         Int      @default(0)
  qty_before  Int      @default(0)
  updated_by  String?  @db.VarChar(100)
  updated_at  DateTime @updatedAt

  fg FinishGood @relation(fields: [fg_id], references: [id], onDelete: Cascade)

  @@unique([fg_id, location_id])
  @@index([location_id, fg_id])
  @@index([updated_at])
  @@map("fg_stocks")
}

model RMStock {
  id          Int           @id @default(autoincrement())
  rm_id       String        @db.VarChar(36)
  location_id String        @db.VarChar(255)
  qty         Decimal       @default(0) @db.Decimal(18, 2)
  qty_before  Decimal       @default(0) @db.Decimal(18, 2)
  updated_by  String?       @db.VarChar(100)
  updated_at  DateTime      @updatedAt

  rm RawMaterial @relation(fields: [rm_id], references: [id], onDelete: Cascade)

  @@unique([rm_id, location_id])
  @@index([location_id, rm_id])
  @@index([updated_at])
  @@map("rm_stocks")
}

model StockMovement {
  id               Int              @id @default(autoincrement())
  entity_type      MovementEntityType
  entity_id        String           @db.VarChar(36)
  location_id      String           @db.VarChar(255)
  type             MovementType
  qty              Decimal          @db.Decimal(18, 2)
  qty_before       Decimal          @db.Decimal(18, 2)
  qty_after        Decimal          @db.Decimal(18, 2)
  reason           String           @db.VarChar(255)
  correction_of_id Int?
  ref_type         String?          @db.VarChar(50)
  ref_id           Int?
  created_by       String           @db.VarChar(100)
  created_at       DateTime         @default(now())

  correction_of StockMovement?  @relation("MovementCorrection", fields: [correction_of_id], references: [id])
  corrections   StockMovement[] @relation("MovementCorrection")

  @@index([entity_type, entity_id])
  @@index([entity_type, entity_id, created_at])
  @@index([location_id])
  @@index([correction_of_id])
  @@map("stock_movements")
}
```

- [ ] **Step 2: Generate migration**

Run:
```bash
cd apps/api
bunx prisma migrate dev --name stock_fg_rm_init --create-only
```

Verify the migration SQL looks correct. Then:

```bash
bunx prisma migrate dev
bunx prisma generate
```

- [ ] **Step 3: Commit**

```bash
git add apps/api/prisma/schema.prisma apps/api/prisma/migrations/
git commit -m "feat(db): add FGStock, RMStock, StockMovement models"
```

---

### TASK 1: BE FG Stock — Schema re-export

**REQUIRED SKILL:** `backend-schema-dto`

**Files:**
- Create: `apps/api/src/modules/application/inventory/fg/stock/stock.schema.ts`
- Create: `apps/api/src/test/inventory/fg/stock/stock.service.test.ts` (test file skeleton)

- [ ] **Step 1: Create FG Stock schema re-export**

```ts
// apps/api/src/modules/application/inventory/fg/stock/stock.schema.ts
export * from "@erp/shared/inventory/fg/stock/stock.schema";
```

- [ ] **Step 2: Create unit test file skeleton**

```ts
// apps/api/src/test/inventory/fg/stock/stock.service.test.ts
import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as stockService from "../../../../modules/application/inventory/fg/stock/stock.service.js";

const ACTOR = "stock.test@test.local";

beforeEach(async () => {
    // Cleanup test data
    await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
    await prisma.fGStock.deleteMany();
});

afterEach(async () => {
    await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
    await prisma.fGStock.deleteMany();
});

describe("stockService.list", () => {
    test.todo("returns empty list when no FG exist");
    test.todo("returns paginated list with correct total");
    test.todo("filters by search on FG code/name");
    test.todo("filters by location_id");
    test.todo("sorts by total/name/code/updated_at");
});

describe("stockService.summary", () => {
    test.todo("returns zero counts when no stock exists");
    test.todo("returns correct total_qty, total_skus, total_locations");
});

describe("stockService.adjust", () => {
    test.todo("creates FGStock + movement on first IN (lazy seed)");
    test.todo("updates FGStock on subsequent IN");
    test.todo("reduces FGStock on OUT (allows negative)");
    test.todo("throws 400 for invalid location_id");
    test.todo("throws 400 for soft-deleted FG");
    test.todo("tracks qty_before correctly");
    test.todo("sets updated_by from actorEmail");
});
```

- [ ] **Step 3: Run test to verify it fails (empty — no service yet)**

```bash
cd apps/api
bun test src/test/inventory/fg/stock/stock.service.test.ts
```

Expected: failures for `.todo` tests are skipped, but the file should compile. If there's an import error, fix the path.

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/modules/application/inventory/fg/stock/stock.schema.ts apps/api/src/test/inventory/fg/stock/stock.service.test.ts
git commit -m "feat(fg-stock): add schema re-export + test file skeleton"
```

---

### TASK 2: BE FG Stock — Service (list + summary)

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing` (test steps)

**Files:**
- Create: `apps/api/src/modules/application/inventory/fg/stock/stock.service.ts`
- Modify: `apps/api/src/test/inventory/fg/stock/stock.service.test.ts` (fill in tests)

- [ ] **Step 1: Replace TODO tests with actual list/summary tests + implement service**

Write the failing tests first:

```ts
// apps/api/src/test/inventory/fg/stock/stock.service.test.ts — replace TODO blocks

describe("stockService.list", () => {
    test("returns empty list when no FG exist", async () => {
        const result = await stockService.list({ page: 1, take: 25 });
        expect(result.items).toEqual([]);
        expect(result.total).toBe(0);
        expect(result.page).toBe(1);
        expect(result.take).toBe(25);
    });

    test("returns stock with pivot locations when FG have stock", async () => {
        // Seed FG
        const fg = await prisma.finishGood.create({
            data: {
                code: "ST-FG-001", slug: "st-fg-001", name: "Stock Test FG",
                category: { create: { name: "ST-Category" } },
                size: { create: { size: 77701 } },
                unit: { create: { name: "PCS" } },
            },
        });
        // test/setup.ts does not seed warehouses — self-seed like outlet tests do.
        const wh = await prisma.warehouse.upsert({
            where: { slug: "stksvc-wh-fg" },
            update: {},
            create: { slug: "stksvc-wh-fg", name: "STKSVC WH FG", type: ["FINISH_GOODS"], updated_by: ACTOR },
        });

        // Directly seed FGStock + movement to test list
        const qty = 50;
        await prisma.fGStock.create({
            data: { fg_id: fg.id, location_id: wh.id, qty, qty_before: 0, updated_by: ACTOR },
        });
        await prisma.stockMovement.create({
            data: {
                entity_type: "FG", entity_id: fg.id, location_id: wh.id,
                type: "IN", qty, qty_before: 0, qty_after: qty,
                reason: "Opening", created_by: ACTOR,
            },
        });

        const result = await stockService.list({ page: 1, take: 25 });
        expect(result.items.length).toBeGreaterThanOrEqual(1);
        const item = result.items.find((i) => i.fg_id === fg.id);
        expect(item).toBeDefined();
        expect(item!.total).toBe(qty);
        expect(item!.locations[0].qty).toBe(qty);
    });

    test("filters by search on FG code/name", async () => {
        await prisma.finishGood.create({
            data: {
                code: "ST-SRCH-001", slug: "st-srch-001", name: "Searchable FG",
                category: { connect: (await prisma.finishGoodCategory.findFirst())!.id ? undefined : { create: { name: "ST-Cat" } } },
                size: { connect: (await prisma.finishGoodSize.findFirst())!.id ? undefined : { create: { size: 77702 } } },
                unit: { connect: (await prisma.unit.findFirst())!.id ? undefined : { create: { name: "PCS" } } },
            },
        }).catch(() => { /* ignore if already exists */ });

        const result = await stockService.list({ search: "ST-SRCH", page: 1, take: 25 });
        expect(result.items.some((i) => i.code === "ST-SRCH-001")).toBe(true);

        const noMatch = await stockService.list({ search: "ZZZZNOMATCH", page: 1, take: 25 });
        expect(noMatch.items).toEqual([]);
    });
});

describe("stockService.summary", () => {
    test("returns zero counts when no stock exists", async () => {
        await prisma.fGStock.deleteMany();
        const result = await stockService.summary();
        expect(result.total_qty).toBe(0);
        expect(result.total_skus).toBe(0);
        expect(result.total_locations).toBe(0);
    });
});
```

- [ ] **Step 2: Run test to verify it fails (service functions not implemented)**

```bash
cd apps/api
bun test src/test/inventory/fg/stock/stock.service.test.ts
```

Expected: compilation errors (service module no-export / functions not found).

- [ ] **Step 3: Implement list + summary service**

```ts
// apps/api/src/modules/application/inventory/fg/stock/stock.service.ts
import prisma from "../../../../../config/prisma.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import type {
    QueryFGStockDTO,
    RequestAdjustFGStockDTO,
    ResponseFGStockDTO,
    ResponseFGStockListDTO,
    ResponseFGStockSummaryDTO,
    ResponseFGStockAdjustDTO,
} from "./stock.schema.js";

// ─── Helpers ──────────────────────────────────────────────────────

type FGWithStock = {
    fg_id: string;
    code: string;
    name: string;
    total: number;
    locations: { location_id: string; location_code: string; location_name: string; qty: number }[];
    updated_at: Date | null;
};

const pivotStocks = (
    fgs: { id: string; code: string; name: string; updated_at: Date }[],
    stocks: { fg_id: string; location_id: string; qty: number; updated_at: Date }[],
    locationMap: Map<string, { code: string; name: string }>,
    locationFilter?: string,
): FGWithStock[] => {
    const stockByFg = new Map<string, typeof stocks>();
    for (const s of stocks) {
        const list = stockByFg.get(s.fg_id) ?? [];
        list.push(s);
        stockByFg.set(s.fg_id, list);
    }

    return fgs.map((fg) => {
        const fgStocks = stockByFg.get(fg.id) ?? [];
        const filtered = locationFilter
            ? fgStocks.filter((s) => s.location_id === locationFilter)
            : fgStocks;

        const locations = filtered.map((s) => ({
            location_id: s.location_id,
            location_code: locationMap.get(s.location_id)?.code ?? "",
            location_name: locationMap.get(s.location_id)?.name ?? "",
            qty: s.qty,
        }));

        return {
            fg_id: fg.id,
            code: fg.code,
            name: fg.name,
            total: filtered.reduce((sum, s) => sum + s.qty, 0),
            locations,
            updated_at: fgStocks.length > 0
                ? fgStocks.reduce((latest, s) => s.updated_at > latest ? s.updated_at : latest, fgStocks[0].updated_at)
                : null,
        };
    });
};

// ─── List ─────────────────────────────────────────────────────────

export const list = async (
    query: QueryFGStockDTO,
): Promise<ResponseFGStockListDTO> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 25));

    const fgWhere: { deleted_at: null; id?: { in: string[] }; OR?: { code: { contains: string; mode: "insensitive" }; name: { contains: string; mode: "insensitive" } }[] } = {
        deleted_at: null,
    };
    if (query.search) {
        fgWhere.OR = [
            { code: { contains: query.search, mode: "insensitive" } },
            { name: { contains: query.search, mode: "insensitive" } },
        ];
    }

    // location_id filters WHICH FG appear, not just their location breakdown — pre-resolve
    // the set of fg_id that actually have a stock row at this location before paginating.
    if (query.location_id) {
        const fgIdsAtLocation = await prisma.fGStock.findMany({
            where: { location_id: query.location_id },
            select: { fg_id: true },
            distinct: ["fg_id"],
        });
        fgWhere.id = { in: fgIdsAtLocation.map((s) => s.fg_id) };
    }

    // sortBy is one of "code" | "name" | "updated_at" — all real FinishGood columns.
    // "total" is intentionally excluded from the schema enum (see stock.schema.ts) since it's
    // a JS-computed pivot value, not sortable via Prisma orderBy.
    const orderBy: Record<string, "asc" | "desc"> = { [query.sortBy ?? "updated_at"]: query.sortOrder ?? "desc" };

    const [finishGoods, total] = await Promise.all([
        prisma.finishGood.findMany({
            where: fgWhere,
            orderBy,
            skip,
            take,
        }),
        prisma.finishGood.count({ where: fgWhere }),
    ]);

    const fgIds = finishGoods.map((fg) => fg.id);
    let stocks: { fg_id: string; location_id: string; qty: number; updated_at: Date }[] = [];
    const stockWhere: { fg_id: { in: string[] }; location_id?: string } = { fg_id: { in: fgIds } };
    if (query.location_id) stockWhere.location_id = query.location_id;

    if (fgIds.length > 0) {
        stocks = await prisma.fGStock.findMany({
            where: stockWhere,
            select: { fg_id: true, location_id: true, qty: true, updated_at: true },
        });
    }

    // Build location map from all unique location_ids
    const locIds = new Set(stocks.map((s) => s.location_id));
    const warehouses = locIds.size > 0
        ? await prisma.warehouse.findMany({
            where: { id: { in: [...locIds] }, deleted_at: null },
            select: { id: true, slug: true, name: true },
        })
        : [];
    const outlets = locIds.size > 0
        ? await prisma.outlet.findMany({
            where: { id: { in: [...locIds] }, deleted_at: null },
            select: { id: true, code: true, name: true },
        })
        : [];

    const locationMap = new Map<string, { code: string; name: string }>();
    for (const w of warehouses) locationMap.set(w.id, { code: w.slug, name: w.name });
    for (const o of outlets) locationMap.set(o.id, { code: o.code, name: o.name });

    return {
        items: pivotStocks(
            finishGoods as { id: string; code: string; name: string; updated_at: Date }[],
            stocks,
            locationMap,
            query.location_id,
        ),
        total,
        page: Number(query.page ?? 1),
        take,
        query,
    };
};

// ─── Summary ──────────────────────────────────────────────────────

export const summary = async (): Promise<ResponseFGStockSummaryDTO> => {
    const [qtyAgg, skuAgg, locAgg] = await Promise.all([
        prisma.fGStock.aggregate({ _sum: { qty: true } }),
        prisma.fGStock.findMany({ select: { fg_id: true }, distinct: ["fg_id"] }),
        prisma.fGStock.findMany({ select: { location_id: true }, distinct: ["location_id"] }),
    ]);

    return {
        total_qty: qtyAgg._sum.qty ?? 0,
        total_skus: skuAgg.length,
        total_locations: locAgg.length,
    };
};
```

- [ ] **Step 4: Run test — list/summary should pass**

```bash
cd apps/api
bun test src/test/inventory/fg/stock/stock.service.test.ts
```

Expected: list tests + summary tests pass. Adjust tests still `.todo` (skipped).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/inventory/fg/stock/stock.service.ts apps/api/src/test/inventory/fg/stock/stock.service.test.ts
git commit -m "feat(fg-stock): implement list + summary service"
```

---

### TASK 3: BE FG Stock — Service (adjust)

**REQUIRED SKILL:** `backend-service` (raw SQL `FOR UPDATE` + `$transaction` patterns), `backend-testing` (race-condition test)

**Files:**
- Modify: `apps/api/src/modules/application/inventory/fg/stock/stock.service.ts` (add adjust function)
- Modify: `apps/api/src/test/inventory/fg/stock/stock.service.test.ts` (replace TODO adjust tests)

- [ ] **Step 1: Write adjust tests**

```ts
// Replace TODO blocks in stock.service.test.ts

describe("stockService.adjust", () => {
    let fgId: string;
    let locId: string;

    beforeEach(async () => {
        // Seed FG + get WH location
        const fg = await prisma.finishGood.create({
            data: {
                code: `ADJ-FG-${Date.now()}`,
                slug: `adj-fg-${Date.now()}`,
                name: "Adjust Test FG",
                category: { create: { name: "ADJ-Cat" } },
                size: { create: { size: 77601 } },
                unit: { create: { name: "PCS" } },
            },
        });
        fgId = fg.id;
        const wh = await prisma.warehouse.upsert({
            where: { slug: "stksvc-wh-adj" },
            update: {},
            create: { slug: "stksvc-wh-adj", name: "STKSVC WH ADJ", type: ["FINISH_GOODS"], updated_by: ACTOR },
        });
        locId = wh.id;
    });

    test("creates FGStock + movement on first IN (lazy seed)", async () => {
        const result = await stockService.adjust(
            { fg_id: fgId, location_id: locId, mode: "IN", qty: 10, reason: "Opening" },
            ACTOR,
        );

        expect(result.fg_id).toBe(fgId);
        expect(result.qty).toBe(10);
        expect(result.qty_before).toBe(0);
        expect(result.movement_id).toBeGreaterThan(0);

        // Verify FGStock row
        const stock = await prisma.fGStock.findUnique({ where: { fg_id_location_id: { fg_id: fgId, location_id: locId } } });
        expect(stock).not.toBeNull();
        expect(stock!.qty).toBe(10);
        expect(stock!.qty_before).toBe(0);
        expect(stock!.updated_by).toBe(ACTOR);

        // Verify movement
        const mov = await prisma.stockMovement.findUnique({ where: { id: result.movement_id } });
        expect(mov).not.toBeNull();
        expect(mov!.type).toBe("IN");
        expect(mov!.qty.toNumber()).toBe(10);
        expect(mov!.qty_before.toNumber()).toBe(0);
        expect(mov!.qty_after.toNumber()).toBe(10);
    });

    test("updates FGStock on subsequent IN", async () => {
        await stockService.adjust({ fg_id: fgId, location_id: locId, mode: "IN", qty: 10, reason: "First" }, ACTOR);
        const result = await stockService.adjust({ fg_id: fgId, location_id: locId, mode: "IN", qty: 5, reason: "Second" }, ACTOR);

        expect(result.qty).toBe(15);
        expect(result.qty_before).toBe(10);
    });

    test("reduces FGStock on OUT (allows negative)", async () => {
        await stockService.adjust({ fg_id: fgId, location_id: locId, mode: "IN", qty: 5, reason: "First" }, ACTOR);
        const result = await stockService.adjust({ fg_id: fgId, location_id: locId, mode: "OUT", qty: 10, reason: "Oversell" }, ACTOR);

        expect(result.qty).toBe(-5);
        expect(result.qty_before).toBe(5);
    });

    test("throws 400 for invalid location_id", async () => {
        await expect(
            stockService.adjust({ fg_id: fgId, location_id: "00000000-0000-0000-0000-000000000000", mode: "IN", qty: 1, reason: "Test" }, ACTOR),
        ).rejects.toMatchObject({ statusCode: 404 });
    });

    test("race condition: 2 parallel IN adjusts on same fg_id+location_id don't lose an update", async () => {
        await stockService.adjust({ fg_id: fgId, location_id: locId, mode: "IN", qty: 10, reason: "Seed" }, ACTOR);

        await Promise.all([
            stockService.adjust({ fg_id: fgId, location_id: locId, mode: "IN", qty: 5, reason: "Concurrent A" }, ACTOR),
            stockService.adjust({ fg_id: fgId, location_id: locId, mode: "IN", qty: 5, reason: "Concurrent B" }, ACTOR),
        ]);

        const stock = await prisma.fGStock.findUnique({ where: { fg_id_location_id: { fg_id: fgId, location_id: locId } } });
        expect(stock!.qty).toBe(20); // 10 + 5 + 5 — fails at 15 if one update is lost
    });
});
```

- [ ] **Step 2: Run tests to verify they fail (adjust not implemented)**

```bash
cd apps/api
bun test src/test/inventory/fg/stock/stock.service.test.ts
```

Expected: adjust tests fail (import error or function not found).

- [ ] **Step 3: Implement adjust service with $transaction**

```ts
// Add to stock.service.ts

import { isPrismaNotFoundError, isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { NotFoundError, BadRequestError } from "../../../../../lib/errors.js";

// ─── Adjust ───────────────────────────────────────────────────────

export const adjust = async (
    data: RequestAdjustFGStockDTO,
    actorEmail: string,
): Promise<ResponseFGStockAdjustDTO> => {
    try {
        return await prisma.$transaction(async (tx) => {
            // 1. Validate location exists + type allowed
            const wh = await tx.warehouse.findFirst({
                where: { id: data.location_id, type: { has: "FINISH_GOODS" }, deleted_at: null },
            });
            const outlet = wh ? null : await tx.outlet.findFirst({
                where: { id: data.location_id, deleted_at: null },
            });
            if (!wh && !outlet) {
                throw new NotFoundError("Lokasi tidak ditemukan");
            }
            const locationCode = wh?.slug ?? outlet!.code;

            // 2. Validate FG exists and not soft-deleted
            const fg = await tx.finishGood.findFirst({
                where: { id: data.fg_id, deleted_at: null },
            });
            if (!fg) {
                throw new BadRequestError("FG tidak ditemukan / sudah dihapus");
            }

            // 3. Row-lock current stock (lazy seed = 0). Plain findUnique here would race:
            // two concurrent adjusts on the same (fg_id, location_id) could both read the
            // same qty and overwrite each other (lost update) — default Postgres isolation
            // (Read Committed) does NOT serialize this for us. FOR UPDATE locks the row (if
            // it exists) for the duration of the transaction so the second adjust blocks
            // until the first commits and reads the updated value.
            const locked = await tx.$queryRaw<{ qty: number; qty_before: number }[]>`
                SELECT qty, qty_before FROM fg_stocks
                WHERE fg_id = ${data.fg_id} AND location_id = ${data.location_id}
                FOR UPDATE
            `;
            const qtyBefore = locked[0]?.qty ?? 0;
            const qtyAfter = data.mode === "IN" ? qtyBefore + data.qty : qtyBefore - data.qty;

            // 4. Create stock movement
            const movement = await tx.stockMovement.create({
                data: {
                    entity_type: "FG",
                    entity_id: data.fg_id,
                    location_id: data.location_id,
                    type: data.mode,
                    qty: data.qty,
                    qty_before: qtyBefore,
                    qty_after: qtyAfter,
                    reason: data.reason,
                    created_by: actorEmail,
                },
            });

            // 5. Upsert FGStock. The create branch (first-ever row) can still race between
            // two first-time adjusts — caught below via P2002.
            await tx.fGStock.upsert({
                where: { fg_id_location_id: { fg_id: data.fg_id, location_id: data.location_id } },
                create: {
                    fg_id: data.fg_id,
                    location_id: data.location_id,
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
                fg_id: data.fg_id,
                fg_code: fg.code,
                location_id: data.location_id,
                location_code: locationCode,
                qty: qtyAfter,
                qty_before: qtyBefore,
                movement_id: movement.id,
            };
        });
    } catch (err) {
        if (err instanceof NotFoundError || err instanceof BadRequestError) throw err;
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Data tidak ditemukan");
        if (isPrismaUniqueError(err)) throw new BadRequestError("Konflik data, coba lagi");
        throw err;
    }
};
```

- [ ] **Step 4: Run tests — all should pass**

```bash
cd apps/api
bun test src/test/inventory/fg/stock/stock.service.test.ts
```

Expected: list tests + summary tests + adjust tests all pass.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/inventory/fg/stock/stock.service.ts apps/api/src/test/inventory/fg/stock/stock.service.test.ts
git commit -m "feat(fg-stock): implement adjust with $transaction"
```

---

### TASK 4: BE FG Stock — Controller + Route + Mount + Integration tests

**REQUIRED SKILL:** `backend-controller-routes`, `rbac-permissions` (`requirePerm` wiring), `backend-testing` (integration tests), `backend-security-review` (gate before this task is considered done)

**Files:**
- Create: `apps/api/src/modules/application/inventory/fg/stock/stock.controller.ts`
- Create: `apps/api/src/modules/application/inventory/fg/stock/stock.route.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/fg.route.ts`
- Create: `apps/api/src/test/inventory/fg/stock/stock.routes.test.ts`

- [ ] **Step 1: Write integration test (failing first)**

```ts
// apps/api/src/test/inventory/fg/stock/stock.routes.test.ts
import { describe, test, expect, beforeAll, afterEach } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../../setup.js";
import { ResponseFGStockListSchema } from "@erp/shared/inventory/fg/stock/stock.schema";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const FG_READ_PERMS = ALL_PERMS.filter((p) => p !== "inventory:fg:write" && p !== "inventory:fg:delete");

let superToken: string;
let noPermToken: string;
let readOnlyToken: string;

async function cleanup() {
    await prisma.stockMovement.deleteMany();
    await prisma.fGStock.deleteMany();
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "RT-STK-" } } });
}

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS,
        is_system: true, email: "superadmin@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: [],
        is_system: false, email: "staff@test.local",
    });
    // is_system MUST be false: system claims bypass requirePerm entirely
    // (middleware/permission.ts), so a read-only fixture with is_system: true
    // would never 403.
    readOnlyToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: FG_READ_PERMS,
        is_system: false, email: "superadmin@test.local",
    });
});

afterEach(cleanup);

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });

describe("GET /api/app/inventory/fg/stock", () => {
    test("401 without token", async () => {
        expect((await app.request("/api/app/inventory/fg/stock")).status).toBe(401);
    });

    test("200 returns paginated list", async () => {
        const res = await app.request("/api/app/inventory/fg/stock", { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = await res.json() as any;
        // §C gate 3 (module-documentation): the real serialized response must satisfy the
        // shared contract, not just carry the right property names.
        expect(ResponseFGStockListSchema.safeParse(body.data).success).toBe(true);
    });
});

describe("GET /api/app/inventory/fg/stock/summary", () => {
    test("200 returns summary", async () => {
        const res = await app.request("/api/app/inventory/fg/stock/summary", { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = await res.json() as any;
        expect(body.data).toHaveProperty("total_qty");
        expect(body.data).toHaveProperty("total_skus");
        expect(body.data).toHaveProperty("total_locations");
    });
});

describe("POST /api/app/inventory/fg/stock/adjust", () => {
    test("201 on successful adjust", async () => {
        // Seed FG
        const fgRes = await app.request("/api/app/inventory/fg", {
            method: "POST",
            headers: json(superToken),
            body: JSON.stringify({
                code: "RT-STK-FG", name: "Route Stock FG",
                size: 77501, category: "RT-StkCat", unit: "PCS",
            }),
        });
        const fgBody = await fgRes.json() as any;
        const fgId = fgBody.data.slug; // Wait — FG route uses slug, but stock uses fg_id (UUID)

        // Actually we need the UUID. Let's query it:
        const fg = await prisma.finishGood.findFirst({ where: { code: "RT-STK-FG" } });
        if (!fg) throw new Error("FG not found");

        const wh = await prisma.warehouse.upsert({
            where: { slug: "stkrt-wh-fg" },
            update: {},
            create: { slug: "stkrt-wh-fg", name: "STKRT WH FG", type: ["FINISH_GOODS"], updated_by: "superadmin@test.local" },
        });

        const res = await app.request("/api/app/inventory/fg/stock/adjust", {
            method: "POST",
            headers: json(superToken),
            body: JSON.stringify({
                fg_id: fg.id,
                location_id: wh.id,
                mode: "IN",
                qty: 20,
                reason: "Route test opening",
            }),
        });
        expect(res.status).toBe(201);
        const body = await res.json() as any;
        expect(body.data.fg_id).toBe(fg.id);
        expect(body.data.qty).toBe(20);
    });

    test("403 without inventory:fg:write", async () => {
        const res = await app.request("/api/app/inventory/fg/stock/adjust", {
            method: "POST",
            headers: json(readOnlyToken),
            body: JSON.stringify({ fg_id: "x", location_id: "x", mode: "IN", qty: 1, reason: "Test" }),
        });
        expect(res.status).toBe(403);
    });
});
```

- [ ] **Step 2: Run test to verify it fails (controller/route not created)**

```bash
cd apps/api
bun test src/test/inventory/fg/stock/stock.routes.test.ts
```

Expected: compilation errors (controller/route imports not found).

- [ ] **Step 3: Create controller**

```ts
// apps/api/src/modules/application/inventory/fg/stock/stock.controller.ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated } from "../../../../../lib/validator.js";
import * as stockService from "./stock.service.js";
import type { QueryFGStockDTO, RequestAdjustFGStockDTO } from "./stock.schema.js";
import type { RequestUser } from "../../../../../types/index.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryFGStockDTO>(c, "query");
    const data = await stockService.list(query);
    return sendSuccess(c, data, 200);
};

export const summaryHandler = async (c: Context) => {
    const data = await stockService.summary();
    return sendSuccess(c, data, 200);
};

export const adjustHandler = async (c: Context) => {
    const body = getValidated<RequestAdjustFGStockDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await stockService.adjust(body, actorEmail);
    await logActivity(c, "CREATE",
        `Stock FG ${data.fg_code} @${data.location_code}: ${body.mode} ${body.qty} (${body.reason})`);
    return sendSuccess(c, data, 201);
};
```

- [ ] **Step 4: Create route**

```ts
// apps/api/src/modules/application/inventory/fg/stock/stock.route.ts
import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import { QueryFGStockSchema, RequestAdjustFGStockSchema } from "./stock.schema.js";
import { listHandler, summaryHandler, adjustHandler } from "./stock.controller.js";
import type { RequestUser } from "../../../../../types/index.js";

const fgStockRoute = new Hono<{ Variables: { user: RequestUser } }>();

fgStockRoute.get("/",
    requirePerm("inventory:fg:read"),
    validate("query", QueryFGStockSchema),
    listHandler,
);

fgStockRoute.get("/summary",
    requirePerm("inventory:fg:read"),
    summaryHandler,
);

fgStockRoute.post("/adjust",
    requirePerm("inventory:fg:write"),
    validate("json", RequestAdjustFGStockSchema),
    adjustHandler,
);

export default fgStockRoute;
```

- [ ] **Step 5: Mount in fg.route.ts**

Add these lines to `apps/api/src/modules/application/inventory/fg/fg.route.ts`:

```ts
// Add to imports:
import fgStockRoute from "./stock/stock.route.js";

// Add after sheetRoute + importRoute lines (before /:slug):
fgRoute.route("/stock", fgStockRoute);
```

- [ ] **Step 6: Run integration tests**

```bash
cd apps/api
bun test src/test/inventory/fg/stock/stock.routes.test.ts
```

If the `GET /stock` tests fail because there's no `sendSuccess` matching, check the response shape. The test expects `body.data.items` — if your `sendSuccess` wraps differently, adjust assertions.

If the adjust test's FG lookup via API doesn't return UUID, streamline by seeding FG with `prisma.finishGood.create` directly in the test's `beforeAll`/`beforeEach`.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/application/inventory/fg/stock/stock.controller.ts apps/api/src/modules/application/inventory/fg/stock/stock.route.ts apps/api/src/modules/application/inventory/fg/fg.route.ts apps/api/src/test/inventory/fg/stock/stock.routes.test.ts
git commit -m "feat(fg-stock): add controller, route, mount, integration tests"
```

---

### TASK 5: BE RM Stock — Mirror Tasks 1–4

**REQUIRED SKILL:** `backend-schema-dto`, `backend-service`, `backend-controller-routes`, `rbac-permissions`, `backend-testing`, `backend-security-review` (same set as Tasks 1–4, mirrored)

**Pattern:** Same as FG Stock with these substitutions:
- `fg` → `rm` in paths and file names
- `FGStock` → `RMStock`, `FinishGood` → `RawMaterial`
- `fg_id` → `rm_id`, `code` → `barcode` (nullable)
- `qty` → Decimal (use `.toNumber()` for comparisons)
- Location guard: RM → `RAW_MATERIAL` only (not Outlet)
- `sortBy` enum: `["barcode", "name", "updated_at"]` (no `"total"` — not a RawMaterial column, see Task 2 fix)
- `QueryFGStockSchema` → `QueryRMStockSchema` (from `@erp/shared`)

- [ ] **Step 1: Create schema re-export, test skeleton, all tests for list+summary+adjust**
  - Include the same race-condition test as FG (`Task 3` — 2 parallel IN adjusts on same `rm_id+location_id`, assert no lost update)

- [ ] **Step 2: Implement RM stock service**
  - `prisma.rMStock` instead of `prisma.fGStock`
  - Location guard: only `RAW_MATERIAL` warehouse types (no Outlet fallback for RM)
  - `barcode` nullable in response
  - `location_id` query filter pre-resolves `rm_id IN (SELECT rm_id FROM rm_stocks WHERE location_id = ?)` before pagination — same as FG (see Task 2 fix)
  - `sortBy` enum has no `"total"` (not a RawMaterial column — see `stock.schema.ts`)

- [ ] **Step 3: Implement RM stock adjust with $transaction**
  - Row-lock via `tx.$queryRaw` `SELECT qty, qty_before FROM rm_stocks WHERE rm_id = ${...} AND location_id = ${...} FOR UPDATE` before computing `qty_after` — same lost-update fix as FG (Task 3), row values are `Decimal` here (`Prisma.Decimal`, convert via `.toNumber()` — no `any`)
  - Response includes `rm_name` (not `barcode` — nullable) + `location_code` for activity log

- [ ] **Step 4: Create RM controller + route + mount in rm.route.ts**
  - Activity log: `` `Stock RM ${data.rm_name} @${data.location_code}: ${body.mode} ${body.qty} (${body.reason})` `` — same fix as FG controller (Task 4), not a literal placeholder

- [ ] **Step 5: Create RM integration tests**

Take the FG tests and adapt them: create RM via `prisma.rawMaterial.create`, self-seed a
`RAW_MATERIAL` warehouse via `prisma.warehouse.upsert` (`test/setup.ts` seeds no warehouses —
same as the FG tests, distinct slug e.g. `stksvc-wh-rm`), use `rm_id` instead of `fg_id`. Include the §C gate-3 parse assertion (`ResponseRMStockListSchema.safeParse(body.data).success === true`) on the 200 list test, same as FG (Task 4 Step 1).

- [ ] **Step 6: Commit**

Use individual commits per layer (schema, service, controller/route) with messages like `feat(rm-stock): implement list + summary service`.

---

### TASK 6: FE FG Stock — Service + Queries

**REQUIRED SKILL:** `frontend-service` (`stock.service.ts`), `frontend-query-hooks` (`stock.queries.ts` queryOptions factory), `frontend-schema-dto` (importing from `@erp/shared`)

**Files:**
- Create: `apps/web/src/features/inventory/fg/stock/stock.service.ts`
- Create: `apps/web/src/features/inventory/fg/stock/stock.queries.ts`

- [ ] **Step 1: Create service**

```ts
// apps/web/src/features/inventory/fg/stock/stock.service.ts
import { apiFetch } from "@/lib/api";
import type {
    QueryFGStockDTO,
    RequestAdjustFGStockDTO,
    ResponseFGStockListDTO,
    ResponseFGStockSummaryDTO,
    ResponseFGStockAdjustDTO,
} from "@erp/shared/inventory/fg/stock/stock.schema";

const BASE = "/inventory/fg/stock";

const toParams = (q: QueryFGStockDTO): Record<string, string | number | boolean | undefined> => ({
    search: q.search,
    location_id: q.location_id,
    page: q.page,
    take: q.take,
    sortBy: q.sortBy,
    sortOrder: q.sortOrder,
});

export const list = (params: QueryFGStockDTO): Promise<ResponseFGStockListDTO> =>
    apiFetch(BASE, { searchParams: toParams(params) });

export const summary = (): Promise<ResponseFGStockSummaryDTO> =>
    apiFetch(`${BASE}/summary`);

export const adjust = (body: RequestAdjustFGStockDTO): Promise<ResponseFGStockAdjustDTO> =>
    apiFetch(`${BASE}/adjust`, { method: "POST", json: body });
```

- [ ] **Step 2: Create queries factory**

```ts
// apps/web/src/features/inventory/fg/stock/stock.queries.ts
import { queryOptions } from "@tanstack/react-query";
import * as stockService from "./stock.service";
import type { QueryFGStockDTO } from "@erp/shared/inventory/fg/stock/stock.schema";

export const stockQueries = {
    list: (params: QueryFGStockDTO) =>
        queryOptions({
            queryKey: ["inventory.fg.stock", params],
            queryFn: () => stockService.list(params),
        }),
    summary: () =>
        queryOptions({
            queryKey: ["inventory.fg.stock.summary"],
            queryFn: () => stockService.summary(),
            staleTime: 30_000,
        }),
};
```

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/features/inventory/fg/stock/stock.service.ts apps/web/src/features/inventory/fg/stock/stock.queries.ts
git commit -m "feat(fg-stock-fe): add service + queries"
```

---

### TASK 7: FE FG Stock — Hooks

**REQUIRED SKILL:** `frontend-query-hooks` (5-way hook split, entity-prefixed naming)

**Files:**
- Create: `apps/web/src/features/inventory/fg/stock/use.stock.ts`

- [ ] **Step 1: Create use.stock.ts (5-way split)**

```ts
// apps/web/src/features/inventory/fg/stock/use.stock.ts
import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { stockQueries } from "./stock.queries";
import * as stockService from "./stock.service";
import type {
    QueryFGStockDTO,
    RequestAdjustFGStockDTO,
    ResponseFGStockAdjustDTO,
} from "@erp/shared/inventory/fg/stock/stock.schema";

const ROUTE_ID = "/(application)/inventory/fg/stock/";
const ROUTE_PATH = "/inventory/fg/stock/";

// Hook names carry the entity prefix (FG) per frontend-query-hooks SOP — sub-module pattern
// is `useProductStock`/`useFormProductStock`, not generic `useStock*`.

// 1. READ — list
export function useFGStockList(params: QueryFGStockDTO) {
    return useQuery(stockQueries.list(params));
}

// 2. READ — summary
export function useFGStockSummary() {
    return useQuery(stockQueries.summary());
}

// 3. WRITE — adjust
export function useFormFGStockAdjust() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: ["inventory.fg.stock"], type: "all" });

    return useMutation<ResponseFGStockAdjustDTO, ApiClientError, RequestAdjustFGStockDTO>({
        mutationKey: ["inventory.fg.stock", "adjust"],
        mutationFn: (body) => stockService.adjust(body),
        onSuccess: () => {
            setNotif({ title: "Adjust Stok FG", message: "Stok berhasil diadjust" });
            invalidate();
        },
    });
}

// 4. TABLE STATE — URL-based
export function useFGStockTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });
    const patch = useCallback(
        (next: Partial<QueryFGStockDTO>) =>
            navigate({
                from: ROUTE_PATH,
                search: (prev: QueryFGStockDTO) => ({ ...prev, ...next }),
            }),
        [navigate],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => {
        patch({ search: debouncedSearch || undefined, page: 1 });
    }, [debouncedSearch, patch]);

    const sortBy = search.sortBy ?? "updated_at";
    const sortOrder = search.sortOrder ?? "desc";
    const onSort = useCallback(
        (key: string) => {
            patch({
                sortBy: key as QueryFGStockDTO["sortBy"],
                sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
                page: 1,
            });
        },
        [sortBy, sortOrder, patch],
    );

    const resetFilters = () => {
        setSearchInput("");
        // location_id counts toward hasActiveFilters, so reset must clear it too.
        patch({ search: undefined, location_id: undefined, sortBy: undefined, sortOrder: undefined, page: 1 });
    };

    const queryParams = useMemo<QueryFGStockDTO>(
        () => ({
            take: search.take ?? 25,
            page: search.page ?? 1,
            search: search.search ?? undefined,
            location_id: search.location_id ?? undefined,
            sortBy,
            sortOrder,
        }),
        [search, sortBy, sortOrder],
    );

    return {
        search: searchInput,
        setSearch: setSearchInput,
        sortBy,
        sortOrder,
        onSort,
        resetFilters,
        queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
        hasActiveFilters: !!searchInput || !!search.location_id,
    };
}

// 5. QUERY WRAPPER
export function useFGStockQuery(params: QueryFGStockDTO) {
    const q = useFGStockList(params);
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

- [ ] **Step 2: Commit**

```bash
git add apps/web/src/features/inventory/fg/stock/use.stock.ts
git commit -m "feat(fg-stock-fe): add hooks (5-way split)"
```

---

### TASK 8: FE FG Stock — Components + Route Entry

**REQUIRED SKILL:** `frontend-ui-design` (table/dialog/KPI cards), `rbac-permissions` (`beforeLoad` guard + `<Can>` wiring + sidebar entry), `frontend-testing` (Step 6)

**Files:**
- Create: `apps/web/src/features/inventory/fg/stock/components/table/columns.tsx`
- Create: `apps/web/src/features/inventory/fg/stock/components/stock-summary.tsx`
- Create: `apps/web/src/features/inventory/fg/stock/components/adjust-dialog.tsx`
- Create: `apps/web/src/features/inventory/fg/stock/components/index.tsx`
- Create: `apps/web/src/app/(application)/inventory/fg/stock/index.tsx`

- [ ] **Step 1: Create table columns**

```tsx
// apps/web/src/features/inventory/fg/stock/components/table/columns.tsx
import { ColumnDef } from "@tanstack/react-table";
import { SortableHeader } from "@/components/ui/table/sortable-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponseFGStockDTO } from "@erp/shared/inventory/fg/stock/stock.schema";

type Props = {
    sortBy: string;
    sortOrder: string;
    onSort: (key: string) => void;
    onAdjust: (fg_id: string) => void;
};

export const FGStockColumns = ({ sortBy, sortOrder, onSort, onAdjust }: Props): ColumnDef<ResponseFGStockDTO>[] => [
    {
        id: "code",
        accessorKey: "code",
        enableHiding: false,
        header: () => <SortableHeader label="FG CODE" sortKey="code" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />,
        cell: ({ row }) => (
            <span className="font-mono font-bold text-sm text-slate-800">{row.original.code}</span>
        ),
    },
    {
        id: "name",
        accessorKey: "name",
        header: () => <SortableHeader label="NAMA" sortKey="name" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />,
        cell: ({ row }) => <span className="text-sm text-slate-700">{row.original.name}</span>,
    },
    {
        id: "locations",
        header: "LOKASI",
        cell: ({ row }) => (
            <div className="flex flex-col gap-0.5">
                {row.original.locations.map((loc) => (
                    <span key={loc.location_id} className="text-[10px] text-slate-500">
                        {loc.location_code}: <span className="font-mono font-bold text-slate-800">{loc.qty}</span>
                        {loc.qty < 0 && (
                            <Badge variant="destructive" className="ml-1 text-[9px] px-1 py-0">oversold</Badge>
                        )}
                    </span>
                ))}
            </div>
        ),
    },
    {
        id: "total",
        // Display-only header — "total" is not in the sortBy enum (JS-computed pivot value,
        // not a DB column), so no SortableHeader/onSort here.
        header: () => <span className="text-[9px] uppercase font-black tracking-widest text-slate-500">TOTAL</span>,
        cell: ({ row }) => (
            <span className={`font-mono font-bold text-sm ${row.original.total < 0 ? "text-red-600" : "text-slate-800"}`}>
                {row.original.total}
            </span>
        ),
    },
    {
        id: "actions",
        header: "AKSI",
        cell: ({ row }) => (
            <Can perm={PERMISSIONS.inventory.fgWrite}>
                <Button
                    variant="outline" size="sm"
                    className="h-7 text-[10px] py-0 px-2 font-bold text-blue-600 hover:bg-blue-50 border-blue-200"
                    onClick={() => onAdjust(row.original.fg_id)}
                >
                    Adjust
                </Button>
            </Can>
        ),
    },
];
```

`<Can>` hides the button entirely for users without `inventory:fg:write` (RM: `inventory:rm:write`) — mirrors `apps/web/src/features/inventory/fg/components/index.tsx:113-133`. BE still enforces via `requirePerm` regardless; this is UX, not the security boundary.

- [ ] **Step 2: Create summary KPI cards**

```tsx
// apps/web/src/features/inventory/fg/stock/components/stock-summary.tsx
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import type { ResponseFGStockSummaryDTO } from "@erp/shared/inventory/fg/stock/stock.schema";

export function FGStockSummary({ data, isLoading }: { data?: ResponseFGStockSummaryDTO; isLoading: boolean }) {
    const items = [
        { label: "Total Qty", value: data?.total_qty ?? 0, color: "emerald" },
        { label: "Total SKUs", value: data?.total_skus ?? 0, color: "blue" },
        { label: "Total Lokasi", value: data?.total_locations ?? 0, color: "amber" },
    ];

    return (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {items.map((item) => (
                <Card key={item.label} className="rounded-md border-border shadow-none">
                    <CardHeader className="pb-2">
                        <div className={`text-[10px] font-black uppercase tracking-widest text-${item.color}-700`}>
                            {item.label}
                        </div>
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold tracking-tight text-slate-800">
                            {isLoading ? "..." : item.value.toLocaleString()}
                        </div>
                    </CardContent>
                </Card>
            ))}
        </div>
    );
}
```

- [ ] **Step 3: Create adjust dialog**

```tsx
// apps/web/src/features/inventory/fg/stock/components/adjust-dialog.tsx
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { RequestAdjustFGStockSchema, type RequestAdjustFGStockDTO } from "@erp/shared/inventory/fg/stock/stock.schema";
import { useFormFGStockAdjust } from "../use.stock";
import { handleApiFormError } from "@/lib/utils/error";
import { Loader2, Save } from "lucide-react";

type Props = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    fgId?: string;
};

export function FGStockAdjustDialog({ open, onOpenChange, fgId }: Props) {
    const { mutateAsync, isPending } = useFormFGStockAdjust();
    const form = useForm<RequestAdjustFGStockDTO>({
        resolver: zodResolver(RequestAdjustFGStockSchema),
        defaultValues: { fg_id: fgId ?? "", location_id: "", mode: "IN", qty: 0, reason: "" },
    });

    // Reset form when fgId changes
    useEffect(() => {
        if (fgId) form.setValue("fg_id", fgId);
    }, [fgId, form]);

    const onSubmit = async (body: RequestAdjustFGStockDTO) => {
        try {
            await mutateAsync(body);
            onOpenChange(false);
            form.reset();
        } catch (err) {
            handleApiFormError(err, form.setError);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle className="text-base font-bold text-slate-800">Adjust Stok FG</DialogTitle>
                </DialogHeader>
                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)}>
                    <div className="space-y-4">
                        <InputForm control={form.control} name="fg_id" label="FG ID" placeholder="UUID" disabled readOnly={!!fgId} />
                        <InputForm control={form.control} name="location_id" label="Lokasi ID" placeholder="UUID" required />
                        <SelectForm control={form.control} name="mode" label="Mode" placeholder="Pilih mode"
                            options={[
                                { value: "IN", label: "IN (Masuk)" },
                                { value: "OUT", label: "OUT (Keluar)" },
                            ]}
                        />
                        <InputForm control={form.control} name="qty" label="Qty" type="number" required />
                        <InputForm control={form.control} name="reason" label="Alasan" placeholder="Wajib diisi" required />
                    </div>
                    <div className="flex gap-2 pt-4 justify-end border-t mt-4">
                        <Button variant="ghost" size="sm" type="button" onClick={() => onOpenChange(false)} className="w-1/4">
                            Batal
                        </Button>
                        <Button size="sm" type="submit" disabled={isPending} className="w-1/2 font-bold">
                            {isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                            Simpan
                        </Button>
                    </div>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
```

Note: The `AdjustDialog` needs `useEffect` imported. Add at the top.

- [ ] **Step 4: Create list page component**

```tsx
// apps/web/src/features/inventory/fg/stock/components/index.tsx
import { useMemo, useState } from "react";
import { Plus, Search, FilterX } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { useFGStockQuery, useFGStockTableState, useFGStockSummary } from "../use.stock";
import { FGStockColumns } from "./table/columns";
import { FGStockSummary } from "./stock-summary";
import { FGStockAdjustDialog } from "./adjust-dialog";

export function FGStockList() {
    usePageTitle("Stok FG");
    const table = useFGStockTableState();
    const { data, meta, isLoading, isFetching } = useFGStockQuery(table.queryParams);
    const summary = useFGStockSummary();
    const [adjustFgId, setAdjustFgId] = useState<string | null>(null);

    const columns = useMemo(
        () => FGStockColumns({ sortBy: table.sortBy, sortOrder: table.sortOrder, onSort: table.onSort, onAdjust: setAdjustFgId }),
        [table.sortBy, table.sortOrder, table.onSort],
    );

    const isTableLoading = isLoading || isFetching;

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        Stok FG
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        Monitor stok Finish Goods per lokasi.
                    </p>
                </div>
            </div>

            <FGStockSummary data={summary.data} isLoading={summary.isLoading} />

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6 space-y-4">
                    <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between bg-slate-50/50 p-4 rounded-md border border-slate-100">
                        <div className="flex flex-1 flex-col md:flex-row items-stretch md:items-center gap-2 min-w-0">
                            <InputGroup className="w-full md:w-72 bg-white">
                                <InputGroupAddon><Search className="h-4 w-4 text-slate-400" /></InputGroupAddon>
                                <InputGroupInput placeholder="Cari FG code / nama..." value={table.search}
                                    className="h-9 text-xs font-medium"
                                    onChange={(e) => table.setSearch(e.target.value)} />
                            </InputGroup>
                            {table.hasActiveFilters && (
                                <Button variant="ghost" size="sm" onClick={table.resetFilters}
                                    className="h-9 px-3 font-bold text-muted-foreground hover:text-foreground">
                                    <FilterX className="h-4 w-4 mr-2" /> Reset
                                </Button>
                            )}
                            {meta?.total !== undefined && (
                                <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap md:ml-2">
                                    <span className="font-bold text-slate-700">{meta.total}</span> SKU
                                </span>
                            )}
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    {isTableLoading ? (
                        <div className="p-6"><TableSkeleton /></div>
                    ) : (
                        <DataTable
                            tableId="fg-stock-table"
                            columns={columns}
                            data={data}
                            page={table.queryParams.page || 1}
                            pageSize={table.queryParams.take || 25}
                            total={meta?.total ?? 0}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                        />
                    )}
                </CardContent>
            </Card>

            <FGStockAdjustDialog
                open={adjustFgId !== null}
                onOpenChange={(open) => { if (!open) setAdjustFgId(null); }}
                fgId={adjustFgId ?? undefined}
            />
        </div>
    );
}
```

- [ ] **Step 5: Create route entry**

```tsx
// apps/web/src/app/(application)/inventory/fg/stock/index.tsx
import { createFileRoute } from "@tanstack/react-router";
import { stockQueries } from "@/features/inventory/fg/stock/stock.queries";
import { QueryFGStockSchema } from "@erp/shared/inventory/fg/stock/stock.schema";
import { FGStockList } from "@/features/inventory/fg/stock/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/inventory/fg/stock/")({
    validateSearch: (search) => QueryFGStockSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.inventory.fgRead),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(stockQueries.list(deps.search)),
    component: () => <FGStockList />,
});
```

Mirrors `apps/web/src/app/(application)/inventory/fg/index.tsx:13` — without this guard, a user lacking `inventory:fg:read` reaches the page shell before the BE call 401s.

- [ ] **Step 5b: Add sidebar menu entry**

In `apps/web/src/components/layout/sidebar.config.ts`, under the "Produk Jadi (FG)" group's `items`, add:

```ts
{ title: "Stok FG", url: "/inventory/fg/stock", icon: Warehouse, perm: PERMISSIONS.inventory.fgRead },
```

(Import `Warehouse` from `lucide-react` if not already imported, or reuse an existing stock/inventory icon already in the file.)

- [ ] **Step 6: Create FE tests (frontend-testing — Vitest + RTL)**

Per design spec §7.3, sibling `__tests__/` directories:

```
apps/web/src/features/inventory/fg/stock/components/__tests__/index.test.tsx
apps/web/src/features/inventory/fg/stock/components/__tests__/adjust-dialog.test.tsx
apps/web/src/features/inventory/fg/stock/components/table/__tests__/columns.test.tsx
```

Cases: `index.test.tsx` — renders summary cards + table rows from mocked `useFGStockQuery`/`useFGStockSummary`; loading skeleton while `isLoading`; empty state. `adjust-dialog.test.tsx` — opens on trigger, submit calls `useFormFGStockAdjust` mutation with correct payload, shows field error via `handleApiFormError` on mocked 400 `ApiClientError`. `columns.test.tsx` — renders "oversold" badge when `qty < 0`, sort header invokes `onSort` with correct key.

Run: `bunx vitest run apps/web/src/features/inventory/fg/stock`

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/app/(application)/inventory/fg/stock/ apps/web/src/features/inventory/fg/stock/components/ apps/web/src/components/layout/sidebar.config.ts
git commit -m "feat(fg-stock-fe): add components + route entry + RBAC wiring + tests"
```

---

### TASK 9: FE RM Stock — Mirror Tasks 6–8

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-ui-design`, `rbac-permissions`, `frontend-testing` (same set as Tasks 6–8, mirrored)

Substitute `fg` → `rm`, `FG` → `RM`, `FinishGood` → `RawMaterial`, `code` → `barcode`.

**Key differences:**
- `from "@erp/shared/inventory/rm/stock/stock.schema"` instead of FG
- Column: `barcode` (nullable) instead of `code`
- `qty` is number (Decimal → .toNumber()) — no `.int()` restriction
- Summary `total_qty` is `number`, not `.int()`
- Location filter: only `RAW_MATERIAL` warehouses

Route entry at `apps/web/src/app/(application)/inventory/rm/stock/index.tsx`.

- [ ] **Step 1: Create RM service + queries**
- [ ] **Step 2: Create RM hooks** — `useRMStockList`, `useRMStockSummary`, `useFormRMStockAdjust`, `useRMStockTableState`, `useRMStockQuery` (entity-prefixed, same fix as Task 7)
- [ ] **Step 3: Create RM components (columns, summary, adjust dialog, list page)** — `columns.tsx` Adjust button wraps in `<Can perm={PERMISSIONS.inventory.rmWrite}>` (same fix as Task 8 Step 1)
- [ ] **Step 4: Create RM route entry** — add `beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.inventory.rmRead)` (same fix as Task 8 Step 5)
- [ ] **Step 4b: Add sidebar menu entry** — in `sidebar.config.ts`, under "Bahan Baku (RM)" group's `items`, add `{ title: "Stok RM", url: "/inventory/rm/stock", icon: Warehouse, perm: PERMISSIONS.inventory.rmRead }` (same fix as Task 8 Step 5b)
- [ ] **Step 5: Create RM FE tests** — mirror Task 8 Step 6: `components/__tests__/index.test.tsx`, `components/__tests__/adjust-dialog.test.tsx`, `components/table/__tests__/columns.test.tsx` under `features/inventory/rm/stock/`
- [ ] **Step 6: Commit** — include `apps/web/src/components/layout/sidebar.config.ts` in the commit's `git add`

---

## Self-Review Checklist

**1. Spec coverage:** Every section of the spec (database, shared schemas, BE service + controller + routes, FE service + queries + hooks + components) maps to at least one task in this plan. The SOP Compliance table's yes-entries (R002, R003, R004, R005, R006, D1, indexes, layer direction, testing) are all enforced by the implementation code in these tasks. ✅

**2. Placeholder scan:** No "TBD", "TODO" (`.todo()` in tests is intentional Bun marker), no "fill in details". All code blocks are complete. ✅

**3. Type consistency:** `QueryFGStockDTO` used consistently across service list params, query params, and hooks. `ResponseFGStockListDTO` has `{ items, total, page, take, query }` everywhere. `RequestAdjustFGStockDTO` with `{ fg_id, location_id, mode, qty, reason }` consistent in service, controller, route, FE service, hooks. `ResponseFGStockAdjustDTO` carries `fg_code`/`location_code` (added for activity log — controller has no other way to log real data). ✅

**4. Post-review fixes (this pass):** Prisma reciprocal relations (`fg_stocks`/`rm_stocks`) added to Task 0; `sortBy` enum drops unsortable `"total"`; `adjust()` row-locks via `SELECT ... FOR UPDATE` instead of plain `findUnique` (lost-update fix, backed by a race-condition test in Task 3 + mirrored in Task 5); `location_id` list filter now pre-resolves matching fg_id/rm_id before pagination instead of only narrowing the per-row breakdown; activity log interpolates real `fg_code`/`location_code` instead of literal `<loc>`; FE hooks renamed to entity-prefixed (`useFGStock*`/`useRMStock*`); FE test steps added to Task 8/9; `Global Constraints` section added carrying the spec's SOP Compliance gate rules. ✅

**6. GAP-review fixes (2026-07-18 second pass):** External gap review verified against the
file. Fixed: **GAP-C1** — `useFGStockTableState.queryParams` now passes `location_id` (and
`resetFilters` clears it, since `hasActiveFilters` counts it); **GAP-M1** — all three test
snippets (Task 2/3/4) self-seed a `FINISH_GOODS` warehouse via `prisma.warehouse.upsert`
instead of `findFirst`+throw (`test/setup.ts` seeds no warehouses), Task 5 notes the RM
mirror; **GAP-M2** — `@@index([location_id])` widened to `@@index([location_id, fg_id])` /
`([location_id, rm_id])` in plan + spec (index-only scan for the location filter's distinct
pre-resolve). Rejected: **GAP-C2** ("no FE RM task") — Task 9 exists below. Deferred:
**GAP-L1** — pg_trgm GIN indexes on `FinishGood`/`RawMaterial` `code`/`name`; master tables
have none today, existing FG/RM list search runs the same unindexed `contains`, so this is a
separate perf feature, not a this-plan gap. **GAP-M3** noted, no action — `sortBy` is enum-typed
in the DTO, so direct service calls from tests are still compile-checked. ✅

**5. Post-review fixes (2026-07-18 discussion pass):** Original plan built BE `requirePerm` gating but omitted the FE half of RBAC entirely — no route `beforeLoad` guard, no `<Can>` wrapper on the Adjust button, no sidebar menu entry, verified missing by diffing against the live pattern in `apps/web/src/app/(application)/inventory/fg/index.tsx` and `apps/web/src/features/inventory/fg/components/index.tsx`. Fixed: Task 8 Step 1 (`<Can perm={PERMISSIONS.inventory.fgWrite}>` around Adjust button), Task 8 Step 5 (`beforeLoad` on route), Task 8 Step 5b (sidebar entry, new step), Task 9 Steps 3/4/4b (RM mirror of the same three fixes), `Global Constraints` (new "RBAC FE wiring" bullet). ✅ `_temp/inventory/monitoring/` docs were reviewed and found stale/superseded (references a nonexistent 2026-05-29 spec, a `StockLocation` FK model this spec deliberately rejected in §2.3, and BE code that does not exist in the repo) — not used as a design input for this plan.
