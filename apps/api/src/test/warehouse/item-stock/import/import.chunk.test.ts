import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as ledger from "../../../../lib/item-stock-ledger.js";
import {
    ITEM_STOCK_IMPORT_CHUNK_SIZE,
    ITEM_STOCK_IMPORT_IDEMPOTENCY_SCOPE,
    ITEM_STOCK_IMPORT_KEY_NAMESPACE,
    ITEM_STOCK_IMPORT_REASON,
    buildItemStockImportRequestHash,
    chunkItemStockImportRows,
    itemStockImportRowKey,
} from "../../../../modules/application/warehouse/item-stock/import/import-chunk.shared.js";
import { execute, getStatus, preview } from "../../../../modules/application/warehouse/item-stock/import/import.service.js";
import { getItemStockImportQueue } from "../../../../modules/application/warehouse/item-stock/import/queue/item-stock-import.queue.js";
import { processItemStockImportJob } from "../../../../modules/application/warehouse/item-stock/import/queue/item-stock-import.worker.js";
import { cleanupItemStock } from "../stock.fixture.js";
import { clearImportRedis, csvFile, IMPORT_OWNER, readStoredPreview, seedBulkFgItems, seedWarehouse } from "./import.fixture.js";

// Item stock import chunks (D09, D03; flow.md → Import → Steps → Chunk, Request hash): 500 rows per chunk, one
// transaction and one `postItemStockEntries` call per chunk, and the key and hash of each row.

const P = "isc-";

describe("chunk helpers (pure)", () => {
    test("the chunk size is 500 and the chunks keep the order of the rows", () => {
        expect(ITEM_STOCK_IMPORT_CHUNK_SIZE).toBe(500);
        const rows = Array.from({ length: 1_001 }, (_, index) => index);

        const chunks = chunkItemStockImportRows(rows);

        expect(chunks.map((chunk) => chunk.length)).toEqual([500, 500, 1]);
        expect(chunks.flat()).toEqual(rows);
        expect(chunkItemStockImportRows([])).toEqual([]);
    });

    test("the key namespace is a fixed UUID literal and the row key is the UUIDv5 of the import id and the item", () => {
        expect(ITEM_STOCK_IMPORT_KEY_NAMESPACE).toBe("cbef5ce6-39a0-4e1e-acac-c3f63db2167a");
        const importId = "11111111-1111-4111-8111-111111111111";

        const key = itemStockImportRowKey(importId, "item-a");

        expect(key).toBe(Bun.randomUUIDv5(`${importId}:item-a`, ITEM_STOCK_IMPORT_KEY_NAMESPACE));
        expect(key).toBe(key.toLowerCase());
        expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
        expect(itemStockImportRowKey(importId, "item-b")).not.toBe(key);
        expect(itemStockImportRowKey("22222222-2222-4222-8222-222222222222", "item-a")).not.toBe(key);
    });

    test("the request hash binds the import, the type, the Warehouse, and the fingerprint", () => {
        const base = buildItemStockImportRequestHash("imp-1", "FG", "wh-1", "f".repeat(64));

        expect(base).toMatch(/^[0-9a-f]{64}$/);
        expect(buildItemStockImportRequestHash("imp-1", "FG", "wh-1", "f".repeat(64))).toBe(base);
        expect(buildItemStockImportRequestHash("imp-2", "FG", "wh-1", "f".repeat(64))).not.toBe(base);
        expect(buildItemStockImportRequestHash("imp-1", "RM", "wh-1", "f".repeat(64))).not.toBe(base);
        expect(buildItemStockImportRequestHash("imp-1", "FG", "wh-2", "f".repeat(64))).not.toBe(base);
        expect(buildItemStockImportRequestHash("imp-1", "FG", "wh-1", "e".repeat(64))).not.toBe(base);
    });

    test("the scope and the reason are the fixed texts of the design", () => {
        expect(ITEM_STOCK_IMPORT_IDEMPOTENCY_SCOPE).toBe("ITEM_STOCK_IMPORT");
        expect(ITEM_STOCK_IMPORT_REASON).toBe("Impor saldo awal");
    });
});

describe("chunks in the worker (D09)", () => {
    beforeEach(async () => {
        await cleanupItemStock(P);
        await clearImportRedis();
        await getItemStockImportQueue().obliterate({ force: true });
    });
    afterEach(() => clearImportRedis());
    afterAll(async () => {
        await cleanupItemStock(P);
        await getItemStockImportQueue().obliterate({ force: true });
    });

    test("501 valid rows run as chunks of 500 and 1, with one posting call per chunk and one transaction each", async () => {
        const warehouseId = await seedWarehouse(P, "gfg-sby");
        await seedBulkFgItems(P, "bulk", 501);
        const lines = ["SKU,QTY", ...Array.from({ length: 501 }, (_, index) => `${P}bulk-${String(index + 1).padStart(6, "0")},1`)];
        const { import_id } = await preview("FG", csvFile(lines), { location_slug: `${P}gfg-sby` }, IMPORT_OWNER);
        await execute("FG", import_id, IMPORT_OWNER);
        const spy = spyOn(ledger, "postItemStockEntries");
        spy.mockClear();

        await processItemStockImportJob({ data: { import_id, type: "FG", actor_email: IMPORT_OWNER } });

        expect(spy.mock.calls.map((call) => call[1].length)).toEqual([500, 1]);
        spy.mockRestore();
        expect(await getStatus("FG", import_id, IMPORT_OWNER)).toMatchObject({ state: "DONE", total: 501, processed: 501, posted: 501, skipped: 0, failed: 0 });
        // One transaction per chunk: the movements of one chunk share a transaction id, and the two chunks do not.
        const groups = await prisma.$queryRaw<Array<{ rows: bigint }>>`
            SELECT count(*) AS rows FROM item_stock_movements WHERE posting_group_id = ${import_id}::uuid GROUP BY xmin ORDER BY count(*) DESC`;
        expect(groups.map((group) => Number(group.rows))).toEqual([500, 1]);
        expect(await prisma.itemStockBalance.count({ where: { warehouse_id: warehouseId } })).toBe(501);
    });

    test("every row of a chunk carries its own key and the one hash of the import", async () => {
        const warehouseId = await seedWarehouse(P, "gfg-sby");
        await seedBulkFgItems(P, "key", 3);
        const lines = ["SKU,QTY", ...Array.from({ length: 3 }, (_, index) => `${P}key-${String(index + 1).padStart(6, "0")},${index + 1}`)];
        const { import_id } = await preview("FG", csvFile(lines), { location_slug: `${P}gfg-sby` }, IMPORT_OWNER);
        await execute("FG", import_id, IMPORT_OWNER);

        await processItemStockImportJob({ data: { import_id, type: "FG", actor_email: IMPORT_OWNER } });

        const rows = await prisma.itemStockMovement.findMany({ where: { posting_group_id: import_id } });
        expect(rows).toHaveLength(3);
        expect(new Set(rows.map((row) => row.idempotency_key)).size).toBe(3);
        expect(new Set(rows.map((row) => row.request_hash)).size).toBe(1);
        for (const row of rows) expect(row.idempotency_key).toBe(itemStockImportRowKey(import_id, row.item_id));
        const stored = await readStoredPreview(import_id);
        const fingerprint = String(stored!.data.fingerprint);
        expect(rows[0]!.request_hash).toBe(buildItemStockImportRequestHash(import_id, "FG", warehouseId, fingerprint));
        expect(rows.every((row) => row.warehouse_id === warehouseId)).toBe(true);
    });
});
