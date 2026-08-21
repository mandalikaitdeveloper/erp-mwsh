# RM Export Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `visibleColumns` filtering, UTF-8 BOM, and `CURRENCY` + `PRICE IDR` display columns to `GET /api/app/inventory/rm/export`.

**Architecture:** Controller fetches current exchange rates via `exchangeRateService.getLatest()` and passes a `RatesMap` to `rmService.exportCsv(query, rates)`. Service applies `visibleColumns` filter (mirrors `supplier.service.ts` pattern) and prepends UTF-8 BOM to the ExcelJS CSV buffer. No DB migration required — `priceIdr` computed on-the-fly from `SupplierMaterial.unit_price` × rate.

**Tech Stack:** Hono, Prisma, ExcelJS, Zod v4, Bun test (`bun test`), TypeScript strict.

## Global Constraints

- Bun runtime: `bun test`, `rtk tsc --noEmit`
- All DB writes in `prisma.$transaction`; no cross-feature service imports from service layer (SOP S1)
- `visibleColumns` filter must use `Object.hasOwn` type-guard — no `as any`
- BOM: `Buffer.from('﻿', 'utf8')` prepended via `Buffer.concat`
- `toIdr` helper: IDR → price unchanged; USD/CNY/EUR → `price * rates[currency]`; unknown currency → 0
- Exchange rate `getLatest()` throws `ServiceUnavailableError` when no record in DB → propagates as 503; no try/catch added
- Round-trip safe: `CURRENCY`/`PRICE IDR` are display-only — `RMImportRowSchema` ignores them
- No `any`; `as unknown as X` only with `// reason:` comment

---

## File Map

| File                                                           | Action | Responsibility                                                                 |
| -------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------ |
| `src/modules/application/inventory/rm/import/import.schema.ts` | Modify | Add `currency` + `priceIdr` to `RM_EXPORT_DISPLAY_HEADERS`                     |
| `src/modules/application/inventory/rm/rm.schema.ts`            | Modify | Add `visibleColumns` to `QueryRMSchema` + `QueryRMDTO`                         |
| `src/modules/application/inventory/rm/rm.service.ts`           | Modify | New `exportCsv(query, rates)` signature; `visibleColumns` filter; `toIdr`; BOM |
| `src/modules/application/inventory/rm/rm.controller.ts`        | Modify | `exportCsvHandler` fetches rates, passes to service                            |
| `src/test/inventory/rm/rm.service.test.ts`                     | Modify | Update `exportCsv` call with `MOCK_RATES`; add BOM + `visibleColumns` tests    |
| `src/test/inventory/rm/rm.routes.test.ts`                      | Modify | Seed `ExchangeRateHistory`; add `visibleColumns` route test                    |

---

### Task 1: Schema layer — import headers + QueryRMSchema

**Files:**

- Modify: `src/modules/application/inventory/rm/import/import.schema.ts`
- Modify: `src/modules/application/inventory/rm/rm.schema.ts`

**Interfaces:**

- Produces: `RM_EXPORT_DISPLAY_HEADERS` with keys `currency`, `priceIdr`, `updatedBy`; `QueryRMDTO` with `visibleColumns?: string`

- [ ] **Step 1: Update `RM_EXPORT_DISPLAY_HEADERS` in `import/import.schema.ts`**

Find the existing block:

```ts
export const RM_EXPORT_DISPLAY_HEADERS = {
    updatedBy: "UPDATED BY",
} as const;
```

Replace with:

```ts
export const RM_EXPORT_DISPLAY_HEADERS = {
    currency: "CURRENCY",
    priceIdr: "PRICE IDR",
    updatedBy: "UPDATED BY",
} as const;
```

`RM_EXPORT_ALL_HEADERS` and `RM_EXPORT_COLUMN_KEYS` derive automatically via spread + `Object.keys` — no other changes needed in this file.

- [ ] **Step 2: Add `visibleColumns` to `QueryRMSchema` in `rm.schema.ts`**

Find `QueryRMSchema` definition. Add one field before the closing `});`:

```ts
visibleColumns: z.string().trim().optional(),
```

Full updated `QueryRMSchema`:

```ts
export const QueryRMSchema = z.object({
    category_slug: z.string().trim().optional(),
    unit_slug: z.string().trim().optional(),
    supplier_slug: z.string().trim().optional(),
    trash: z.boolean().default(false).optional(),
    page: z.number().int().positive().default(1).optional(),
    take: z.number().int().positive().max(100).default(25).optional(),
    search: z.string().trim().optional(),
    sortBy: z.enum(RM_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    visibleColumns: z.string().trim().optional(),
});
export type QueryRMDTO = z.input<typeof QueryRMSchema>;
```

- [ ] **Step 3: Type-check**

```bash
cd /Users/flamboyan/Documents/api && rtk tsc --noEmit
```

Expected: 0 errors. (If `visibleColumns` is unused in service yet, that's fine — TypeScript won't error on unused schema fields.)

- [ ] **Step 4: Commit**

```bash
git add src/modules/application/inventory/rm/import/import.schema.ts \
        src/modules/application/inventory/rm/rm.schema.ts
git commit -m "feat(rm/export): add visibleColumns to QueryRMSchema, currency+priceIdr to export headers"
```

---

### Task 2: Service — exportCsv redesign (TDD)

**Files:**

- Modify: `src/test/inventory/rm/rm.service.test.ts`
- Modify: `src/modules/application/inventory/rm/rm.service.ts`

**Interfaces:**

- Consumes: `RM_EXPORT_ALL_HEADERS`, `RM_EXPORT_COLUMN_KEYS` from `import/import.schema.ts` (now includes `currency`, `priceIdr`); `QueryRMDTO.visibleColumns`
- Produces: `exportCsv(query: QueryRMDTO, rates: RatesMap): Promise<Buffer>` — exported named function

- [ ] **Step 1: Write failing tests in `rm.service.test.ts`**

Find the existing `describe("rmService.exportCsv", ...)` block (currently ~line 353) and replace it entirely:

```ts
// ── Shared mock rates ──────────────────────────────────────────────────────
const MOCK_RATES = { USD: 16_000, CNY: 2_200, EUR: 17_500 };

describe("rmService.exportCsv", () => {
    test("returns Buffer with UTF-8 BOM as first 3 bytes", async () => {
        await createTestRM();
        const buf = await rmService.exportCsv({}, MOCK_RATES);
        expect(Buffer.isBuffer(buf)).toBe(true);
        expect(buf[0]).toBe(0xef);
        expect(buf[1]).toBe(0xbb);
        expect(buf[2]).toBe(0xbf);
    });

    test("CSV header includes CURRENCY and PRICE IDR", async () => {
        await createTestRM();
        const buf = await rmService.exportCsv({}, MOCK_RATES);
        const text = buf.toString("utf8").replace(/^﻿/, "");
        const header = text.split("\n")[0];
        expect(header).toContain("CURRENCY");
        expect(header).toContain("PRICE IDR");
    });

    test("visibleColumns filters to only requested columns", async () => {
        await createTestRM();
        const buf = await rmService.exportCsv(
            { visibleColumns: "slug,name" },
            MOCK_RATES,
        );
        const text = buf.toString("utf8").replace(/^﻿/, "");
        const header = text.split("\n")[0];
        expect(header).toContain("SLUG");
        expect(header).toContain("MATERIAL NAME");
        expect(header).not.toContain("CATEGORY");
        expect(header).not.toContain("CURRENCY");
    });

    test("visibleColumns invalid keys are silently ignored", async () => {
        await createTestRM();
        const buf = await rmService.exportCsv(
            { visibleColumns: "slug,__invalid__" },
            MOCK_RATES,
        );
        const text = buf.toString("utf8").replace(/^﻿/, "");
        const header = text.split("\n")[0];
        expect(header).toContain("SLUG");
        expect(header).not.toContain("__invalid__");
    });

    test("round-trip: exported CSV passes import preview with 0 invalid", async () => {
        await createTestRM();
        const buf = await rmService.exportCsv({}, MOCK_RATES);
        const result = await importService.preview(buf);
        expect(result.total).toBeGreaterThanOrEqual(1);
        expect(result.invalid).toBe(0);
    });
});
```

- [ ] **Step 2: Run tests — expect failures**

```bash
cd /Users/flamboyan/Documents/api && bun test src/test/inventory/rm/rm.service.test.ts 2>&1 | grep -E "fail|error|exportCsv"
```

Expected: `exportCsv` tests fail because signature mismatch (current service takes 1 arg).

- [ ] **Step 3: Update `exportCsv` in `rm.service.ts`**

Add `RatesMap` type above the `exportCsv` function (before the function, after existing imports):

```ts
type RatesMap = { USD: number; CNY: number; EUR: number };
```

Add private `toIdr` helper immediately after `RatesMap`:

```ts
const toIdr = (price: number, currency: string, rates: RatesMap): number => {
    if (currency === "IDR") return price;
    const rate = currency in rates ? rates[currency as keyof RatesMap] : null;
    return rate != null ? price * rate : 0;
};
```

Replace the entire `exportCsv` function with:

```ts
export const exportCsv = async (
    query: QueryRMDTO,
    rates: RatesMap,
): Promise<Buffer> => {
    const where = buildRMWhere(query);
    const total = await prisma.rawMaterial.count({ where });
    if (total > RM_EXPORT_MAX_ROWS) {
        throw new BadRequestError(
            `Data terlalu besar (${total} baris). Gunakan filter. Maks ${RM_EXPORT_MAX_ROWS} baris.`,
        );
    }

    const allowedKeys: Array<keyof typeof RM_EXPORT_ALL_HEADERS> =
        query.visibleColumns
            ? query.visibleColumns
                  .split(",")
                  .map((k) => k.trim())
                  .filter((k): k is keyof typeof RM_EXPORT_ALL_HEADERS =>
                      Object.hasOwn(RM_EXPORT_ALL_HEADERS, k),
                  )
            : RM_EXPORT_COLUMN_KEYS;

    const orderBy = buildRMOrderBy(query);

    const items = await prisma.rawMaterial.findMany({
        where,
        orderBy,
        include: {
            unit: true,
            raw_mat_category: true,
            supplier_materials: {
                where: { is_preferred: true },
                include: { supplier: true },
                take: 1,
            },
        },
    });

    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Raw Materials");
    sheet.columns = allowedKeys.map((key) => ({
        header: RM_EXPORT_ALL_HEADERS[key],
        key,
        width: 20,
    }));

    for (const rm of items) {
        const preferred = rm.supplier_materials[0] ?? null;
        sheet.addRow({
            slug: rm.slug,
            barcode: rm.barcode ?? "",
            name: rm.name,
            category: rm.raw_mat_category?.name ?? "",
            unit: rm.unit?.name ?? "",
            moq: preferred?.min_buy?.toNumber() ?? 0,
            minStock: rm.min_stock?.toNumber() ?? 0,
            leadTime: preferred?.lead_time ?? 0,
            supplier: preferred?.supplier.code ?? "",
            price: preferred?.unit_price.toNumber() ?? 0,
            currency: preferred?.supplier.currency ?? "",
            priceIdr: preferred
                ? toIdr(
                      preferred.unit_price.toNumber(),
                      preferred.supplier.currency,
                      rates,
                  )
                : 0,
            updatedBy: rm.updated_by ?? "",
        });
    }

    // reason: ExcelJS types declare writeBuffer() → CsvStream, but runtime value is Buffer
    const csvBuf = await (wb.csv.writeBuffer() as unknown as Promise<Buffer>);
    const bom = Buffer.from("﻿", "utf8");
    return Buffer.concat([bom, csvBuf]);
};
```

- [ ] **Step 4: Run tests — expect all pass**

```bash
cd /Users/flamboyan/Documents/api && bun test src/test/inventory/rm/rm.service.test.ts
```

Expected: all tests pass (22+ green). If `exportCsv` type mismatch errors elsewhere, fix in Task 3.

- [ ] **Step 5: Type-check**

```bash
rtk tsc --noEmit
```

Expected: 0 errors. If controller now fails type-check (old 1-arg call), that is fixed in Task 3.

- [ ] **Step 6: Commit**

```bash
git add src/modules/application/inventory/rm/rm.service.ts \
        src/test/inventory/rm/rm.service.test.ts
git commit -m "feat(rm/export): visibleColumns filter, BOM, currency+priceIdr columns, rates param"
```

---

### Task 3: Controller + route test

**Files:**

- Modify: `src/modules/application/inventory/rm/rm.controller.ts`
- Modify: `src/test/inventory/rm/rm.routes.test.ts`

**Interfaces:**

- Consumes: `exportCsv(query: QueryRMDTO, rates: RatesMap)` from Task 2; `exchangeRateService.getLatest()` → `{ rates: { USD, CNY, EUR } }`

- [ ] **Step 1: Update `exportCsvHandler` in `rm.controller.ts`**

Add import at the top of the file (after existing imports):

```ts
import * as exchangeRateService from "../../master/exchange-rate/exchange-rate.service.js";
```

Replace the existing `exportCsvHandler`:

```ts
export const exportCsvHandler = async (c: Context) => {
    const query = getValidated<QueryRMDTO>(c, "query");
    const er = await exchangeRateService.getLatest();
    const buffer = await rmService.exportCsv(query, er.rates);
    return new Response(buffer as unknown as BodyInit, {
        status: 200,
        headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="rm-export-${Date.now()}.csv"`,
        },
    });
};
```

Note: `getLatest()` throws `ServiceUnavailableError` when no `ExchangeRateHistory` record exists → global error handler returns 503. No try/catch needed here.

- [ ] **Step 2: Seed `ExchangeRateHistory` in route test `beforeAll`**

In `rm.routes.test.ts`, find the `beforeAll` block and add exchange rate seeding + cleanup:

```ts
// Add to cleanupRoute function:
async function cleanupRoute() {
    await prisma.rawMaterial.deleteMany({
        where: { name: { startsWith: "RT-RM-" } },
    });
    await prisma.rawMatCategories.deleteMany({
        where: { name: { startsWith: "RT-RM-Cat-" } },
    });
    await prisma.supplier.deleteMany({
        where: { name: { startsWith: "RT-RM-Supp-" } },
    });
    await prisma.unit.deleteMany({
        where: { name: { startsWith: "RT-RM-Unit-" } },
    });
    await prisma.exchangeRateHistory.deleteMany({
        where: { usd_sell: { gte: 15999 } },
    });
}

// Add to beforeAll, after existing token setup:
await prisma.exchangeRateHistory.create({
    data: {
        usd_sell: 16_000,
        cny_sell: 2_200,
        eur_sell: 17_500,
        fetched_at: new Date(),
    },
});
```

- [ ] **Step 3: Add `visibleColumns` route test**

Find the existing `describe("GET /api/app/inventory/rm/export", ...)` block and add one test inside it:

```ts
test("returns CSV with only requested visibleColumns in header", async () => {
    const res = await app.request(
        "/api/app/inventory/rm/export?visibleColumns=slug,name",
        { headers: auth(superToken) },
    );
    expect(res.status).toBe(200);
    const text = await res.text();
    const header = text.replace(/^﻿/, "").split("\n")[0];
    expect(header).toContain("SLUG");
    expect(header).toContain("MATERIAL NAME");
    expect(header).not.toContain("CATEGORY");
});
```

- [ ] **Step 4: Run full RM test suite**

```bash
cd /Users/flamboyan/Documents/api && bun test src/test/inventory/rm/
```

Expected: all tests pass (service + routes, including new `visibleColumns` and BOM tests).

- [ ] **Step 5: Type-check**

```bash
rtk tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 6: Run full gate**

```bash
bun run gate
```

Expected: conventions ✅, arch-tests ✅, typecheck ✅.

- [ ] **Step 7: Commit**

```bash
git add src/modules/application/inventory/rm/rm.controller.ts \
        src/test/inventory/rm/rm.routes.test.ts
git commit -m "feat(rm/export): controller injects exchange rates; route test seeds ExchangeRateHistory"
```
