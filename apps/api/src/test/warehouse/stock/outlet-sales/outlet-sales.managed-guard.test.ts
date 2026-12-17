import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { cancel, execute, getStatus, preview } from "../../../../modules/application/warehouse/stock/outlet-sales/outlet-sales.service.js";
import { processItemStockSalesImportJob } from "../../../../modules/application/warehouse/stock/outlet-sales/queue/outlet-sales.worker.js";
import { getItemStockSalesImportQueue } from "../../../../modules/application/warehouse/stock/outlet-sales/queue/outlet-sales.queue.js";
import { holdLock, waitForLockWaiters } from "../../../fixtures/race.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { assignIntegrationClient } from "../outlet/outlet.fixture.js";
import {
    cleanupSalesImport,
    clearSalesImportRedis,
    codeOf,
    csvFile,
    postGoodAt,
    postSalesImportThroughWorker,
    SALES_OWNER,
    seedFgItems,
    seedOutlets,
} from "./outlet-sales.fixture.js";

// BR16 (S11; AC25): an outlet set on an integration client refuses the sales import. The preview marks its rows as error rows, so the
// execute refuses the file; the worker post ends FAILED with STOCK_LOCATION_INTEGRATION_MANAGED when the assignment came after a clean
// preview; the cancel answers 409. Real Postgres and Redis; the processor runs with a fake job.

const P = "osg-";
const code = (tag: string): string => codeOf(P, tag);
const MANAGED_ROW = "Outlet dikelola client integrasi";
const MANAGED_ERROR = { statusCode: 409, code: "STOCK_LOCATION_INTEGRATION_MANAGED" } as const;
const ACTOR = { id: TEST_STAFF_ID, email: SALES_OWNER };

let outlets: Awaited<ReturnType<typeof seedOutlets>>;
let items: Record<string, string>;

const previewOf = (lines: string[], date = "2026-12-05") =>
    preview(csvFile(["OUTLET,SKU,QTY", ...lines]), { sales_date: new Date(date), original_filename: "penjualan.csv" }, SALES_OWNER);
const run = async (importId: string) => {
    await execute(importId, SALES_OWNER);
    return processItemStockSalesImportJob({ data: { import_id: importId, actor_email: SALES_OWNER } });
};
const balance = async (outletId: string): Promise<number> =>
    Number((await prisma.itemStockBalance.findFirst({ where: { outlet_id: outletId, item_id: items["GOR-30"]!, stock_condition: "GOOD" } }))?.qty ?? 0);
const headers = () => prisma.itemStockSalesImport.count({ where: { outlets: { some: { outlet: { slug: { startsWith: P } } } } } });

beforeEach(async () => {
    await cleanupSalesImport(P);
    await clearSalesImportRedis();
    await getItemStockSalesImportQueue().obliterate({ force: true });
    await prisma.loggingActivity.deleteMany({ where: { email: SALES_OWNER } });
    outlets = await seedOutlets(P, ["tp", "gc"]);
    items = await seedFgItems(P, ["GOR-30"]);
    await postGoodAt(outlets.tp!.id, items["GOR-30"]!, 10);
    await postGoodAt(outlets.gc!.id, items["GOR-30"]!, 5);
});
afterAll(async () => {
    await cleanupSalesImport(P);
    await clearSalesImportRedis();
    await getItemStockSalesImportQueue().obliterate({ force: true });
    await prisma.loggingActivity.deleteMany({ where: { email: SALES_OWNER } });
});

describe("AC25: the preview", () => {
  test("answers 200 with the row of a managed outlet as an error row, keeps the free outlet valid, and the execute refuses the file", async () => {
        await assignIntegrationClient(P, outlets.tp!.id);

        const result = await previewOf([`${code("tp")},${P}GOR-30,3`, `${code("gc")},${P}GOR-30,2`]);

        expect(result.counts).toEqual({ valid: 1, skipped: 0, error: 1 });
        const byOutlet = new Map(result.rows.map((row) => [row.outlet_code, row]));
        expect(byOutlet.get(code("tp"))).toMatchObject({ result: "ERROR", message: MANAGED_ROW });
        expect(byOutlet.get(code("gc"))).toMatchObject({ result: "VALID", message: null });
        await expect(execute(result.import_id, SALES_OWNER)).rejects.toMatchObject({ statusCode: 400, code: "SALES_IMPORT_HAS_ERRORS" });
    });

    test("an ended assignment gives a valid row again", async () => {
        await assignIntegrationClient(P, outlets.tp!.id);
        await prisma.integrationStockLocation.updateMany({ where: { outlet_id: outlets.tp!.id }, data: { removed_at: new Date(), removed_by: SALES_OWNER } });

        const result = await previewOf([`${code("tp")},${P}GOR-30,3`]);

        expect(result.counts).toEqual({ valid: 1, skipped: 0, error: 0 });
    });
});

describe("AC25: the worker post", () => {
    test("an outlet assigned after a clean preview ends the job FAILED with the managed reason and posts nothing", async () => {
        const { import_id } = await previewOf([`${code("tp")},${P}GOR-30,3`, `${code("gc")},${P}GOR-30,2`]);
        await assignIntegrationClient(P, outlets.tp!.id);

        const result = await run(import_id);

        expect(result.state).toBe("FAILED");
        const status = await getStatus(import_id, SALES_OWNER);
        expect(status).toMatchObject({ state: "FAILED", failed_reason: "STOCK_LOCATION_INTEGRATION_MANAGED", slug: null });
        expect(status.failed_rows).toEqual([{ row_number: 2, outlet_code: code("tp"), sku: `${P}GOR-30`, message: MANAGED_ROW }]);
        expect(await balance(outlets.tp!.id)).toBe(10);
        expect(await balance(outlets.gc!.id)).toBe(5);
        expect(await headers()).toBe(0);
    });

    test("L381: an assignment saved while the worker holds the outlet share lock waits; the import posts, then the next import is refused", async () => {
        // One live preview per owner: the first is executed before the second preview replaces it.
        const first = await previewOf([`${code("tp")},${P}GOR-30,3`], "2026-12-05");
        await execute(first.import_id, SALES_OWNER);
        const second = await previewOf([`${code("tp")},${P}GOR-30,2`], "2026-12-06");
        // The test holds the item lock, so the worker takes the outlet share lock and then waits for the item.
        const itemLock = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM items WHERE id = ${items["GOR-30"]!} FOR UPDATE`; });
        const worker = processItemStockSalesImportJob({ data: { import_id: first.import_id, actor_email: SALES_OWNER } });
        await waitForLockWaiters(1);
        let saved = false;
        const save = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM outlets WHERE id = ${outlets.tp!.id} FOR UPDATE`;
            const client = await tx.integrationClient.create({ data: { code: `${P}client-${randomUUID().slice(0, 8)}`.toUpperCase(), name: `${P}Client`, created_by: SALES_OWNER } });
            await tx.integrationStockLocation.create({ data: { client_id: client.id, outlet_id: outlets.tp!.id, created_by: SALES_OWNER } });
        }).then(() => { saved = true; });
        await waitForLockWaiters(2);
        expect(saved).toBe(false);

        await itemLock.release();
        const firstResult = await worker;
        await save;

        expect(firstResult.state).toBe("DONE");
        expect(await balance(outlets.tp!.id)).toBe(7);
        expect((await run(second.import_id)).state).toBe("FAILED");
        expect((await getStatus(second.import_id, SALES_OWNER)).failed_reason).toBe("STOCK_LOCATION_INTEGRATION_MANAGED");
        expect(await balance(outlets.tp!.id)).toBe(7);
    });
});

describe("AC25: the cancel", () => {
    test("a cancel of an import at a managed outlet answers 409 and changes nothing; at a free outlet it cancels", async () => {
        const managed = await postSalesImportThroughWorker([`${code("tp")},${P}GOR-30,3`], "2026-12-05");
        const free = await postSalesImportThroughWorker([`${code("gc")},${P}GOR-30,2`], "2026-12-05");
        await assignIntegrationClient(P, outlets.tp!.id);
        const body = () => ({ reason: "Salah file", expected_version: 1, idempotency_key: randomUUID() });

        await expect(cancel(managed.slug, body(), ACTOR)).rejects.toMatchObject(MANAGED_ERROR);
        const cancelled = await cancel(free.slug, body(), ACTOR);

        expect(await balance(outlets.tp!.id)).toBe(7);
        expect(await balance(outlets.gc!.id)).toBe(5);
        expect(cancelled.import.status).toBe("CANCELLED");
        const header = await prisma.itemStockSalesImport.findUniqueOrThrow({ where: { slug: managed.slug } });
        expect(header.status).toBe("POSTED");
    });
});
