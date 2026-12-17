import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { UnrecoverableError } from "bullmq";
import { ResponseItemStockSalesImportStatusSchema } from "@erp/shared/warehouse/stock/outlet-sales/outlet-sales.schema";
import prisma from "../../../../config/prisma.js";
import { redisClient } from "../../../../config/redis.js";
import { execute, getStatus, preview } from "../../../../modules/application/warehouse/stock/outlet-sales/outlet-sales.service.js";
import { getItemStockSalesImportQueue } from "../../../../modules/application/warehouse/stock/outlet-sales/queue/outlet-sales.queue.js";
import {
    processItemStockSalesImportJob,
    recordItemStockSalesImportFailure,
} from "../../../../modules/application/warehouse/stock/outlet-sales/queue/outlet-sales.worker.js";
import { assignIntegrationClient, postOutletStock } from "../outlet/outlet.fixture.js";
import {
    cleanupSalesImport,
    clearSalesImportRedis,
    codeOf,
    csvFile,
    postGoodAt,
    SALES_OTHER_OWNER,
    SALES_OWNER,
    SALES_STATUS_KEY,
    seedFgItems,
    seedOutlets,
} from "./outlet-sales.fixture.js";

// S7g worker (AC164, AC166 execute part, AC167, AC169, AC170 execute part, AC174 last clause; BR90, BR91, BR92; A42; D12, J03, J06, J10, T08).
// The tests call the processor with a fake job against the real test Postgres and Redis. The execute service creates the status first, as in production.

const P = "osw-";
const code = (tag: string): string => codeOf(P, tag);
const SALES_DATE = "2026-12-05";
const jobOf = (importId: string, actor = SALES_OWNER) => ({ data: { import_id: importId, actor_email: actor } });

let outlets: Awaited<ReturnType<typeof seedOutlets>>;
let items: Record<string, string>;

const previewOf = (lines: string[], owner = SALES_OWNER, date = SALES_DATE) =>
    preview(csvFile(["OUTLET,SKU,QTY", ...lines]), { sales_date: new Date(date), original_filename: "penjualan.csv" }, owner);
// The preview and the execute run first, then the processor runs as the worker would.
async function runImport(lines: string[], over: { owner?: string; date?: string; between?: (importId: string) => Promise<void> } = {}) {
    const owner = over.owner ?? SALES_OWNER;
    const { import_id } = await previewOf(lines, owner, over.date);
    await over.between?.(import_id);
    await execute(import_id, owner);
    const result = await processItemStockSalesImportJob(jobOf(import_id, owner));
    return { importId: import_id, result };
}
const balance = async (outletId: string, sku: string, condition: "GOOD" | "RETURN" = "GOOD"): Promise<string> => {
    const row = await prisma.itemStockBalance.findFirst({ where: { outlet_id: outletId, item_id: items[sku]!, stock_condition: condition } });
    return row ? row.qty.toFixed(0) : "none";
};
const dbClock = async (): Promise<Date> => {
    const [row] = await prisma.$queryRaw<Array<{ t: Date }>>`SELECT (clock_timestamp() AT TIME ZONE 'UTC') AS t`;
    return row!.t;
};
const movementsOf = (importId: string) =>
    prisma.itemStockMovement.findMany({
        where: { posting_group_id: importId },
        orderBy: [{ outlet: { code: "asc" } }, { item: { sku: "asc" } }],
        include: { outlet: { select: { code: true } }, item: { select: { sku: true } } },
    });
const statusOf = (importId: string, owner = SALES_OWNER) => getStatus(importId, owner);
const headerCount = () => prisma.itemStockSalesImport.count({ where: { outlets: { some: { outlet: { slug: { startsWith: P } } } } } });

beforeEach(async () => {
    await cleanupSalesImport(P);
    await clearSalesImportRedis();
    await getItemStockSalesImportQueue().obliterate({ force: true });
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [SALES_OWNER, SALES_OTHER_OWNER] } } });
    outlets = await seedOutlets(P, ["tp", "gc"]);
    items = await seedFgItems(P, ["GOR-30", "ABC-10"]);
    await postGoodAt(outlets.tp!.id, items["GOR-30"]!, 10);
    await postGoodAt(outlets.gc!.id, items["GOR-30"]!, 5);
    await postGoodAt(outlets.tp!.id, items["ABC-10"]!, 4);
});
afterAll(async () => {
    await cleanupSalesImport(P);
    await clearSalesImportRedis();
    await getItemStockSalesImportQueue().obliterate({ force: true });
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [SALES_OWNER, SALES_OTHER_OWNER] } } });
});

describe("posting (AC164, AC167, BR90, A42)", () => {
    test("AC164: posts GOOD OUT per row in one posting group at the posting time, with the sales date on the document", async () => {
        const { import_id } = await previewOf([`${code("tp")},${P}GOR-30,3`, `${code("gc")},${P}GOR-30,2`]);
        await execute(import_id, SALES_OWNER);
        const before = await dbClock();

        const result = await processItemStockSalesImportJob(jobOf(import_id));

        expect(await balance(outlets.tp!.id, "GOR-30")).toBe("7");
        expect(await balance(outlets.gc!.id, "GOR-30")).toBe("3");
        const header = await prisma.itemStockSalesImport.findUniqueOrThrow({ where: { id: import_id }, include: { outlets: true } });
        expect(header).toMatchObject({
            status: "POSTED", outlet_count: 2, line_count: 2, original_filename: "penjualan.csv", created_by: SALES_OWNER, version: 1,
        });
        expect(header.sales_qty.toFixed(0)).toBe("5");
        expect(header.customer_return_qty.toFixed(0)).toBe("0");
        expect(header.sales_date.toISOString().slice(0, 10)).toBe(SALES_DATE);
        expect(header.document_number).toMatch(/^IPO-\d{6}-\d{5}$/);
        expect(header.slug).toBe(header.document_number.toLowerCase());
        expect(header.outlets.map((row) => row.is_active)).toEqual([true, true]);
        expect(result).toEqual({ state: "DONE", slug: header.slug });
        const movements = await movementsOf(import_id);
        expect(movements.map((row) => [row.outlet?.code, row.item.sku, row.movement_type, row.stock_condition, row.qty.toFixed(0), row.qty_before.toFixed(0), row.qty_after.toFixed(0)])).toEqual([
            [code("gc"), `${P}GOR-30`, "OUT", "GOOD", "2", "5", "3"],
            [code("tp"), `${P}GOR-30`, "OUT", "GOOD", "3", "10", "7"],
        ]);
        for (const row of movements) {
            expect(row.reason).toBe("Penjualan outlet");
            expect(row.actor).toBe(SALES_OWNER);
            expect(row.posting_group_id).toBe(import_id);
            expect(row.sales_import_id).toBe(import_id);
            expect(row.warehouse_id).toBeNull();
            // The posting time, not the sales date (BR90, ADR 0023 decision 3): after the clock read before the worker ran.
            expect(row.created_at.getTime()).toBeGreaterThan(before.getTime());
        }
        // posted_at is the movement time of the same posting.
        expect(header.posted_at.getTime()).toBeGreaterThan(before.getTime());
        expect(Math.abs(header.posted_at.getTime() - movements[0]!.created_at.getTime())).toBeLessThan(5_000);
        expect(header.posted_at.toISOString().slice(0, 10)).not.toBe(SALES_DATE);
        // The Kartu Stok row names the sales date through the document link.
        const card = await prisma.itemStockMovement.findFirstOrThrow({
            where: { outlet_id: outlets.tp!.id, item_id: items["GOR-30"]!, sales_import_id: import_id },
            select: { movement_type: true, qty: true, sales_import: { select: { sales_date: true, document_number: true } } },
        });
        expect(card.movement_type).toBe("OUT");
        expect(card.qty.toFixed(0)).toBe("3");
        expect(card.sales_import?.sales_date.toISOString().slice(0, 10)).toBe(SALES_DATE);
    });

    test("AC164: the lines hold the signed file QTY per outlet and item, and the status ends DONE with the slug", async () => {
        const { importId, result } = await runImport([`${code("tp")},${P}GOR-30,3`, `${code("tp")},${P}ABC-10,-2`, `${code("gc")},${P}GOR-30,0`]);

        const lines = await prisma.itemStockSalesImportLine.findMany({
            where: { import_id: importId },
            orderBy: { item: { sku: "asc" } },
            include: { item: { select: { sku: true } } },
        });
        expect(lines.map((line) => [line.item.sku, line.qty.toFixed(0), line.item_type])).toEqual([[`${P}ABC-10`, "-2", "FG"], [`${P}GOR-30`, "3", "FG"]]);
        const status = await statusOf(importId);
        expect(ResponseItemStockSalesImportStatusSchema.safeParse(status).success).toBe(true);
        expect(status).toEqual({ state: "DONE", failed_reason: null, failed_rows: [], slug: result.slug ?? null });
        // The zero row posts nothing and the outlet without a valid row has no outlet row (AC166).
        expect(await prisma.itemStockSalesImportOutlet.count({ where: { import_id: importId } })).toBe(1);
        expect(await balance(outlets.gc!.id, "GOR-30")).toBe("5");
    });

    test("AC166: a file with one valid row and one zero row posts one movement and the zero row posts nothing", async () => {
        const { importId } = await runImport([`${code("tp")},${P}GOR-30,0`, `${code("gc")},${P}GOR-30,1`]);

        expect((await movementsOf(importId)).map((row) => row.qty.toFixed(0))).toEqual(["1"]);
        expect(await balance(outlets.gc!.id, "GOR-30")).toBe("4");
        expect(await balance(outlets.tp!.id, "GOR-30")).toBe("10");
    });

    test("AB40, AC167: a negative QTY posts RETURN IN for the absolute value, GOOD stays, and the sale of ABC-10 reaches 0", async () => {
        const { importId } = await runImport([`${code("tp")},${P}GOR-30,-2`, `${code("tp")},${P}ABC-10,4`]);

        expect(await balance(outlets.tp!.id, "GOR-30", "GOOD")).toBe("10");
        expect(await balance(outlets.tp!.id, "GOR-30", "RETURN")).toBe("2");
        expect(await balance(outlets.tp!.id, "ABC-10", "GOOD")).toBe("0");
        const returned = (await movementsOf(importId)).find((row) => row.stock_condition === "RETURN")!;
        expect([returned.movement_type, returned.qty.toFixed(0), returned.reason]).toEqual(["IN", "2", "Retur pelanggan outlet"]);
        const header = await prisma.itemStockSalesImport.findUniqueOrThrow({ where: { id: importId } });
        expect([header.sales_qty.toFixed(0), header.customer_return_qty.toFixed(0), header.line_count]).toEqual(["4", "2", 2]);
        const outletRow = await prisma.itemStockSalesImportLine.findMany({ where: { import_id: importId } });
        expect(outletRow.map((line) => line.qty.toFixed(0)).sort()).toEqual(["-2", "4"]);
    });

    test("writes one activity log row for the posted import after the commit", async () => {
        const { importId } = await runImport([`${code("tp")},${P}GOR-30,3`]);

        const header = await prisma.itemStockSalesImport.findUniqueOrThrow({ where: { id: importId } });
        const rows = await prisma.loggingActivity.findMany({ where: { email: SALES_OWNER, description: { contains: `Posted item stock sales import ${header.document_number}` } } });
        expect(rows).toHaveLength(1);
        expect(rows[0]!.activity).toBe("CREATE");
    });

    // S11 (BR16, AC25) replaces the AC174 last clause (BR84): an outlet assigned after a clean preview refuses the post.
    test("AC25: an outlet that an integration client manages ends the job FAILED and posts nothing", async () => {
        const { importId } = await runImport([`${code("tp")},${P}GOR-30,3`], {
            between: async () => { await assignIntegrationClient(P, outlets.tp!.id); },
        });

        expect(await statusOf(importId)).toMatchObject({ state: "FAILED", failed_reason: "STOCK_LOCATION_INTEGRATION_MANAGED" });
        expect(await balance(outlets.tp!.id, "GOR-30")).toBe("10");
        expect(await headerCount()).toBe(0);
    });

    test("numbers follow each other: the second import of the month has the next number", async () => {
        const first = await runImport([`${code("tp")},${P}GOR-30,1`]);
        const second = await runImport([`${code("gc")},${P}GOR-30,1`]);

        const [a, b] = await Promise.all([first.importId, second.importId].map((id) => prisma.itemStockSalesImport.findUniqueOrThrow({ where: { id } })));
        expect(Number(b!.document_number.slice(-5))).toBe(Number(a!.document_number.slice(-5)) + 1);
        expect(b!.document_number.slice(0, 10)).toBe(a!.document_number.slice(0, 10));
    });
});

describe("retry after commit (J03, T08)", () => {
    test("a second run of the processor after the commit answers DONE with the same slug and posts nothing again", async () => {
        const { importId, result } = await runImport([`${code("tp")},${P}GOR-30,3`]);
        const movementCount = await prisma.itemStockMovement.count({ where: { posting_group_id: importId } });
        await redisClient.del(`item-stock-sales-import:preview:${importId}`);

        const again = await processItemStockSalesImportJob(jobOf(importId));

        expect(again).toEqual(result);
        expect(await headerCount()).toBe(1);
        expect(await prisma.itemStockMovement.count({ where: { posting_group_id: importId } })).toBe(movementCount);
        expect(await balance(outlets.tp!.id, "GOR-30")).toBe("7");
        expect(await statusOf(importId)).toMatchObject({ state: "DONE", slug: result.slug });
    });
});

describe("failures write FAILED and post nothing (BR91, BR92, A42, AC169)", () => {
    test("AC169: stock that changed after the preview fails the whole import and names the row", async () => {
        const lines = [`${code("tp")},${P}GOR-30,4`, `${code("gc")},${P}GOR-30,1`];
        const { importId, result } = await runImport(lines, {
            between: async () => { await postOutletStock(outlets.tp!.id, [{ itemId: items["GOR-30"]!, delta: -7 }]); },
        });

        expect(result.state).toBe("FAILED");
        const status = await statusOf(importId);
        expect(ResponseItemStockSalesImportStatusSchema.safeParse(status).success).toBe(true);
        expect(status).toEqual({
            state: "FAILED",
            failed_reason: "STOCK_INSUFFICIENT",
            failed_rows: [{ row_number: 2, outlet_code: code("tp"), sku: `${P}GOR-30`, message: "Melebihi stok Good outlet (Stok: 3)" }],
            slug: null,
        });
        expect(await balance(outlets.tp!.id, "GOR-30")).toBe("3");
        expect(await balance(outlets.gc!.id, "GOR-30")).toBe("5");
        expect(await prisma.itemStockMovement.count({ where: { sales_import_id: importId } })).toBe(0);
        expect(await prisma.itemStockSalesImport.count({ where: { id: importId } })).toBe(0);
        expect(await prisma.itemStockSalesImportOutlet.count({ where: { import_id: importId } })).toBe(0);
    });

    test("A42: a shortage on the last row rolls back the rows before it, the header, and the outlet rows", async () => {
        const { importId, result } = await runImport([`${code("gc")},${P}GOR-30,1`, `${code("tp")},${P}ABC-10,4`], {
            between: async () => { await postOutletStock(outlets.tp!.id, [{ itemId: items["ABC-10"]!, delta: -1 }]); },
        });

        expect(result.state).toBe("FAILED");
        expect(await balance(outlets.gc!.id, "GOR-30")).toBe("5");
        expect(await balance(outlets.tp!.id, "ABC-10")).toBe("3");
        expect(await headerCount()).toBe(0);
        expect(await prisma.itemStockSalesImportLine.count({ where: { import_id: importId } })).toBe(0);
    });

    test("AC170 execute part: a second import of one outlet and date fails with SALES_IMPORT_DUPLICATE and names the outlet", async () => {
        const first = await previewOf([`${code("tp")},${P}GOR-30,3`], SALES_OWNER);
        const second = await previewOf([`${code("tp")},${P}GOR-30,2`, `${code("gc")},${P}GOR-30,1`], SALES_OTHER_OWNER);
        await execute(first.import_id, SALES_OWNER);
        await execute(second.import_id, SALES_OTHER_OWNER);

        await processItemStockSalesImportJob(jobOf(first.import_id, SALES_OWNER));
        const result = await processItemStockSalesImportJob(jobOf(second.import_id, SALES_OTHER_OWNER));

        expect(result.state).toBe("FAILED");
        const status = await statusOf(second.import_id, SALES_OTHER_OWNER);
        expect(status.failed_reason).toBe("SALES_IMPORT_DUPLICATE");
        expect(status.failed_rows).toHaveLength(1);
        expect(status.failed_rows[0]).toMatchObject({ row_number: 2, outlet_code: code("tp"), sku: `${P}GOR-30` });
        expect(status.failed_rows[0]!.message).toContain("Outlet ini sudah diimpor untuk tanggal 2026-12-05");
        const firstHeader = await prisma.itemStockSalesImport.findUniqueOrThrow({ where: { id: first.import_id } });
        expect(status.failed_rows[0]!.message).toContain(firstHeader.document_number);
        // Nothing of the second file posts, also the row of the other outlet (A42).
        expect(await balance(outlets.tp!.id, "GOR-30")).toBe("7");
        expect(await balance(outlets.gc!.id, "GOR-30")).toBe("5");
        expect(await prisma.itemStockSalesImport.count({ where: { id: second.import_id } })).toBe(0);
    });

    test("AC170 execute part: a file for the same date with the other outlet only posts, and so does another sales date", async () => {
        await runImport([`${code("tp")},${P}GOR-30,3`]);

        const other = await runImport([`${code("gc")},${P}GOR-30,1`], { owner: SALES_OTHER_OWNER });
        const later = await runImport([`${code("tp")},${P}GOR-30,1`], { date: "2026-12-06" });

        expect(other.result.state).toBe("DONE");
        expect(later.result.state).toBe("DONE");
        expect(await balance(outlets.tp!.id, "GOR-30")).toBe("6");
    });

    test("a trashed outlet after the preview fails with STOCK_LOCATION_INVALID and posts nothing", async () => {
        const { importId, result } = await runImport([`${code("tp")},${P}GOR-30,3`, `${code("gc")},${P}GOR-30,1`], {
            between: async () => { await prisma.outlet.update({ where: { id: outlets.tp!.id }, data: { deleted_at: new Date() } }); },
        });

        expect(result.state).toBe("FAILED");
        const status = await statusOf(importId);
        expect(status.failed_reason).toBe("STOCK_LOCATION_INVALID");
        expect(status.failed_rows).toEqual([{ row_number: 2, outlet_code: code("tp"), sku: `${P}GOR-30`, message: `Outlet '${code("tp")}' ada di Trash` }]);
        expect(await balance(outlets.gc!.id, "GOR-30")).toBe("5");
        expect(await headerCount()).toBe(0);
    });

    test("a trashed item after the preview fails with ITEM_INVALID and posts nothing", async () => {
        const { importId, result } = await runImport([`${code("tp")},${P}GOR-30,3`, `${code("gc")},${P}GOR-30,1`], {
            between: async () => { await prisma.item.update({ where: { id: items["GOR-30"]! }, data: { deleted_at: new Date() } }); },
        });

        expect(result.state).toBe("FAILED");
        const status = await statusOf(importId);
        expect(status.failed_reason).toBe("ITEM_INVALID");
        expect(status.failed_rows.map((row) => [row.row_number, row.message])).toEqual([
            [2, `Item '${P}GOR-30' ada di Trash`],
            [3, `Item '${P}GOR-30' ada di Trash`],
        ]);
        expect(await balance(outlets.gc!.id, "GOR-30")).toBe("5");
        expect(await headerCount()).toBe(0);
    });

    test("a preview that is gone fails the import with IMPORT_PREVIEW_EXPIRED and posts nothing", async () => {
        const { import_id } = await previewOf([`${code("tp")},${P}GOR-30,3`]);
        await execute(import_id, SALES_OWNER);
        await redisClient.del(`item-stock-sales-import:preview:${import_id}`);

        const result = await processItemStockSalesImportJob(jobOf(import_id));

        expect(result.state).toBe("FAILED");
        expect(await statusOf(import_id)).toEqual({ state: "FAILED", failed_reason: "IMPORT_PREVIEW_EXPIRED", failed_rows: [], slug: null });
        expect(await balance(outlets.tp!.id, "GOR-30")).toBe("10");
    });

    test("J06: a payload with a wrong shape ends the job at once with UnrecoverableError", async () => {
        await expect(processItemStockSalesImportJob({ data: { import_id: "not-a-uuid", actor_email: SALES_OWNER } })).rejects.toBeInstanceOf(UnrecoverableError);
        await expect(processItemStockSalesImportJob({ data: { import_id: crypto.randomUUID() } })).rejects.toBeInstanceOf(UnrecoverableError);
        await expect(processItemStockSalesImportJob({ data: { import_id: crypto.randomUUID(), actor_email: SALES_OWNER, rows: [] } })).rejects.toBeInstanceOf(UnrecoverableError);
    });

    test("a preview of another owner is not read: the job fails with IMPORT_PREVIEW_EXPIRED (S05)", async () => {
        const { import_id } = await previewOf([`${code("tp")},${P}GOR-30,3`], SALES_OWNER);
        await execute(import_id, SALES_OWNER);

        const result = await processItemStockSalesImportJob(jobOf(import_id, SALES_OTHER_OWNER));

        expect(result.state).toBe("FAILED");
        expect(await balance(outlets.tp!.id, "GOR-30")).toBe("10");
    });
});

describe("final failure after the last attempt (J05, J10)", () => {
    const finalJob = (importId: string, attemptsMade: number, attempts = 3) => ({ data: jobOf(importId).data, attemptsMade, opts: { attempts } });

    test("the failed handler writes FAILED with a fixed reason after the last attempt and keeps nothing posted", async () => {
        const { import_id } = await previewOf([`${code("tp")},${P}GOR-30,3`]);
        await execute(import_id, SALES_OWNER);

        await recordItemStockSalesImportFailure(finalJob(import_id, 3) as never, new Error("connection reset by peer 10.0.0.1"));

        const status = await statusOf(import_id);
        expect(status).toEqual({ state: "FAILED", failed_reason: "IMPORT_FAILED", failed_rows: [], slug: null });
        expect(JSON.stringify(status)).not.toContain("10.0.0.1");
        expect(await prisma.itemStockMovement.count({ where: { sales_import_id: import_id } })).toBe(0);
    });

    test("an attempt that will retry writes nothing", async () => {
        const { import_id } = await previewOf([`${code("tp")},${P}GOR-30,3`]);
        await execute(import_id, SALES_OWNER);

        await recordItemStockSalesImportFailure(finalJob(import_id, 1) as never, new Error("timeout"));

        expect((await statusOf(import_id)).state).toBe("QUEUED");
    });

    test("an UnrecoverableError is final at its first attempt", async () => {
        const { import_id } = await previewOf([`${code("tp")},${P}GOR-30,3`]);
        await execute(import_id, SALES_OWNER);

        await recordItemStockSalesImportFailure(finalJob(import_id, 1) as never, new UnrecoverableError("PAYLOAD"));

        expect((await statusOf(import_id)).state).toBe("FAILED");
    });

    test("a status that is already DONE stays DONE when a late failure arrives", async () => {
        const { importId } = await runImport([`${code("tp")},${P}GOR-30,3`]);

        await recordItemStockSalesImportFailure(finalJob(importId, 3) as never, new Error("late"));

        expect((await statusOf(importId)).state).toBe("DONE");
    });
});

describe("status key (S05)", () => {
    test("the worker keeps the owner on the status key it rewrites", async () => {
        const { importId } = await runImport([`${code("tp")},${P}GOR-30,3`]);

        expect(JSON.parse((await redisClient.get(SALES_STATUS_KEY(importId)))!).owner).toBe(SALES_OWNER);
    });
});
