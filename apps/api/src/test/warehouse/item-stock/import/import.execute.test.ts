import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { ResponseEnqueueItemStockImportSchema } from "@erp/shared/warehouse/item-stock/import/import.schema";
import { redisClient } from "../../../../config/redis.js";
import { execute, preview } from "../../../../modules/application/warehouse/item-stock/import/import.service.js";
import { getItemStockImportQueue } from "../../../../modules/application/warehouse/item-stock/import/queue/item-stock-import.queue.js";
import { cleanupItemStock } from "../stock.fixture.js";
import {
    clearImportRedis,
    csvFile,
    IMPORT_LOCK_KEY,
    IMPORT_OWNER,
    IMPORT_PREVIEW_KEY,
    IMPORT_STATUS_KEY,
    newImportId,
    OTHER_OWNER,
    readStoredStatus,
    seedItems,
    seedWarehouse,
    writeStoredStatus,
} from "./import.fixture.js";

// Item stock import execute (AC70 part 1, AC72, AC73; BR44, BR45, BR47; S05, S09, S11, J02, J03, L364).
// The execute stores a status and a lock in Redis and adds one job. A repeat answers the stored state. A held lock
// of another import answers 409. A failed add frees the status and the lock by compare-and-delete.

const P = "ise-";
const IN_PROGRESS = { statusCode: 409, code: "IMPORT_IN_PROGRESS", message: "Import untuk gudang ini sedang berjalan. Coba lagi nanti." };
const NOT_FOUND = { statusCode: 404, code: "IMPORT_NOT_FOUND", message: "Pratinjau tidak ditemukan. Unggah file lagi." };

let warehouseId = "";

const previewFg = async (lines = ["SKU,QTY", `${P}GOR-30,12`, `${P}KTB-OTB,8`, `${P}NEW-1,`], owner = IMPORT_OWNER) =>
    preview("FG", csvFile(lines), { location_slug: `${P}gfg-sby` }, owner);
const jobIds = async (): Promise<string[]> => (await getItemStockImportQueue().getJobs()).map((job) => String(job.id)).sort();

describe("execute (AC70 part 1, BR44, BR45)", () => {
    beforeEach(async () => {
        await cleanupItemStock(P);
        await clearImportRedis();
        await getItemStockImportQueue().obliterate({ force: true });
        warehouseId = await seedWarehouse(P, "gfg-sby");
        await seedItems(P, "FG", ["GOR-30", "KTB-OTB", "NEW-1"]);
    });
    afterEach(() => clearImportRedis());
    afterAll(async () => {
        await cleanupItemStock(P);
        await getItemStockImportQueue().obliterate({ force: true });
    });

    test("the first execute answers QUEUED, stores the status and the lock, and adds one job with the import id", async () => {
        const { import_id } = await previewFg();
        await redisClient.expire(IMPORT_PREVIEW_KEY(import_id), 100);

        const result = await execute("FG", import_id, IMPORT_OWNER);

        expect(ResponseEnqueueItemStockImportSchema.safeParse(result).success).toBe(true);
        expect(result).toEqual({ import_id, state: "QUEUED" });
        expect(await readStoredStatus(import_id)).toEqual({
            owner: IMPORT_OWNER,
            data: { type: "FG", state: "QUEUED", total: 3, processed: 0, posted: 0, skipped: 0, failed: 0, failed_reason: null, rows: [] },
        });
        expect(await redisClient.get(IMPORT_LOCK_KEY("FG", warehouseId))).toBe(import_id);
        expect(await redisClient.ttl(IMPORT_LOCK_KEY("FG", warehouseId))).toBeGreaterThan(800);
        expect(await redisClient.ttl(IMPORT_STATUS_KEY(import_id))).toBeGreaterThan(3_500);
        expect(await redisClient.ttl(IMPORT_PREVIEW_KEY(import_id))).toBeGreaterThan(3_500);
        expect(await jobIds()).toEqual([import_id]);
        const job = await getItemStockImportQueue().getJob(import_id);
        expect(job?.data).toEqual({ import_id, type: "FG", actor_email: IMPORT_OWNER });
    });

    test("AC70: a second execute of one import id answers the stored state and the queue holds one job", async () => {
        const { import_id } = await previewFg();

        const first = await execute("FG", import_id, IMPORT_OWNER);
        const second = await execute("FG", import_id, IMPORT_OWNER);

        expect(first).toEqual({ import_id, state: "QUEUED" });
        expect(second).toEqual({ import_id, state: "QUEUED" });
        expect(await jobIds()).toEqual([import_id]);
    });

    test("AB17: two parallel identical executes answer the same state and add one job", async () => {
        const { import_id } = await previewFg();

        const results = await Promise.all([execute("FG", import_id, IMPORT_OWNER), execute("FG", import_id, IMPORT_OWNER)]);

        expect(results).toEqual([{ import_id, state: "QUEUED" }, { import_id, state: "QUEUED" }]);
        expect(await jobIds()).toEqual([import_id]);
    });

    test("a repeat answers the stored RUNNING or DONE state and adds no job", async () => {
        const { import_id } = await previewFg();
        await execute("FG", import_id, IMPORT_OWNER);
        await getItemStockImportQueue().obliterate({ force: true });
        const stored = (await readStoredStatus(import_id))!;

        await writeStoredStatus(import_id, IMPORT_OWNER, { ...stored.data, state: "RUNNING", processed: 1 });
        const running = await execute("FG", import_id, IMPORT_OWNER);
        await writeStoredStatus(import_id, IMPORT_OWNER, { ...stored.data, state: "DONE", processed: 3, posted: 2, skipped: 1 });
        const done = await execute("FG", import_id, IMPORT_OWNER);

        expect(running).toEqual({ import_id, state: "RUNNING" });
        expect(done).toEqual({ import_id, state: "DONE" });
        expect(await jobIds()).toEqual([]);
    });

    test("a repeat of a QUEUED import adds the job again when the first add was lost", async () => {
        const { import_id } = await previewFg();
        await execute("FG", import_id, IMPORT_OWNER);
        await getItemStockImportQueue().obliterate({ force: true });

        const repeat = await execute("FG", import_id, IMPORT_OWNER);

        expect(repeat).toEqual({ import_id, state: "QUEUED" });
        expect(await jobIds()).toEqual([import_id]);
    });

    test("AC73: a held lock of another import id answers 409 and creates no status and no job", async () => {
        const { import_id } = await previewFg();
        const otherId = newImportId();
        await redisClient.set(IMPORT_LOCK_KEY("FG", warehouseId), otherId, "EX", 900);

        await expect(execute("FG", import_id, IMPORT_OWNER)).rejects.toMatchObject(IN_PROGRESS);

        expect(await redisClient.get(IMPORT_LOCK_KEY("FG", warehouseId))).toBe(otherId);
        expect(await redisClient.exists(IMPORT_STATUS_KEY(import_id))).toBe(0);
        expect(await jobIds()).toEqual([]);
    });

    test("AC73: a second import of the same Warehouse and type answers 409 while the first one holds the lock", async () => {
        // One account keeps one live preview per item type (T14 F2), so the second import belongs to another account.
        const first = await previewFg();
        const second = await previewFg(undefined, OTHER_OWNER);
        await execute("FG", first.import_id, IMPORT_OWNER);

        await expect(execute("FG", second.import_id, OTHER_OWNER)).rejects.toMatchObject(IN_PROGRESS);

        expect(await jobIds()).toEqual([first.import_id]);
    });

    test("a lock of this import id from an earlier execute continues, and the execute leaves its value as it is", async () => {
        const { import_id } = await previewFg();
        await redisClient.set(IMPORT_LOCK_KEY("FG", warehouseId), import_id, "EX", 900);

        const result = await execute("FG", import_id, IMPORT_OWNER);

        expect(result).toEqual({ import_id, state: "QUEUED" });
        expect(await redisClient.get(IMPORT_LOCK_KEY("FG", warehouseId))).toBe(import_id);
        expect(await jobIds()).toEqual([import_id]);
    });

    test("IMPORT_NO_VALID_ROWS: a preview with no valid row answers 400 and creates no status, no lock, and no job", async () => {
        const { import_id, counts } = await previewFg(["SKU,QTY", `${P}GOR-30,abc`, `${P}NEW-1,`, `${P}NOPE,5`]);

        await expect(execute("FG", import_id, IMPORT_OWNER)).rejects.toMatchObject({
            statusCode: 400,
            code: "IMPORT_NO_VALID_ROWS",
            message: "Tidak ada baris yang valid untuk diimpor.",
        });

        expect(counts.valid).toBe(0);
        expect(await redisClient.exists(IMPORT_STATUS_KEY(import_id))).toBe(0);
        expect(await redisClient.exists(IMPORT_LOCK_KEY("FG", warehouseId))).toBe(0);
        expect(await jobIds()).toEqual([]);
    });

    test("AC72: a foreign owner, an unknown id, and the other item type answer 404 and touch nothing", async () => {
        const { import_id } = await previewFg();

        await expect(execute("FG", import_id, OTHER_OWNER)).rejects.toMatchObject(NOT_FOUND);
        await expect(execute("FG", newImportId(), IMPORT_OWNER)).rejects.toMatchObject(NOT_FOUND);
        await expect(execute("RM", import_id, IMPORT_OWNER)).rejects.toMatchObject(NOT_FOUND);

        expect(await redisClient.exists(IMPORT_STATUS_KEY(import_id))).toBe(0);
        expect(await redisClient.exists(IMPORT_LOCK_KEY("FG", warehouseId))).toBe(0);
        expect(await jobIds()).toEqual([]);
    });

    test("L364: a failed add frees the status and the lock that this execute wrote, then answers the error", async () => {
        const { import_id } = await previewFg();
        const add = spyOn(getItemStockImportQueue(), "add").mockRejectedValue(new Error("redis down"));
        try {
            await expect(execute("FG", import_id, IMPORT_OWNER)).rejects.toThrow("redis down");
        } finally {
            add.mockRestore();
        }

        expect(await redisClient.exists(IMPORT_STATUS_KEY(import_id))).toBe(0);
        expect(await redisClient.exists(IMPORT_LOCK_KEY("FG", warehouseId))).toBe(0);

        const retry = await execute("FG", import_id, IMPORT_OWNER);
        expect(retry).toEqual({ import_id, state: "QUEUED" });
    });

    test("L364: a failed add never frees a lock that another import took in the meantime", async () => {
        const { import_id } = await previewFg();
        const otherId = newImportId();
        const add = spyOn(getItemStockImportQueue(), "add").mockImplementation(async () => {
            await redisClient.set(IMPORT_LOCK_KEY("FG", warehouseId), otherId, "EX", 900);
            throw new Error("redis down");
        });
        try {
            await expect(execute("FG", import_id, IMPORT_OWNER)).rejects.toThrow("redis down");
        } finally {
            add.mockRestore();
        }

        expect(await redisClient.get(IMPORT_LOCK_KEY("FG", warehouseId))).toBe(otherId);
        expect(await redisClient.exists(IMPORT_STATUS_KEY(import_id))).toBe(0);
    });

    test("L364: a failed add keeps a lock of this import that an earlier execute wrote", async () => {
        const { import_id } = await previewFg();
        await redisClient.set(IMPORT_LOCK_KEY("FG", warehouseId), import_id, "EX", 900);
        const add = spyOn(getItemStockImportQueue(), "add").mockRejectedValue(new Error("redis down"));
        try {
            await expect(execute("FG", import_id, IMPORT_OWNER)).rejects.toThrow("redis down");
        } finally {
            add.mockRestore();
        }

        expect(await redisClient.get(IMPORT_LOCK_KEY("FG", warehouseId))).toBe(import_id);
        expect(await redisClient.exists(IMPORT_STATUS_KEY(import_id))).toBe(0);
    });

    test("a stored status that cannot be read frees the lock this execute took and answers 409", async () => {
        const { import_id } = await previewFg();
        await redisClient.set(IMPORT_STATUS_KEY(import_id), "not json{", "EX", 900);

        await expect(execute("FG", import_id, IMPORT_OWNER)).rejects.toMatchObject(IN_PROGRESS);

        expect(await redisClient.exists(IMPORT_LOCK_KEY("FG", warehouseId))).toBe(0);
        expect(await jobIds()).toEqual([]);
    });
});
