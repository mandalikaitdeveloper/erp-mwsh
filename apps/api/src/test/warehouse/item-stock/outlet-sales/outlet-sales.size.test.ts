import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../../config/prisma.js";
import { lockItemStockItems, lockItemStockOutlets, postItemStockEntries, type ItemStockEntry } from "../../../../lib/item-stock-ledger.js";
import { SALES_IMPORT_TRANSACTION } from "../../../../modules/application/warehouse/item-stock/outlet-sales/outlet-sales-post.shared.js";
import { execute, preview } from "../../../../modules/application/warehouse/item-stock/outlet-sales/outlet-sales.service.js";
import { processItemStockSalesImportJob } from "../../../../modules/application/warehouse/item-stock/outlet-sales/queue/outlet-sales.worker.js";
import { ACTOR, newItem } from "../stock.fixture.js";
import { cleanupSalesImport, clearSalesImportRedis, codeOf, csvFile, SALES_OWNER, seedOutlets } from "./outlet-sales.fixture.js";

// S7g size (plan N3, L380). One file of 10,000 valid rows posts in one transaction under the timeout of `SALES_IMPORT_TRANSACTION`.
// The fixture is set-based (no await per row). The elapsed time of the worker run is printed and must stay under half of the
// timeout, so a slower database or a bigger file shows here before it shows as a rolled-back import in production.

const P = "osz-";
const ROWS = 10_000;
const OUTLET_TAGS = ["a", "b", "c", "d", "e"];
const ITEMS_PER_OUTLET = ROWS / OUTLET_TAGS.length;
const SALES_DATE = "2026-12-05";
const TX = { maxWait: 20_000, timeout: 120_000 } as const;
const code = (tag: string): string => codeOf(P, tag);
const skuOf = (n: number): string => `${P}${String(n).padStart(5, "0")}`;
// Every 10th row is a customer return (negative QTY, RETURN IN of the absolute value); the others are sales.
const isReturn = (n: number): boolean => n % 10 === 0;

let outlets: Awaited<ReturnType<typeof seedOutlets>>;

beforeAll(async () => {
    await cleanupSalesImport(P);
    await clearSalesImportRedis();
    outlets = await seedOutlets(P, OUTLET_TAGS);
    // One template item through the service, then ITEMS_PER_OUTLET copies in one statement (as stock.fixture.ts → seedScaleItems).
    const template = `${P}tpl`;
    await newItem("FG", template, `${P}Template`);
    await prisma.$executeRaw`
        INSERT INTO items (id, sku, type, name, category_id, unit_id, status, size_id, gender, is_others, plan_purchase, version, created_at, updated_at)
        SELECT gen_random_uuid()::text, ${P}::text || lpad(g::text, 5, '0'), 'FG'::"ItemType", ${`${P}Item `}::text || g::text,
               t.category_id, t.unit_id, 'ACTIVE'::"ItemStatus", t.size_id, t.gender, false, false, 1, now(), now()
        FROM generate_series(1, ${ITEMS_PER_OUTLET}::int) AS g
        CROSS JOIN (SELECT category_id, unit_id, size_id, gender FROM items WHERE sku = ${template}) AS t`;
    const items = await prisma.item.findMany({ where: { sku: { startsWith: P, not: template } }, select: { id: true, sku: true } });
    expect(items).toHaveLength(ITEMS_PER_OUTLET);
    // The opening stock goes through the item ledger (BR4): GOOD 10 for every key. A return row has no RETURN stock before the import.
    for (const outlet of Object.values(outlets)) {
        await prisma.$transaction(async (tx) => {
            const entries: ItemStockEntry[] = items.map((item) => ({
                item_id: item.id, item_type: "FG" as const, outlet_id: outlet.id, stock_condition: "GOOD" as const, delta: 10,
            }));
            await lockItemStockOutlets(tx, [outlet.id]);
            await lockItemStockItems(tx, items.map((item) => item.id));
            await postItemStockEntries(tx, entries, { posting_group_id: randomUUID(), actor: ACTOR, reason: "Saldo awal uji" });
        }, TX);
    }
    // The size test times a statement run, so the planner needs the statistics first (L336).
    await prisma.$executeRaw`ANALYZE item_stock_balances`;
    await prisma.$executeRaw`ANALYZE item_stock_movements`;
}, 600_000);

afterAll(async () => {
    await cleanupSalesImport(P);
    await clearSalesImportRedis();
    await prisma.loggingActivity.deleteMany({ where: { email: SALES_OWNER } });
}, 300_000);

describe("L380, N3: 10,000 rows post in one transaction", () => {
    test("preview and execute of 10,000 valid rows over 5 outlets end DONE, post every balance, and stay under half of the transaction timeout", async () => {
        const lines = OUTLET_TAGS.flatMap((tag) =>
            Array.from({ length: ITEMS_PER_OUTLET }, (_, index) => {
                const n = index + 1;
                return `${code(tag)},${skuOf(n)},${isReturn(n) ? -2 : 3}`;
            }));
        expect(lines).toHaveLength(ROWS);

        const previewStart = performance.now();
        const { import_id: importId, counts } = await preview(
            csvFile(["OUTLET,SKU,QTY", ...lines]),
            { sales_date: new Date(SALES_DATE), original_filename: "penjualan-10000.csv" },
            SALES_OWNER,
        );
        const previewMs = Math.round(performance.now() - previewStart);
        expect(counts).toEqual({ valid: ROWS, skipped: 0, error: 0 });
        await execute(importId, SALES_OWNER);

        const workerStart = performance.now();
        const result = await processItemStockSalesImportJob({ data: { import_id: importId, actor_email: SALES_OWNER } });
        const workerMs = Math.round(performance.now() - workerStart);

        const budgetMs = SALES_IMPORT_TRANSACTION.timeout;
        // The ledger line of the task report (L380).
        console.log(`S7g size: rows=${ROWS} preview_ms=${previewMs} worker_ms=${workerMs} tx_timeout_ms=${budgetMs} share=${(workerMs / budgetMs).toFixed(3)}`);
        expect(result.state).toBe("DONE");
        expect(workerMs).toBeLessThan(budgetMs / 2);

        const header = await prisma.itemStockSalesImport.findUniqueOrThrow({ where: { id: importId } });
        const saleRows = ROWS - ROWS / 10;
        const returnRows = ROWS / 10;
        expect(header).toMatchObject({ line_count: ROWS, outlet_count: OUTLET_TAGS.length, status: "POSTED" });
        expect(Number(header.sales_qty)).toBe(saleRows * 3);
        expect(Number(header.customer_return_qty)).toBe(returnRows * 2);
        expect(await prisma.itemStockSalesImportLine.count({ where: { import_id: importId } })).toBe(ROWS);
        expect(await prisma.itemStockMovement.count({ where: { sales_import_id: importId } })).toBe(ROWS);
        const sums = await prisma.$queryRaw<Array<{ stock_condition: string; keys: number; qty: number }>>`
            SELECT stock_condition::text AS stock_condition, count(*)::int AS keys, sum(qty)::int AS qty
            FROM item_stock_balances b JOIN outlets o ON o.id = b.outlet_id
            WHERE o.slug LIKE ${`${P}%`}
            GROUP BY stock_condition ORDER BY stock_condition`;
        // GOOD: 9,000 sale keys went 10 → 7 and 1,000 return keys stay 10. RETURN: 1,000 new keys hold 2 (RETURN IN of the absolute QTY).
        expect(sums).toEqual([
            { stock_condition: "GOOD", keys: ROWS, qty: saleRows * 7 + returnRows * 10 },
            { stock_condition: "RETURN", keys: returnRows, qty: returnRows * 2 },
        ]);
    }, 600_000);
});
