import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ResponseItemStockImportStatusSchema } from "@erp/shared/warehouse/stock/import/import.schema";
import prisma from "../../../../config/prisma.js";
import { redisClient } from "../../../../config/redis.js";
import { execute, getStatus, preview } from "../../../../modules/application/warehouse/stock/import/import.service.js";
import { getItemStockImportQueue } from "../../../../modules/application/warehouse/stock/import/queue/item-stock-import.queue.js";
import { processItemStockImportJob } from "../../../../modules/application/warehouse/stock/import/queue/item-stock-import.worker.js";
import { demoteQcWarehouse } from "../../../fixtures/qc-warehouse.js";
import { cleanupItemStock } from "../stock.fixture.js";
import {
    clearImportRedis,
    csvFile,
    IMPORT_LOCK_KEY,
    IMPORT_OWNER,
    postGood,
    seedItems,
    seedWarehouse,
    writeStoredStatus,
} from "./import.fixture.js";

// Item stock import worker (AC65 execute part, AC86 non-race part; BR41, BR42, BR43, BR44, BR45; N3, N9; J03, J06, D03).
// The tests call the processor with a fake job, against the real test Postgres and Redis. The execute service creates
// the status, the lock, and the job first, as in production.

const P = "isw-";
const WAREHOUSE_TEXT = "Gudang tidak dapat dipakai.";
const TRASH_TEXT = "Item ada di Sampah.";
const HAS_STOCK_TEXT = "Item sudah punya stok di gudang ini. Pakai Adjust.";

let warehouseId = "";
let itemIds: Record<string, string> = {};

const FILE = ["SKU,QTY", `${P}GOR-30,12`, `${P}KTB-OTB,8`, `${P}NEW-1,`];

const previewFg = (lines = FILE) => preview("FG", csvFile(lines), { location_slug: `${P}gfg-sby` }, IMPORT_OWNER);
const jobOf = (importId: string) => ({ data: { import_id: importId, type: "FG", actor_email: IMPORT_OWNER } });

// The preview and the execute run first, then the processor runs as the worker would.
async function runImport(lines = FILE, between?: (importId: string) => Promise<void>): Promise<string> {
    const { import_id } = await previewFg(lines);
    await between?.(import_id);
    await execute("FG", import_id, IMPORT_OWNER);
    await processItemStockImportJob(jobOf(import_id));
    return import_id;
}

const movementsOf = (importId: string) =>
    prisma.itemStockMovement.findMany({ where: { posting_group_id: importId }, orderBy: { item: { sku: "asc" } }, include: { item: { select: { sku: true } } } });
const dbClock = async (): Promise<Date> => {
    const [row] = await prisma.$queryRaw<Array<{ t: Date }>>`SELECT (clock_timestamp() AT TIME ZONE 'UTC') AS t`;
    return row!.t;
};
const goodQty = async (itemId: string): Promise<string> => {
    const row = await prisma.itemStockBalance.findFirst({ where: { item_id: itemId, warehouse_id: warehouseId, stock_condition: "GOOD" } });
    return row ? row.qty.toFixed(0) : "none";
};

describe("worker posting (AC65 execute part, BR41, BR44)", () => {
    beforeEach(async () => {
        await cleanupItemStock(P);
        await clearImportRedis();
        await getItemStockImportQueue().obliterate({ force: true });
        warehouseId = await seedWarehouse(P, "gfg-sby");
        itemIds = await seedItems(P, "FG", ["GOR-30", "KTB-OTB", "NEW-1"]);
    });
    afterEach(() => clearImportRedis());
    afterAll(async () => {
        await cleanupItemStock(P);
        await getItemStockImportQueue().obliterate({ force: true });
    });

    test("posts IN GOOD 12 and 8 with the reason, qty before 0, and the import id as posting group (AC65)", async () => {
        const { import_id } = await previewFg();
        const before = await dbClock();
        await execute("FG", import_id, IMPORT_OWNER);

        await processItemStockImportJob(jobOf(import_id));

        const movements = await movementsOf(import_id);
        expect(movements.map((row) => [row.item.sku, row.movement_type, row.stock_condition, row.qty.toFixed(0), row.qty_before.toFixed(0), row.qty_after.toFixed(0)])).toEqual([
            [`${P}GOR-30`, "IN", "GOOD", "12", "0", "12"],
            [`${P}KTB-OTB`, "IN", "GOOD", "8", "0", "8"],
        ]);
        for (const row of movements) {
            expect(row.reason).toBe("Impor saldo awal");
            expect(row.actor).toBe(IMPORT_OWNER);
            expect(row.warehouse_id).toBe(warehouseId);
            expect(row.posting_group_id).toBe(import_id);
            expect(row.idempotency_scope).toBe("ITEM_STOCK_IMPORT");
            expect(row.idempotency_key).not.toBeNull();
            // N9: the database clock before the execute is the lower bound of the posting time.
            expect(row.created_at.getTime()).toBeGreaterThan(before.getTime());
        }
        expect(await goodQty(itemIds["GOR-30"]!)).toBe("12");
        expect(await goodQty(itemIds["NEW-1"]!)).toBe("none");
        expect(await prisma.itemStockBalance.count({ where: { warehouse_id: warehouseId, stock_condition: { not: "GOOD" } } })).toBe(0);
    });

    test("leaves the status DONE with 2 posted, 1 skipped, 0 failed and no row for the empty QTY (AC65)", async () => {
        const importId = await runImport();

        const status = await getStatus("FG", importId, IMPORT_OWNER);

        expect(ResponseItemStockImportStatusSchema.safeParse(status).success).toBe(true);
        expect(status).toMatchObject({ state: "DONE", total: 3, processed: 3, posted: 2, skipped: 1, failed: 0, failed_reason: null, rows: [] });
    });

    test("frees the lock of the Warehouse and the type at the end", async () => {
        const { import_id } = await previewFg();
        await execute("FG", import_id, IMPORT_OWNER);
        expect(await redisClient.get(IMPORT_LOCK_KEY("FG", warehouseId))).toBe(import_id);

        await processItemStockImportJob(jobOf(import_id));

        expect(await redisClient.get(IMPORT_LOCK_KEY("FG", warehouseId))).toBeNull();
    });

    test("a lock held by another import stops the attempt, posts nothing, and stays (retryable, compare-and-delete)", async () => {
        const { import_id } = await previewFg();
        await execute("FG", import_id, IMPORT_OWNER);
        const other = crypto.randomUUID();
        await redisClient.set(IMPORT_LOCK_KEY("FG", warehouseId), other);

        await expect(processItemStockImportJob(jobOf(import_id))).rejects.toThrow();

        expect(await redisClient.get(IMPORT_LOCK_KEY("FG", warehouseId))).toBe(other);
        expect(await prisma.itemStockMovement.count({ where: { posting_group_id: import_id } })).toBe(0);
    });

    test("counts reset to the baseline at each attempt, so a second attempt never adds a row twice", async () => {
        const { import_id } = await previewFg();
        await execute("FG", import_id, IMPORT_OWNER);
        // A status that an earlier attempt left behind, with counts that this attempt must not add to.
        await writeStoredStatus(import_id, IMPORT_OWNER, {
            type: "FG", state: "RUNNING", total: 3, processed: 3, posted: 2, skipped: 1, failed: 0, failed_reason: null, rows: [],
        });

        await processItemStockImportJob(jobOf(import_id));
        await processItemStockImportJob(jobOf(import_id));

        expect(await getStatus("FG", import_id, IMPORT_OWNER)).toMatchObject({ state: "DONE", total: 3, posted: 2, skipped: 1, failed: 0 });
        expect(await prisma.itemStockMovement.count({ where: { posting_group_id: import_id } })).toBe(2);
    });
});

describe("worker row checks (AC86 non-race part, AC69, BR43, BR45)", () => {
    beforeEach(async () => {
        await cleanupItemStock(P);
        await clearImportRedis();
        await getItemStockImportQueue().obliterate({ force: true });
        warehouseId = await seedWarehouse(P, "gfg-sby");
        itemIds = await seedItems(P, "FG", ["GOR-30", "KTB-OTB", "NEW-1"]);
    });
    afterEach(() => clearImportRedis());
    afterAll(async () => {
        await cleanupItemStock(P);
        await getItemStockImportQueue().obliterate({ force: true });
    });

    const ALL_THREE = ["SKU,QTY", `${P}GOR-30,12`, `${P}KTB-OTB,8`, `${P}NEW-1,5`];

    test("an item in Trash fails its row with its own text and the other rows post (AC86)", async () => {
        const importId = await runImport(ALL_THREE, async () => {
            await prisma.item.update({ where: { id: itemIds["KTB-OTB"]! }, data: { deleted_at: new Date() } });
        });

        const status = await getStatus("FG", importId, IMPORT_OWNER);

        expect(status).toMatchObject({ state: "DONE", total: 3, posted: 2, skipped: 0, failed: 1 });
        expect(status.rows).toEqual([{ row_number: 3, sku: `${P}KTB-OTB`, result: "FAILED", message: TRASH_TEXT }]);
        expect((await movementsOf(importId)).map((row) => row.item.sku)).toEqual([`${P}GOR-30`, `${P}NEW-1`]);
    });

    test("a Warehouse in Trash fails every row with the Warehouse text and posts nothing (AC86)", async () => {
        const importId = await runImport(ALL_THREE, async () => {
            await prisma.warehouse.update({ where: { id: warehouseId }, data: { deleted_at: new Date() } });
        });

        const status = await getStatus("FG", importId, IMPORT_OWNER);

        expect(status).toMatchObject({ state: "DONE", total: 3, posted: 0, skipped: 0, failed: 3 });
        expect(status.rows.map((row) => [row.row_number, row.result, row.message])).toEqual([
            [2, "FAILED", WAREHOUSE_TEXT],
            [3, "FAILED", WAREHOUSE_TEXT],
            [4, "FAILED", WAREHOUSE_TEXT],
        ]);
        expect(await prisma.itemStockMovement.count({ where: { posting_group_id: importId } })).toBe(0);
    });

    test("a Warehouse that is not STANDARD fails every row with the Warehouse text (BR45)", async () => {
        const importId = await runImport(ALL_THREE, async () => {
            // The Warehouse takes the role, so a QC Warehouse of an earlier file of the run gives it up (BR35).
            await demoteQcWarehouse();
            await prisma.warehouse.update({ where: { id: warehouseId }, data: { stock_role: "QC_INCOMING" } });
        });

        const status = await getStatus("FG", importId, IMPORT_OWNER);

        expect(status).toMatchObject({ state: "DONE", posted: 0, skipped: 0, failed: 3 });
        expect(new Set(status.rows.map((row) => row.message))).toEqual(new Set([WAREHOUSE_TEXT]));
        expect(await prisma.itemStockMovement.count({ where: { posting_group_id: importId } })).toBe(0);
    });

    test("an item that gained stock after the preview is a skip, counted as skipped, and its balance stays (AC69, BR43)", async () => {
        const importId = await runImport(ALL_THREE, async () => {
            await postGood(warehouseId, itemIds["GOR-30"]!, "FG", 5);
        });

        const status = await getStatus("FG", importId, IMPORT_OWNER);

        expect(status).toMatchObject({ state: "DONE", total: 3, posted: 2, skipped: 1, failed: 0 });
        expect(status.rows).toEqual([{ row_number: 2, sku: `${P}GOR-30`, result: "SKIPPED", message: HAS_STOCK_TEXT }]);
        expect(await goodQty(itemIds["GOR-30"]!)).toBe("5");
        expect((await movementsOf(importId)).map((row) => row.item.sku)).toEqual([`${P}KTB-OTB`, `${P}NEW-1`]);
    });

    test("the preview errors count as failed with their message and the empty QTY as skipped (BR46)", async () => {
        const importId = await runImport(["SKU,QTY", `${P}GOR-30,12`, `${P}NO-SUCH,3`, `${P}NEW-1,`, `${P}KTB-OTB,2.5`]);

        const status = await getStatus("FG", importId, IMPORT_OWNER);

        expect(status).toMatchObject({ state: "DONE", total: 4, processed: 4, posted: 1, skipped: 1, failed: 2 });
        expect(status.rows.map((row) => [row.row_number, row.result])).toEqual([[3, "FAILED"], [5, "FAILED"]]);
        expect(status.rows[0]!.message).toBe("SKU tidak dikenal.");
    });

    // N3: the key lookup comes before the Warehouse check and before the BR43 query. A second attempt after a full
    // success finds the balances and the movements of the first attempt, and must still count the rows as posted.
    test("a repeat attempt counts the rows of the first attempt as posted, not as skipped by BR43 (N3, S7d-1)", async () => {
        const importId = await runImport(ALL_THREE);
        expect(await getStatus("FG", importId, IMPORT_OWNER)).toMatchObject({ posted: 3, skipped: 0, failed: 0 });

        await processItemStockImportJob(jobOf(importId));

        expect(await getStatus("FG", importId, IMPORT_OWNER)).toMatchObject({ state: "DONE", total: 3, posted: 3, skipped: 0, failed: 0, rows: [] });
        expect(await prisma.itemStockMovement.count({ where: { posting_group_id: importId } })).toBe(3);
    });

    test("a repeat attempt after the Warehouse went to Trash still counts the posted rows as posted (N3, AC89)", async () => {
        const importId = await runImport(ALL_THREE);

        await prisma.warehouse.update({ where: { id: warehouseId }, data: { deleted_at: new Date() } });
        await processItemStockImportJob(jobOf(importId));

        expect(await getStatus("FG", importId, IMPORT_OWNER)).toMatchObject({ state: "DONE", total: 3, posted: 3, skipped: 0, failed: 0, rows: [] });
        expect(await prisma.itemStockMovement.count({ where: { posting_group_id: importId } })).toBe(3);
    });

    test("the Warehouse check comes before the BR43 query: a Trash Warehouse fails a row that has stock (N3)", async () => {
        const importId = await runImport(ALL_THREE, async () => {
            await postGood(warehouseId, itemIds["GOR-30"]!, "FG", 5);
            await prisma.warehouse.update({ where: { id: warehouseId }, data: { deleted_at: new Date() } });
        });

        const status = await getStatus("FG", importId, IMPORT_OWNER);

        expect(status).toMatchObject({ posted: 0, skipped: 0, failed: 3 });
        expect(new Set(status.rows.map((row) => row.message))).toEqual(new Set([WAREHOUSE_TEXT]));
    });
});
