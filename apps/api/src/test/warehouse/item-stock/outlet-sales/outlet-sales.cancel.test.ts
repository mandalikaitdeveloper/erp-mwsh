import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseItemStockSalesImportSchema } from "@erp/shared/warehouse/item-stock/outlet-sales/outlet-sales.schema";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { hashRequest } from "../../../../lib/idempotency.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { execute, preview } from "../../../../modules/application/warehouse/item-stock/outlet-sales/outlet-sales.service.js";
import { processItemStockSalesImportJob } from "../../../../modules/application/warehouse/item-stock/outlet-sales/queue/outlet-sales.worker.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { setOutletReserved } from "../outlet/outlet.fixture.js";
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

// S7g cancel (api.md → S7g delta; flow.md → S7g Cancel; AC172, AC173, AC174 cancel part; BR93, BR94; AB41; A01, D12, D14, S11, T08).
// Real Postgres and Redis. The import posts through the worker processor; the cancel runs through the route.

const P = "osc-";
const BASE = "/api/app/warehouse/item-stock/outlet/sales-import";
const KEY = "outlet:item-stock:sales-import";
const READ_KEY = "outlet:item-stock:read";
const code = (tag: string): string => codeOf(P, tag);

const tokenFor = (perms: string[]): Promise<string> =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", email: SALES_OWNER, perms, is_system: false });
const auth = (token?: string): Record<string, string> => (token ? { Authorization: `Bearer ${token}` } : {});
const cancelRoute = (slug: string, body: unknown, token?: string) =>
    app.request(`${BASE}/${slug}/cancel`, { method: "POST", headers: { ...auth(token), "Content-Type": "application/json" }, body: JSON.stringify(body) });
const body = (over: Record<string, unknown> = {}) => ({ reason: "Salah file", expected_version: 1, idempotency_key: randomUUID(), ...over });
const dataOf = async (res: Response) => ((await res.json()) as { data: Record<string, unknown> }).data;
const errorOf = async (res: Response) => (await res.json()) as { code: string; message: string };
const logCount = () => prisma.loggingActivity.count({ where: { email: SALES_OWNER, description: { contains: "Cancelled item stock sales import" } } });
const full = () => tokenFor([READ_KEY, KEY]);

let outlets: Awaited<ReturnType<typeof seedOutlets>>;
let items: Record<string, string>;
let posted: { importId: string; slug: string };

const balance = async (outletId: string, sku: string, condition: "GOOD" | "RETURN" = "GOOD"): Promise<string> => {
    const row = await prisma.itemStockBalance.findFirst({ where: { outlet_id: outletId, item_id: items[sku]!, stock_condition: condition } });
    return row ? row.qty.toFixed(0) : "none";
};
const dbClock = async (): Promise<Date> => {
    const [row] = await prisma.$queryRaw<Array<{ t: Date }>>`SELECT (clock_timestamp() AT TIME ZONE 'UTC') AS t`;
    return row!.t;
};

beforeEach(async () => {
    await cleanupSalesImport(P);
    await clearSalesImportRedis();
    await prisma.loggingActivity.deleteMany({ where: { email: SALES_OWNER } });
    outlets = await seedOutlets(P, ["tp", "gc"]);
    items = await seedFgItems(P, ["GOR-30"]);
    await postGoodAt(outlets.tp!.id, items["GOR-30"]!, 10);
    await postGoodAt(outlets.gc!.id, items["GOR-30"]!, 5);
    // AC164.
    posted = await postSalesImportThroughWorker([`${code("tp")},${P}GOR-30,3`, `${code("gc")},${P}GOR-30,2`], "2026-12-05");
});
afterAll(async () => {
    await cleanupSalesImport(P);
    await clearSalesImportRedis();
    await prisma.loggingActivity.deleteMany({ where: { email: SALES_OWNER } });
});

describe("cancel (AC172, BR93)", () => {
    test("AC172: GOOD returns to 10 and 5, the reverse movements post now in one new posting group, the import is CANCELLED", async () => {
        expect(await balance(outlets.tp!.id, `${P}GOR-30`)).toBe("7");
        const before = await dbClock();

        const res = await cancelRoute(posted.slug, body(), await full());

        expect(res.status).toBe(200);
        const data = await dataOf(res);
        expect(ResponseItemStockSalesImportSchema.safeParse(data).success).toBe(true);
        expect(data).toMatchObject({ slug: posted.slug, status: "CANCELLED", version: 2, cancelled_by: SALES_OWNER, cancel_reason: "Salah file" });
        expect(await balance(outlets.tp!.id, `${P}GOR-30`)).toBe("10");
        expect(await balance(outlets.gc!.id, `${P}GOR-30`)).toBe("5");

        const header = await prisma.itemStockSalesImport.findUniqueOrThrow({ where: { id: posted.importId }, include: { outlets: true } });
        expect(header.cancel_posting_group_id).not.toBeNull();
        expect(header.cancel_posting_group_id).not.toBe(posted.importId);
        expect(header.outlets.every((row) => row.is_active === false)).toBe(true);
        const reverse = await prisma.itemStockMovement.findMany({ where: { posting_group_id: header.cancel_posting_group_id! } });
        expect(reverse).toHaveLength(2);
        for (const movement of reverse) {
            expect(movement).toMatchObject({ movement_type: "IN", stock_condition: "GOOD", reason: "Batal impor penjualan", sales_import_id: posted.importId, actor: SALES_OWNER });
            expect(movement.created_at.getTime()).toBeGreaterThanOrEqual(before.getTime());
        }
        expect(reverse.map((movement) => Number(movement.qty)).sort()).toEqual([2, 3]);
        // The original movements stay (D11): 2 OUT and 2 reverse IN, plus the 2 opening IN.
        expect(await prisma.itemStockMovement.count({ where: { sales_import_id: posted.importId } })).toBe(4);
        expect(await logCount()).toBe(1);
    });

    test("AC172: a second cancel is refused with 409 SALES_IMPORT_CANCELLED and posts nothing", async () => {
        await cancelRoute(posted.slug, body(), await full());
        const movements = await prisma.itemStockMovement.count({ where: { sales_import_id: posted.importId } });

        const res = await cancelRoute(posted.slug, body({ expected_version: 2 }), await full());

        expect(res.status).toBe(409);
        expect((await errorOf(res)).code).toBe("SALES_IMPORT_CANCELLED");
        expect(await prisma.itemStockMovement.count({ where: { sales_import_id: posted.importId } })).toBe(movements);
        expect(await balance(outlets.tp!.id, `${P}GOR-30`)).toBe("10");
    });

    test("AC172: after the cancel a new file of the same sales date for the outlet posts", async () => {
        await cancelRoute(posted.slug, body(), await full());

        const { import_id } = await preview(csvFile(["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,4`]), { sales_date: new Date("2026-12-05"), original_filename: "ulang.csv" }, SALES_OWNER);
        await execute(import_id, SALES_OWNER);
        const result = await processItemStockSalesImportJob({ data: { import_id, actor_email: SALES_OWNER } });

        expect(result.state).toBe("DONE");
        expect(await balance(outlets.tp!.id, `${P}GOR-30`)).toBe("6");
    });

    test("a customer return line reverses as RETURN OUT of the absolute value", async () => {
        const returned = await postSalesImportThroughWorker([`${code("tp")},${P}GOR-30,-2`], "2026-12-04");
        expect(await balance(outlets.tp!.id, `${P}GOR-30`, "RETURN")).toBe("2");

        const res = await cancelRoute(returned.slug, body(), await full());

        expect(res.status).toBe(200);
        expect(await balance(outlets.tp!.id, `${P}GOR-30`, "RETURN")).toBe("0");
        const group = (await prisma.itemStockSalesImport.findUniqueOrThrow({ where: { id: returned.importId } })).cancel_posting_group_id!;
        const [movement] = await prisma.itemStockMovement.findMany({ where: { posting_group_id: group } });
        expect(movement).toMatchObject({ movement_type: "OUT", stock_condition: "RETURN" });
        expect(Number(movement!.qty)).toBe(2);
    });
});

describe("cancel refusals (AC173, BR93)", () => {
    test("AC173: a RETURN reserved by a Retur draft refuses the whole cancel with 400 STOCK_INSUFFICIENT and no balance changes", async () => {
        const returned = await postSalesImportThroughWorker([`${code("tp")},${P}GOR-30,-2`, `${code("gc")},${P}GOR-30,1`], "2026-12-04");
        await setOutletReserved(items["GOR-30"]!, outlets.tp!.id, 2);
        const goodTp = await balance(outlets.tp!.id, `${P}GOR-30`);
        const goodGc = await balance(outlets.gc!.id, `${P}GOR-30`);
        const movements = await prisma.itemStockMovement.count({ where: { sales_import_id: returned.importId } });

        const res = await cancelRoute(returned.slug, body(), await full());

        expect(res.status).toBe(400);
        expect((await errorOf(res)).code).toBe("STOCK_INSUFFICIENT");
        expect(await balance(outlets.tp!.id, `${P}GOR-30`)).toBe(goodTp);
        expect(await balance(outlets.gc!.id, `${P}GOR-30`)).toBe(goodGc);
        expect(await balance(outlets.tp!.id, `${P}GOR-30`, "RETURN")).toBe("2");
        expect(await prisma.itemStockMovement.count({ where: { sales_import_id: returned.importId } })).toBe(movements);
        const header = await prisma.itemStockSalesImport.findUniqueOrThrow({ where: { id: returned.importId }, include: { outlets: true } });
        expect(header).toMatchObject({ status: "POSTED", version: 1, cancel_posting_group_id: null });
        expect(header.outlets.every((row) => row.is_active)).toBe(true);
        expect(await logCount()).toBe(0);
    });

    test("AC173: an empty or blank reason answers 422", async () => {
        const token = await full();
        for (const reason of ["", "   "]) {
            const res = await cancelRoute(posted.slug, body({ reason }), token);
            expect(res.status).toBe(422);
        }
        expect((await prisma.itemStockSalesImport.findUniqueOrThrow({ where: { id: posted.importId } })).status).toBe("POSTED");
    });

    test("an old version answers 409 STALE_VERSION and posts nothing", async () => {
        const res = await cancelRoute(posted.slug, body({ expected_version: 5 }), await full());

        expect(res.status).toBe(409);
        expect((await errorOf(res)).code).toBe("STALE_VERSION");
        expect(await balance(outlets.tp!.id, `${P}GOR-30`)).toBe("7");
    });

    test("an unknown slug answers 404 SALES_IMPORT_NOT_FOUND", async () => {
        const res = await cancelRoute(`${P}missing`, body(), await full());

        expect(res.status).toBe(404);
        expect((await errorOf(res)).code).toBe("SALES_IMPORT_NOT_FOUND");
    });

    test("an extra field in the body answers 422", async () => {
        const res = await cancelRoute(posted.slug, { ...body(), status: "POSTED" }, await full());
        expect(res.status).toBe(422);
    });
});

describe("idempotency (S11, T08)", () => {
    test("the same key and body answer 200 with the stored import, post once, and write one activity log row", async () => {
        const request = body();
        const token = await full();
        const first = await cancelRoute(posted.slug, request, token);
        const movements = await prisma.itemStockMovement.count({ where: { sales_import_id: posted.importId } });

        const replay = await cancelRoute(posted.slug, request, token);

        expect(first.status).toBe(200);
        expect(replay.status).toBe(200);
        expect(await dataOf(replay)).toEqual(await dataOf(first));
        expect(await prisma.itemStockMovement.count({ where: { sales_import_id: posted.importId } })).toBe(movements);
        expect(await balance(outlets.tp!.id, `${P}GOR-30`)).toBe("10");
        expect(await logCount()).toBe(1);
    });

    test("the cancel stores the request hash in the same transaction (S11)", async () => {
        const request = body({ reason: "  Salah file  " });

        await cancelRoute(posted.slug, request, await full());

        const header = await prisma.itemStockSalesImport.findUniqueOrThrow({ where: { id: posted.importId } });
        expect(header.cancel_request_hash).toBe(hashRequest(["item-stock-sales-import-cancel", posted.slug, request.expected_version, "Salah file"]));
    });

    test("a replay compares the stored hash: another stored hash for the same key answers 409 IDEMPOTENCY_CONFLICT", async () => {
        const request = body();
        const token = await full();
        await cancelRoute(posted.slug, request, token);
        await prisma.itemStockSalesImport.update({ where: { id: posted.importId }, data: { cancel_request_hash: "b".repeat(64) } });

        const res = await cancelRoute(posted.slug, request, token);

        expect(res.status).toBe(409);
        expect((await errorOf(res)).code).toBe("IDEMPOTENCY_CONFLICT");
    });

    test("S02: a committed cancel writes its activity log even when a read after the commit would fail", async () => {
        // The read after a commit runs in a REPEATABLE READ transaction; the cancel transaction has no isolation level.
        // spyOn(prisma, "$transaction") does not intercept the PrismaClient 7 proxy, so the property is replaced and restored.
        const original = prisma.$transaction;
        const real = original.bind(prisma) as (fn: unknown, options?: unknown) => unknown;
        prisma.$transaction = ((fn: unknown, options?: { isolationLevel?: string }) => {
            if (options?.isolationLevel) throw new Error("read after commit failed");
            return real(fn, options);
        }) as never;
        try {
            const res = await cancelRoute(posted.slug, body(), await full());
            expect(res.status).toBe(200);
        } finally {
            prisma.$transaction = original;
        }

        expect((await prisma.itemStockSalesImport.findUniqueOrThrow({ where: { id: posted.importId } })).status).toBe("CANCELLED");
        expect(await logCount()).toBe(1);
    });

    test("the same key with another reason answers 409 IDEMPOTENCY_CONFLICT", async () => {
        const request = body();
        const token = await full();
        await cancelRoute(posted.slug, request, token);

        const res = await cancelRoute(posted.slug, { ...request, reason: "Alasan lain" }, token);

        expect(res.status).toBe(409);
        expect((await errorOf(res)).code).toBe("IDEMPOTENCY_CONFLICT");
    });

    test("the same key on another import answers 409 IDEMPOTENCY_CONFLICT", async () => {
        const other = await postSalesImportThroughWorker([`${code("tp")},${P}GOR-30,1`], "2026-12-03");
        const request = body();
        const token = await full();
        await cancelRoute(posted.slug, request, token);

        const res = await cancelRoute(other.slug, request, token);

        expect(res.status).toBe(409);
        expect((await errorOf(res)).code).toBe("IDEMPOTENCY_CONFLICT");
        expect((await prisma.itemStockSalesImport.findUniqueOrThrow({ where: { id: other.importId } })).status).toBe("POSTED");
    });
});

describe("auth (AC174 cancel part)", () => {
    test("401 without a token", async () => {
        expect((await cancelRoute(posted.slug, body())).status).toBe(401);
    });

    test("403 with the read key only, and 403 with the import key only", async () => {
        expect((await cancelRoute(posted.slug, body(), await tokenFor([READ_KEY]))).status).toBe(403);
        expect((await cancelRoute(posted.slug, body(), await tokenFor([KEY]))).status).toBe(403);
        expect((await prisma.itemStockSalesImport.findUniqueOrThrow({ where: { id: posted.importId } })).status).toBe("POSTED");
        expect(await logCount()).toBe(0);
    });
});
