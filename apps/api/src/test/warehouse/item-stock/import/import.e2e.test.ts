import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { Worker } from "bullmq";
import {
    ResponseEnqueueItemStockImportSchema,
    ResponseItemStockImportPreviewSchema,
    ResponseItemStockImportStatusSchema,
} from "@erp/shared/warehouse/item-stock/import/import.schema";
import {
    ResponseItemStockCardSchema,
    ResponseItemStockSchema,
    ResponseItemStockSummarySchema,
} from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { getItemStockImportQueue } from "../../../../modules/application/warehouse/item-stock/import/queue/item-stock-import.queue.js";
import { createItemStockImportWorker } from "../../../../modules/application/warehouse/item-stock/import/queue/item-stock-import.worker.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { cleanupItemStock, monthKey, query } from "../stock.fixture.js";
import { clearImportRedis, IMPORT_OWNER, OTHER_OWNER, seedItems, seedWarehouse } from "./import.fixture.js";

// Item stock import end to end (T13; N5, N9): the route, the queue, a real worker, the status route, and the reads.
// AC65 (preview, execute, status, Daftar), AC84 (Kartu Stok and Ringkasan, no back-dating), AB16 and AC70 part 3
// (the same file again after a success), BR45 (an FG and an RM import of one Warehouse side by side).
// The worker is the real `createItemStockImportWorker()`; the tests wait for the status that the routes show.

const P = "ie2e-";
const BASE = "/api/app/warehouse/item-stock";
const WAREHOUSE = `${P}gfg-sby`;
const HAS_STOCK_TEXT = "Item sudah punya stok di gudang ini. Pakai Adjust.";
const FILE = ["SKU,QTY", `${P}GOR-30,12`, `${P}KTB-OTB,8`, `${P}NEW-1,`];

let worker: Worker;
let token = "";
let warehouseId = "";
let itemIds: Record<string, string> = {};

const auth = (): Record<string, string> => ({ Authorization: `Bearer ${token}` });
const getRoute = (path: string) => app.request(`${BASE}${path}`, { headers: auth() });
const dataOf = async (res: Response) => ((await res.json()) as { data: Record<string, unknown> }).data;

const upload = (type: "fg" | "rm", lines: string[], slug = WAREHOUSE) => {
    const form = new FormData();
    form.append("location_slug", slug);
    form.append("file", new File([lines.join("\n")], "saldo.csv", { type: "text/csv" }));
    return app.request(`${BASE}/${type}/import/preview`, { method: "POST", headers: auth(), body: form });
};
const execute = (type: "fg" | "rm", importId: string) =>
    app.request(`${BASE}/${type}/import/execute`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...auth() },
        body: JSON.stringify({ import_id: importId }),
    });

// Runs the calls of `run` as another account with the same keys (the helpers above read the module `token`).
async function asOtherOwner<T>(run: () => Promise<T>): Promise<T> {
    const saved = token;
    token = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        email: OTHER_OWNER,
        perms: ["warehouse:item-stock:fg:read", "warehouse:item-stock:fg:write", "warehouse:item-stock:rm:read", "warehouse:item-stock:rm:write"],
        is_system: false,
    });
    try {
        return await run();
    } finally {
        token = saved;
    }
}

async function previewOf(type: "fg" | "rm", lines: string[]) {
    const res = await upload(type, lines);
    expect(res.status).toBe(200);
    return ResponseItemStockImportPreviewSchema.parse(await dataOf(res));
}

// Polls the status route until the state is final. A job that never ends fails the test after 15 s.
async function statusWhenFinal(type: "fg" | "rm", importId: string) {
    for (let wait = 0; wait < 150; wait++) {
        const res = await getRoute(`/${type}/import/status/${importId}`);
        expect(res.status).toBe(200);
        const status = ResponseItemStockImportStatusSchema.parse(await dataOf(res));
        if (status.state === "DONE" || status.state === "FAILED") return status;
        await Bun.sleep(100);
    }
    throw new Error("The import did not end in 15 s");
}

// The database clock, so that no clock skew between the app and the database can fail the posting-time check (N9).
const dbClock = async (): Promise<Date> => {
    const [row] = await prisma.$queryRaw<Array<{ t: Date }>>`SELECT (clock_timestamp() AT TIME ZONE 'UTC') AS t`;
    return row!.t;
};
const movementsOf = (importId: string) =>
    prisma.itemStockMovement.findMany({ where: { posting_group_id: importId }, orderBy: { item: { sku: "asc" } }, include: { item: { select: { sku: true } } } });
const goodQty = async (itemId: string): Promise<string> => {
    const row = await prisma.itemStockBalance.findFirst({ where: { item_id: itemId, warehouse_id: warehouseId, stock_condition: "GOOD" } });
    return row ? row.qty.toFixed(0) : "none";
};

// A full import of the standard file: preview, execute, wait for the end.
async function importFile(lines = FILE): Promise<string> {
    const { import_id } = await previewOf("fg", lines);
    expect((await execute("fg", import_id)).status).toBe(202);
    expect((await statusWhenFinal("fg", import_id)).state).toBe("DONE");
    return import_id;
}

beforeAll(async () => {
    token = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        email: IMPORT_OWNER,
        perms: ["warehouse:item-stock:fg:read", "warehouse:item-stock:fg:write", "warehouse:item-stock:rm:read", "warehouse:item-stock:rm:write"],
        is_system: false,
    });
    worker = createItemStockImportWorker();
});

beforeEach(async () => {
    await cleanupItemStock(P);
    await clearImportRedis();
    await getItemStockImportQueue().obliterate({ force: true });
    warehouseId = await seedWarehouse(P, "gfg-sby");
    itemIds = { ...(await seedItems(P, "FG", ["GOR-30", "KTB-OTB", "NEW-1"])), ...(await seedItems(P, "RM", ["FO-AAA"])) };
});

afterAll(async () => {
    await worker.close();
    await cleanupItemStock(P);
    await clearImportRedis();
    await getItemStockImportQueue().obliterate({ force: true });
});

describe("AC65 through the route, the queue, and the status", () => {
    test("2 rows post, NEW-1 is skipped, and the Daftar shows 12 and 8 with 0 for NEW-1", async () => {
        const previewRes = await previewOf("fg", FILE);
        expect(previewRes.counts).toEqual({ valid: 2, skipped: 1, error: 0 });

        const before = await dbClock();
        const res = await execute("fg", previewRes.import_id);
        expect(res.status).toBe(202);
        expect(ResponseEnqueueItemStockImportSchema.parse(await dataOf(res))).toMatchObject({ import_id: previewRes.import_id });

        const status = await statusWhenFinal("fg", previewRes.import_id);
        expect(status).toMatchObject({ state: "DONE", total: 3, processed: 3, posted: 2, skipped: 1, failed: 0, failed_reason: null, rows: [] });

        const movements = await movementsOf(previewRes.import_id);
        expect(movements.map((row) => [row.item.sku, row.movement_type, row.stock_condition, row.qty.toFixed(0), row.qty_before.toFixed(0), row.qty_after.toFixed(0)])).toEqual([
            [`${P}GOR-30`, "IN", "GOOD", "12", "0", "12"],
            [`${P}KTB-OTB`, "IN", "GOOD", "8", "0", "8"],
        ]);
        for (const row of movements) {
            expect(row.reason).toBe("Impor saldo awal");
            expect(row.actor).toBe(IMPORT_OWNER);
            expect(row.warehouse_id).toBe(warehouseId);
            // N9: the database clock before the execute is the lower bound of the posting time of the worker.
            expect(row.created_at.getTime()).toBeGreaterThan(before.getTime());
        }

        const list = ResponseItemStockSchema.parse(await dataOf(await getRoute(`/fg?${query({ search: P })}`)));
        const goodOf = (sku: string) => list.items.find((row) => row.sku === `${P}${sku}`)?.good_qty;
        expect([goodOf("GOR-30"), goodOf("KTB-OTB"), goodOf("NEW-1")]).toEqual([12, 8, 0]);
    });

    test("the job of the execute sits in the queue under the import id, and the worker takes it", async () => {
        const { import_id } = await previewOf("fg", FILE);
        await execute("fg", import_id);

        // The job is the only record of the execute that the worker reads; a fast worker may have finished it already.
        const job = await getItemStockImportQueue().getJob(import_id);
        expect(job?.data).toEqual({ import_id, type: "FG", actor_email: IMPORT_OWNER });

        await statusWhenFinal("fg", import_id);
        expect(await getItemStockImportQueue().getJobs()).toHaveLength(1);
    });
});

describe("AC84 the Kartu Stok and the Ringkasan after the import (BR44)", () => {
    test("the Kartu Stok of GOR-30 shows Saldo awal 0 and one row Impor saldo awal, Masuk 12, Saldo 12", async () => {
        await importFile();

        const res = await getRoute(`/fg/${itemIds["GOR-30"]}/card?${query({ location_slug: WAREHOUSE, stock_condition: "GOOD", period_month: monthKey(0) })}`);

        expect(res.status).toBe(200);
        const card = ResponseItemStockCardSchema.parse(await dataOf(res));
        expect(card.summary).toEqual({ opening_qty: 0, in_qty: 12, out_qty: 0, closing_qty: 12 });
        expect(card.items.map((row) => [row.reason, row.movement_type, row.in_qty, row.out_qty, row.balance_qty])).toEqual([["Impor saldo awal", "IN", 12, 0, 12]]);
    });

    test("the Ringkasan of this month shows 0, 12, 0, 12 and the month before shows zeros: no back-dating", async () => {
        await importFile();
        const summary = async (month: string) => {
            const res = await getRoute(`/fg/summary?${query({ search: P, period_month: month, period_month_to: month })}`);
            expect(res.status).toBe(200);
            const row = ResponseItemStockSummarySchema.parse(await dataOf(res)).items.find((item) => item.sku === `${P}GOR-30`);
            return row ? [row.opening_qty, row.in_qty, row.out_qty, row.closing_qty] : null;
        };

        expect(await summary(monthKey(0))).toEqual([0, 12, 0, 12]);
        expect(await summary(monthKey(-1))).toEqual([0, 0, 0, 0]);
    });
});

describe("AB16 and AC70 part 3 the same file again after a success (BR43)", () => {
    test("the preview of the same file refuses every row of an item with stock, and the execute has nothing to post", async () => {
        await importFile();

        const again = await previewOf("fg", FILE);

        expect(again.counts).toEqual({ valid: 0, skipped: 1, error: 2 });
        expect(again.rows.filter((row) => row.result === "ERROR").map((row) => [row.sku, row.message])).toEqual([
            [`${P}GOR-30`, HAS_STOCK_TEXT],
            [`${P}KTB-OTB`, HAS_STOCK_TEXT],
        ]);
        const res = await execute("fg", again.import_id);
        expect(res.status).toBe(400);
        expect(await goodQty(itemIds["GOR-30"]!)).toBe("12");
        expect(await goodQty(itemIds["KTB-OTB"]!)).toBe("8");
    });

    test("a second preview taken before the first execute is skipped by the worker row by row, and no balance changes", async () => {
        // One account keeps one live preview per item type (T14 F2), so the second preview belongs to another account.
        const first = await previewOf("fg", FILE);
        const second = await asOtherOwner(() => previewOf("fg", FILE));
        expect(second.counts.valid).toBe(2);
        await execute("fg", first.import_id);
        expect((await statusWhenFinal("fg", first.import_id)).state).toBe("DONE");

        const status = await asOtherOwner(async () => {
            expect((await execute("fg", second.import_id)).status).toBe(202);
            return statusWhenFinal("fg", second.import_id);
        });

        expect(status).toMatchObject({ state: "DONE", posted: 0, skipped: 3, failed: 0 });
        expect(status.rows.map((row) => [row.sku, row.result, row.message])).toEqual([
            [`${P}GOR-30`, "SKIPPED", HAS_STOCK_TEXT],
            [`${P}KTB-OTB`, "SKIPPED", HAS_STOCK_TEXT],
        ]);
        expect(await movementsOf(second.import_id)).toHaveLength(0);
        expect(await goodQty(itemIds["GOR-30"]!)).toBe("12");
        expect(await goodQty(itemIds["KTB-OTB"]!)).toBe("8");
    });
});

describe("BR45 an FG import and an RM import of one Warehouse run side by side", () => {
    test("both executes answer 202 and both imports end DONE with their own movements", async () => {
        const fg = await previewOf("fg", ["SKU,QTY", `${P}GOR-30,12`]);
        const rm = await previewOf("rm", ["SKU,QTY", `${P}FO-AAA,2.5`]);

        const [fgRes, rmRes] = await Promise.all([execute("fg", fg.import_id), execute("rm", rm.import_id)]);

        expect([fgRes.status, rmRes.status]).toEqual([202, 202]);
        expect((await statusWhenFinal("fg", fg.import_id)).posted).toBe(1);
        expect((await statusWhenFinal("rm", rm.import_id)).posted).toBe(1);
        expect((await movementsOf(fg.import_id)).map((row) => [row.item.sku, row.qty.toFixed(2)])).toEqual([[`${P}GOR-30`, "12.00"]]);
        expect((await movementsOf(rm.import_id)).map((row) => [row.item.sku, row.qty.toFixed(2)])).toEqual([[`${P}FO-AAA`, "2.50"]]);
        expect(await goodQty(itemIds["GOR-30"]!)).toBe("12");
    });
});
