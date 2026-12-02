import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
    ResponseItemStockImportStatusSchema,
    type ResponseItemStockImportStatusRowDTO,
} from "@erp/shared/warehouse/item-stock/import/import.schema";
import { redisClient } from "../../../../config/redis.js";
import { execute, getStatus, preview } from "../../../../modules/application/warehouse/item-stock/import/import.service.js";
import { getItemStockImportQueue } from "../../../../modules/application/warehouse/item-stock/import/queue/item-stock-import.queue.js";
import { cleanupItemStock } from "../stock.fixture.js";
import {
    clearImportRedis,
    csvFile,
    IMPORT_OWNER,
    IMPORT_STATUS_KEY,
    newImportId,
    OTHER_OWNER,
    seedItems,
    seedWarehouse,
    writeStoredStatus,
} from "./import.fixture.js";

// Item stock import status (AC72, AC76; BR46, BR47; S05, S09, E04). The status is read from Redis for its owner only.
// A foreign, expired, unreadable, or other-type status answers 404. The answer has the shape of the contract.

const P = "iss-";
const NOT_FOUND = { statusCode: 404, code: "IMPORT_NOT_FOUND", message: "Status impor tidak ditemukan atau sudah kedaluwarsa." };
const FAILED_REASON = "Import gagal diproses. Baris yang sudah diposting tetap tersimpan. Hubungi admin jika masalah berlanjut.";

const stored = (overrides: Record<string, unknown> = {}) => ({
    type: "FG", state: "RUNNING", total: 3, processed: 1, posted: 0, skipped: 1, failed: 0, failed_reason: null, rows: [], ...overrides,
});

describe("getStatus (AC72, AC76)", () => {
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

    test("the status after the first execute is QUEUED with the total and no row", async () => {
        await seedWarehouse(P, "gfg-sby");
        await seedItems(P, "FG", ["GOR-30", "KTB-OTB"]);
        const { import_id } = await preview("FG", csvFile(["SKU,QTY", `${P}GOR-30,12`, `${P}KTB-OTB,`]), { location_slug: `${P}gfg-sby` }, IMPORT_OWNER);
        await execute("FG", import_id, IMPORT_OWNER);

        const result = await getStatus("FG", import_id, IMPORT_OWNER);

        expect(ResponseItemStockImportStatusSchema.safeParse(result).success).toBe(true);
        expect(result).toEqual({ import_id, state: "QUEUED", total: 2, processed: 0, posted: 0, skipped: 0, failed: 0, failed_reason: null, rows: [] });
    });

    test("a RUNNING status shows the progress and no row", async () => {
        const importId = newImportId();
        await writeStoredStatus(importId, IMPORT_OWNER, stored());

        expect(await getStatus("FG", importId, IMPORT_OWNER)).toEqual({
            import_id: importId, state: "RUNNING", total: 3, processed: 1, posted: 0, skipped: 1, failed: 0, failed_reason: null, rows: [],
        });
    });

    test("a DONE status shows the counts and the rows that did not post (AC86)", async () => {
        const importId = newImportId();
        const rows: ResponseItemStockImportStatusRowDTO[] = [
            { row_number: 3, sku: `${P}KTB-OTB`, result: "SKIPPED", message: "Item sudah punya stok di gudang ini." },
            { row_number: 4, sku: `${P}NEW-1`, result: "FAILED", message: "Item ada di Sampah." },
        ];
        await writeStoredStatus(importId, IMPORT_OWNER, stored({ state: "DONE", processed: 3, posted: 1, skipped: 1, failed: 1, rows }));

        const result = await getStatus("FG", importId, IMPORT_OWNER);

        expect(result).toEqual({ import_id: importId, state: "DONE", total: 3, processed: 3, posted: 1, skipped: 1, failed: 1, failed_reason: null, rows });
    });

    test("a FAILED status shows the fixed reason and the counts of the last attempt", async () => {
        const importId = newImportId();
        await writeStoredStatus(importId, IMPORT_OWNER, stored({ state: "FAILED", processed: 2, posted: 1, skipped: 1, failed_reason: FAILED_REASON }));

        const result = await getStatus("FG", importId, IMPORT_OWNER);

        expect(result.state).toBe("FAILED");
        expect(result.failed_reason).toBe(FAILED_REASON);
        expect(result.posted).toBe(1);
    });

    test("AC72: a foreign owner, an unknown id, and the other item type answer 404", async () => {
        const importId = newImportId();
        await writeStoredStatus(importId, IMPORT_OWNER, stored());

        await expect(getStatus("FG", importId, OTHER_OWNER)).rejects.toMatchObject(NOT_FOUND);
        await expect(getStatus("FG", newImportId(), IMPORT_OWNER)).rejects.toMatchObject(NOT_FOUND);
        await expect(getStatus("RM", importId, IMPORT_OWNER)).rejects.toMatchObject(NOT_FOUND);
    });

    test("an expired status answers 404", async () => {
        const importId = newImportId();
        await writeStoredStatus(importId, IMPORT_OWNER, stored());
        await redisClient.del(IMPORT_STATUS_KEY(importId));

        await expect(getStatus("FG", importId, IMPORT_OWNER)).rejects.toMatchObject(NOT_FOUND);
    });

    test("a stored value that is not JSON, or fails its schema, reads as a missing status", async () => {
        const garbage = newImportId();
        const wrongShape = newImportId();
        await redisClient.set(IMPORT_STATUS_KEY(garbage), "not json{", "EX", 900);
        await writeStoredStatus(wrongShape, IMPORT_OWNER, stored({ state: "PAUSED" }));

        await expect(getStatus("FG", garbage, IMPORT_OWNER)).rejects.toMatchObject(NOT_FOUND);
        await expect(getStatus("FG", wrongShape, IMPORT_OWNER)).rejects.toMatchObject(NOT_FOUND);
    });

    test("S05: the answer has no owner, no type, and no Redis detail", async () => {
        const importId = newImportId();
        await writeStoredStatus(importId, IMPORT_OWNER, stored());

        const result = await getStatus("FG", importId, IMPORT_OWNER);

        expect(Object.keys(result).sort()).toEqual(["failed", "failed_reason", "import_id", "posted", "processed", "rows", "skipped", "state", "total"]);
        expect(JSON.stringify(result)).not.toContain(IMPORT_OWNER);
    });
});
