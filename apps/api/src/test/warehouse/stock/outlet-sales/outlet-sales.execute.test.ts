import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import {
    ResponseEnqueueItemStockSalesImportSchema,
    ResponseItemStockSalesImportStatusSchema,
} from "@erp/shared/warehouse/stock/outlet-sales/outlet-sales.schema";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { QUEUES } from "../../../../config/queue.js";
import { redisClient } from "../../../../config/redis.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { preview } from "../../../../modules/application/warehouse/stock/outlet-sales/outlet-sales.service.js";
import { getItemStockSalesImportQueue } from "../../../../modules/application/warehouse/stock/outlet-sales/queue/outlet-sales.queue.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { assignIntegrationClient } from "../outlet/outlet.fixture.js";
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

// S7g execute and status routes (api.md → S7g delta; AC164 route part, AC166, AC168, AC174; BR89, BR94; A43; S05, S11, J02, J03, L358, L364).
// The execute only checks the stored preview, writes the Redis status, and adds one job. It posts nothing: the worker tests own the posting.

const P = "ose-";
const BASE = "/api/app/warehouse/stock/outlet/sales-import";
const KEY = "outlet:item-stock:sales-import";
const READ_KEY = "outlet:item-stock:read";
const code = (tag: string): string => codeOf(P, tag);

const tokenFor = (perms: string[], email = SALES_OWNER): Promise<string> =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", email, perms, is_system: false });
const auth = (token?: string): Record<string, string> => (token ? { Authorization: `Bearer ${token}` } : {});
const executeRoute = (body: unknown, token?: string) =>
    app.request(`${BASE}/execute`, { method: "POST", headers: { ...auth(token), "Content-Type": "application/json" }, body: JSON.stringify(body) });
const statusRoute = (importId: string, token?: string) => app.request(`${BASE}/status/${importId}`, { headers: auth(token) });
const dataOf = async (res: Response) => ((await res.json()) as { data: Record<string, unknown> }).data;
const errorOf = async (res: Response) => (await res.json()) as { code: string; message: string };
const logCount = (text: string) => prisma.loggingActivity.count({ where: { description: { contains: text } } });
const jobIds = async (): Promise<string[]> => (await getItemStockSalesImportQueue().getJobs()).map((job) => String(job.id)).sort();

let outlets: Awaited<ReturnType<typeof seedOutlets>>;
let items: Record<string, string>;

const previewOf = (lines: string[], owner = SALES_OWNER) =>
    preview(csvFile(["OUTLET,SKU,QTY", ...lines]), { sales_date: new Date("2026-12-05"), original_filename: "penjualan.csv" }, owner);

beforeEach(async () => {
    await cleanupSalesImport(P);
    await clearSalesImportRedis();
    await getItemStockSalesImportQueue().obliterate({ force: true });
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [SALES_OWNER, SALES_OTHER_OWNER] } } });
    outlets = await seedOutlets(P, ["tp", "gc"]);
    items = await seedFgItems(P, ["GOR-30", "GB-2"]);
    await postGoodAt(outlets.tp!.id, items["GOR-30"]!, 10);
    await postGoodAt(outlets.gc!.id, items["GOR-30"]!, 5);
});
afterAll(async () => {
    await cleanupSalesImport(P);
    await clearSalesImportRedis();
    await getItemStockSalesImportQueue().obliterate({ force: true });
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [SALES_OWNER, SALES_OTHER_OWNER] } } });
});

describe("execute (AC164 route part, L358, J03)", () => {
    test("202 QUEUED: stores the status for the owner, adds one job with the import id, and writes one activity log row", async () => {
        const { import_id } = await previewOf([`${code("tp")},${P}GOR-30,3`, `${code("gc")},${P}GOR-30,2`]);
        await redisClient.expire(`item-stock-sales-import:preview:${import_id}`, 100);

        const res = await executeRoute({ import_id }, await tokenFor([KEY]));

        expect(res.status).toBe(202);
        const data = await dataOf(res);
        expect(ResponseEnqueueItemStockSalesImportSchema.safeParse(data).success).toBe(true);
        expect(data).toEqual({ import_id, state: "QUEUED" });
        expect(JSON.parse((await redisClient.get(SALES_STATUS_KEY(import_id)))!)).toEqual({
            owner: SALES_OWNER,
            data: { state: "QUEUED", failed_reason: null, failed_rows: [], slug: null },
        });
        expect(await redisClient.ttl(SALES_STATUS_KEY(import_id))).toBeGreaterThan(3_500);
        // The preview must outlive the queue wait and the retries.
        expect(await redisClient.ttl(`item-stock-sales-import:preview:${import_id}`)).toBeGreaterThan(3_500);
        expect(await jobIds()).toEqual([import_id]);
        const job = await getItemStockSalesImportQueue().getJob(import_id);
        expect(job?.name).toBe("item-stock-sales-import");
        expect(job?.data).toEqual({ import_id, actor_email: SALES_OWNER });
        expect(job?.opts.attempts).toBe(3);
        expect(job?.opts.backoff).toEqual({ type: "exponential", delay: 5_000 });
        expect(await logCount(`Queued item stock sales import ${import_id}`)).toBe(1);
        expect(await prisma.itemStockSalesImport.count({ where: { id: import_id } })).toBe(0);
    });

    test("J07: the queue name is registered in QUEUES and the getter builds one queue", () => {
        expect(QUEUES.ITEM_STOCK_SALES_IMPORT).toEndWith("item-stock-sales-import");
        expect(getItemStockSalesImportQueue().name).toBe(QUEUES.ITEM_STOCK_SALES_IMPORT);
        expect(getItemStockSalesImportQueue()).toBe(getItemStockSalesImportQueue());
    });

    test("a repeat answers 202 with the stored state and the queue holds one job (L358)", async () => {
        const { import_id } = await previewOf([`${code("tp")},${P}GOR-30,3`]);
        const token = await tokenFor([KEY]);

        const first = await executeRoute({ import_id }, token);
        const second = await executeRoute({ import_id }, token);
        await redisClient.set(SALES_STATUS_KEY(import_id), JSON.stringify({
            owner: SALES_OWNER,
            data: { state: "RUNNING", failed_reason: null, failed_rows: [], slug: null },
        }), "EX", 3_600);
        const third = await executeRoute({ import_id }, token);

        expect([first.status, second.status, third.status]).toEqual([202, 202, 202]);
        expect(await dataOf(second)).toEqual({ import_id, state: "QUEUED" });
        expect(await dataOf(third)).toEqual({ import_id, state: "RUNNING" });
        expect(await jobIds()).toEqual([import_id]);
    });

    test("F2: a repeated execute of one import leaves exactly one activity log row (S11)", async () => {
        const { import_id } = await previewOf([`${code("tp")},${P}GOR-30,3`]);
        const token = await tokenFor([KEY]);

        const first = await executeRoute({ import_id }, token);
        const second = await executeRoute({ import_id }, token);
        const third = await executeRoute({ import_id }, token);

        expect([first.status, second.status, third.status]).toEqual([202, 202, 202]);
        expect(await logCount(`Queued item stock sales import ${import_id}`)).toBe(1);
    });

    test("F2: two parallel executes of one import leave exactly one activity log row", async () => {
        const { import_id } = await previewOf([`${code("tp")},${P}GOR-30,3`]);
        const token = await tokenFor([KEY]);

        await Promise.all([executeRoute({ import_id }, token), executeRoute({ import_id }, token), executeRoute({ import_id }, token)]);

        expect(await logCount(`Queued item stock sales import ${import_id}`)).toBe(1);
    });

    test("two parallel executes of one import add one job and both answer 202", async () => {
        const { import_id } = await previewOf([`${code("tp")},${P}GOR-30,3`]);
        const token = await tokenFor([KEY]);

        const results = await Promise.all([executeRoute({ import_id }, token), executeRoute({ import_id }, token)]);

        expect(results.map((res) => res.status)).toEqual([202, 202]);
        expect(await jobIds()).toEqual([import_id]);
    });

    test("AC166: a preview with an error row answers 400 SALES_IMPORT_HAS_ERRORS and writes no status, no job, and no log row", async () => {
        const { import_id } = await previewOf([`${code("tp")},${P}GOR-30,3`, `OTL-XX,${P}GOR-30,1`]);

        const res = await executeRoute({ import_id }, await tokenFor([KEY]));

        expect(res.status).toBe(400);
        expect((await errorOf(res)).code).toBe("SALES_IMPORT_HAS_ERRORS");
        expect(await redisClient.exists(SALES_STATUS_KEY(import_id))).toBe(0);
        expect(await jobIds()).toEqual([]);
        expect(await logCount("Queued item stock sales import")).toBe(0);
    });

    test("AC168: a shortage row is an error, so the execute is refused and the outlets keep their stock", async () => {
        const { import_id } = await previewOf([`${code("tp")},${P}GOR-30,11`, `${code("gc")},${P}GOR-30,1`]);

        const res = await executeRoute({ import_id }, await tokenFor([KEY]));

        expect(res.status).toBe(400);
        expect((await errorOf(res)).code).toBe("SALES_IMPORT_HAS_ERRORS");
        const gc = await prisma.itemStockBalance.findFirst({ where: { outlet_id: outlets.gc!.id, item_id: items["GOR-30"]!, stock_condition: "GOOD" } });
        expect(gc?.qty.toFixed(0)).toBe("5");
    });

    test("A43, AC166: a preview with 0 valid rows answers 400 SALES_IMPORT_EMPTY and no import exists", async () => {
        const { import_id } = await previewOf([`${code("tp")},${P}GOR-30,0`]);

        const res = await executeRoute({ import_id }, await tokenFor([KEY]));

        expect(res.status).toBe(400);
        expect((await errorOf(res)).code).toBe("SALES_IMPORT_EMPTY");
        expect(await redisClient.exists(SALES_STATUS_KEY(import_id))).toBe(0);
        expect(await jobIds()).toEqual([]);
        expect(await prisma.itemStockSalesImport.count({ where: { id: import_id } })).toBe(0);
    });

    test("S05: another user, an unknown id, and an expired preview answer 404 IMPORT_NOT_FOUND", async () => {
        const { import_id } = await previewOf([`${code("tp")},${P}GOR-30,3`]);

        const foreign = await executeRoute({ import_id }, await tokenFor([KEY], SALES_OTHER_OWNER));
        const unknown = await executeRoute({ import_id: crypto.randomUUID() }, await tokenFor([KEY]));
        await redisClient.del(`item-stock-sales-import:preview:${import_id}`);
        const expired = await executeRoute({ import_id }, await tokenFor([KEY]));

        for (const res of [foreign, unknown, expired]) {
            expect(res.status).toBe(404);
            expect((await errorOf(res)).code).toBe("IMPORT_NOT_FOUND");
        }
        expect(await jobIds()).toEqual([]);
    });

    test("422 for a malformed import_id, a missing one, or an extra field", async () => {
        const token = await tokenFor([KEY]);
        const { import_id } = await previewOf([`${code("tp")},${P}GOR-30,3`]);

        expect((await executeRoute({ import_id: "not-a-uuid" }, token)).status).toBe(422);
        expect((await executeRoute({}, token)).status).toBe(422);
        expect((await executeRoute({ import_id, sales_date: "2026-12-05" }, token)).status).toBe(422);
    });

    test("L364: a failed add frees the status that this execute wrote, then answers the error; a retry queues", async () => {
        const { import_id } = await previewOf([`${code("tp")},${P}GOR-30,3`]);
        const add = spyOn(getItemStockSalesImportQueue(), "add").mockRejectedValue(new Error("redis down"));
        try {
            expect((await executeRoute({ import_id }, await tokenFor([KEY]))).status).toBe(500);
        } finally {
            add.mockRestore();
        }

        expect(await redisClient.exists(SALES_STATUS_KEY(import_id))).toBe(0);
        const retry = await executeRoute({ import_id }, await tokenFor([KEY]));
        expect(retry.status).toBe(202);
        expect(await dataOf(retry)).toEqual({ import_id, state: "QUEUED" });
    });

    // S11 (BR16): the execute checks no outlet (L142). An assignment after a clean preview is decided by the worker, not here.
    test("AC25: an outlet assigned after a clean preview is still accepted at the execute", async () => {
        const { import_id } = await previewOf([`${code("tp")},${P}GOR-30,3`]);
        await assignIntegrationClient(P, outlets.tp!.id);

        expect((await executeRoute({ import_id }, await tokenFor([KEY]))).status).toBe(202);
    });
});

describe("status (AC164, AC169, S05)", () => {
    test("200 for the owner, with a body that matches the shared schema, no-store, and no activity log row", async () => {
        const { import_id } = await previewOf([`${code("tp")},${P}GOR-30,3`]);
        const token = await tokenFor([KEY]);
        await executeRoute({ import_id }, token);
        const before = await logCount("sales import");

        const res = await statusRoute(import_id, token);

        expect(res.status).toBe(200);
        expect(res.headers.get("Cache-Control")).toBe("no-store");
        const data = await dataOf(res);
        expect(ResponseItemStockSalesImportStatusSchema.safeParse(data).success).toBe(true);
        expect(data).toEqual({ state: "QUEUED", failed_reason: null, failed_rows: [], slug: null });
        expect(await logCount("sales import")).toBe(before);
    });

    test("S05: another user, an import without a status, and a malformed id answer 404, 404, 422", async () => {
        const { import_id } = await previewOf([`${code("tp")},${P}GOR-30,3`]);
        await executeRoute({ import_id }, await tokenFor([KEY]));

        const foreign = await statusRoute(import_id, await tokenFor([KEY], SALES_OTHER_OWNER));
        const missing = await statusRoute(crypto.randomUUID(), await tokenFor([KEY]));
        const bad = await statusRoute("not-a-uuid", await tokenFor([KEY]));

        expect(foreign.status).toBe(404);
        expect((await errorOf(foreign)).code).toBe("IMPORT_NOT_FOUND");
        expect(missing.status).toBe(404);
        expect(bad.status).toBe(422);
    });

    test("a stored value that is not a status reads as 404, never as an unchecked cast (E05)", async () => {
        const importId = crypto.randomUUID();
        await redisClient.set(SALES_STATUS_KEY(importId), JSON.stringify({ owner: SALES_OWNER, data: { state: "NOPE" } }), "EX", 60);

        expect((await statusRoute(importId, await tokenFor([KEY]))).status).toBe(404);
    });
});

describe("permission (AC174, BR94)", () => {
    const endpoints = (token?: string) => ({
        execute: () => executeRoute({ import_id: crypto.randomUUID() }, token),
        status: () => statusRoute(crypto.randomUUID(), token),
    });
    for (const name of ["execute", "status"] as const) {
        test(`${name}: 401 without a token`, async () => {
            expect((await endpoints()[name]()).status).toBe(401);
        });

        test(`${name}: 403 with the outlet item stock read key only`, async () => {
            expect((await endpoints(await tokenFor([READ_KEY]))[name]()).status).toBe(403);
        });
    }

    test("a 401 and a 403 add no job and no activity log row", async () => {
        const { import_id } = await previewOf([`${code("tp")},${P}GOR-30,3`]);

        expect((await executeRoute({ import_id })).status).toBe(401);
        expect((await executeRoute({ import_id }, await tokenFor([READ_KEY]))).status).toBe(403);

        expect(await jobIds()).toEqual([]);
        expect(await logCount("Queued item stock sales import")).toBe(0);
    });
});
