import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import {
    ResponseItemStockSalesImportLineListSchema,
    ResponseItemStockSalesImportListSchema,
    ResponseItemStockSalesImportSchema,
} from "@erp/shared/warehouse/item-stock/outlet-sales/outlet-sales.schema";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import {
    cleanupSalesImport,
    clearSalesImportRedis,
    codeOf,
    postGoodAt,
    postSalesImportThroughWorker,
    SALES_OWNER,
    seedFgItems,
    seedOutlets,
} from "./outlet-sales.fixture.js";

// S7g Riwayat Impor Penjualan: list, detail, lines (api.md → S7g delta; AC176, AC174 read part; BR94, BR96; S01, S05, A01, D09, H02, T02).
// Real Postgres and Redis. The imports post through the worker processor, as production does.

const P = "osl-";
const BASE = "/api/app/warehouse/item-stock/outlet/sales-import";
const KEY = "outlet:item-stock:sales-import";
const READ_KEY = "outlet:item-stock:read";
const code = (tag: string): string => codeOf(P, tag);

const tokenFor = (perms: string[]): Promise<string> =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", email: SALES_OWNER, perms, is_system: false });
const auth = (token?: string): Record<string, string> => (token ? { Authorization: `Bearer ${token}` } : {});
const get = async (path: string, token?: string): Promise<Response> => app.request(`${BASE}${path}`, { headers: auth(token) });
const dataOf = async (res: Response) => ((await res.json()) as { data: Record<string, unknown> }).data;
const errorOf = async (res: Response) => (await res.json()) as { code: string; message: string };
const logCount = () => prisma.loggingActivity.count({ where: { email: SALES_OWNER } });

let outlets: Awaited<ReturnType<typeof seedOutlets>>;
let items: Record<string, string>;
let first: { importId: string; slug: string };

beforeEach(async () => {
    await cleanupSalesImport(P);
    await clearSalesImportRedis();
    await prisma.loggingActivity.deleteMany({ where: { email: SALES_OWNER } });
    outlets = await seedOutlets(P, ["tp", "gc"]);
    items = await seedFgItems(P, ["GOR-30", "ABC-10"]);
    await postGoodAt(outlets.tp!.id, items["GOR-30"]!, 10);
    await postGoodAt(outlets.gc!.id, items["GOR-30"]!, 5);
    await postGoodAt(outlets.tp!.id, items["ABC-10"]!, 4);
    // AC164: sales date 2026-12-05, OTL-TP 3 and OTL-GC 2 of one item.
    first = await postSalesImportThroughWorker([`${code("tp")},${P}GOR-30,3`, `${code("gc")},${P}GOR-30,2`], "2026-12-05");
    // The worker wrote its own activity log row; the read tests count the rows of their own requests only.
    await prisma.loggingActivity.deleteMany({ where: { email: SALES_OWNER } });
});
afterAll(async () => {
    await cleanupSalesImport(P);
    await clearSalesImportRedis();
    await prisma.loggingActivity.deleteMany({ where: { email: SALES_OWNER } });
});

describe("list (AC176, BR96)", () => {
    test("AC176: the row shows the sales date, 2 outlets, 2 rows, sales 5, returns 0, POSTED, the user, and the posting time", async () => {
        const res = await get(`?outlet=${outlets.tp!.slug}`, await tokenFor([READ_KEY]));

        expect(res.status).toBe(200);
        expect(res.headers.get("Cache-Control")).toBe("no-store");
        const data = await dataOf(res);
        expect(ResponseItemStockSalesImportListSchema.safeParse(data).success).toBe(true);
        const [row] = (data as { items: Array<Record<string, unknown>> }).items;
        expect(row).toMatchObject({
            slug: first.slug,
            sales_date: "2026-12-05",
            status: "POSTED",
            outlet_count: 2,
            line_count: 2,
            sales_qty: 5,
            customer_return_qty: 0,
            created_by: SALES_OWNER,
        });
        expect(String(row!["document_number"])).toMatch(/^IPO-\d{6}-\d{5}$/);
        expect(Number.isFinite(new Date(String(row!["posted_at"])).getTime())).toBe(true);
    });

    test("sorts the newest sales date first, then the newest posting", async () => {
        const extra = await seedOutlets(P, ["sb"]);
        await postGoodAt(extra.sb!.id, items["GOR-30"]!, 5);
        const older = await postSalesImportThroughWorker([`${code("tp")},${P}ABC-10,1`], "2026-12-01");
        const sameDay = await postSalesImportThroughWorker([`${code("sb")},${P}GOR-30,1`], "2026-12-05");

        const res = await get("?take=100", await tokenFor([READ_KEY]));
        const owned = ((await dataOf(res)) as { items: Array<{ slug: string }> }).items
            .map((row) => row.slug)
            .filter((slug) => [older.slug, sameDay.slug, first.slug].includes(slug));

        expect(owned).toEqual([sameDay.slug, first.slug, older.slug]);
    });

    test("filters by sales date range, outlet slug, and status; pages with take", async () => {
        const older = await postSalesImportThroughWorker([`${code("tp")},${P}ABC-10,1`], "2026-12-01");
        const token = await tokenFor([READ_KEY]);
        const slugsOf = async (query: string) =>
            ((await dataOf(await get(`?${query}`, token))) as { items: Array<{ slug: string }> }).items.map((row) => row.slug);

        expect(await slugsOf(`outlet=${outlets.tp!.slug}&sales_date_from=2026-12-02`)).toEqual([first.slug]);
        expect(await slugsOf(`outlet=${outlets.tp!.slug}&sales_date_to=2026-12-02`)).toEqual([older.slug]);
        expect(await slugsOf(`outlet=${outlets.gc!.slug}&status=CANCELLED`)).toEqual([]);
        expect(await slugsOf(`outlet=${outlets.gc!.slug}&status=POSTED`)).toEqual([first.slug]);
        const paged = (await dataOf(await get(`?outlet=${outlets.tp!.slug}&take=1&page=2`, token))) as { items: unknown[]; total: number; page: number; take: number };
        expect(paged).toMatchObject({ total: 2, page: 2, take: 1 });
        expect(paged.items).toHaveLength(1);
    });

    test("a range with the end before the start answers 422", async () => {
        const res = await get("?sales_date_from=2026-12-05&sales_date_to=2026-12-01", await tokenFor([READ_KEY]));
        expect(res.status).toBe(422);
    });

    test("a cancelled import lists as CANCELLED", async () => {
        await prisma.$executeRaw`
            UPDATE item_stock_sales_imports
            SET status = 'CANCELLED', cancelled_at = now(), cancelled_by = 'x', cancel_reason = 'x',
                cancel_posting_group_id = gen_random_uuid(), cancel_idempotency_scope = 'x', cancel_idempotency_key = gen_random_uuid(),
                cancel_request_hash = repeat('a', 64)
            WHERE id = ${first.importId}::uuid`;

        const res = await get(`?outlet=${outlets.tp!.slug}&status=CANCELLED`, await tokenFor([READ_KEY]));

        expect(((await dataOf(res)) as { items: Array<{ slug: string; status: string }> }).items).toEqual([expect.objectContaining({ slug: first.slug, status: "CANCELLED" })]);
    });
});

describe("detail", () => {
    test("returns the list row, the version, the file name, empty cancel fields, and the totals of each outlet", async () => {
        const res = await get(`/${first.slug}`, await tokenFor([READ_KEY]));

        expect(res.status).toBe(200);
        const data = await dataOf(res);
        expect(ResponseItemStockSalesImportSchema.safeParse(data).success).toBe(true);
        expect(data).toMatchObject({
            slug: first.slug,
            version: 1,
            original_filename: "penjualan.csv",
            status: "POSTED",
            cancelled_by: null,
            cancelled_at: null,
            cancel_reason: null,
        });
        const rows = (data as { outlets: Array<{ code: string; sales_qty: number; customer_return_qty: number }> }).outlets;
        expect(rows.map((row) => [row.code, row.sales_qty, row.customer_return_qty])).toEqual([
            [code("gc"), 2, 0],
            [code("tp"), 3, 0],
        ]);
    });

    test("an unknown slug answers 404 SALES_IMPORT_NOT_FOUND", async () => {
        const res = await get(`/${P}missing`, await tokenFor([READ_KEY]));

        expect(res.status).toBe(404);
        expect((await errorOf(res)).code).toBe("SALES_IMPORT_NOT_FOUND");
    });
});

describe("lines", () => {
    test("pages the signed lines with the outlet, the item, and the kind", async () => {
        await postSalesImportThroughWorker([`${code("tp")},${P}ABC-10,-2`, `${code("tp")},${P}GOR-30,1`], "2026-12-04");
        const second = (await get(`?outlet=${outlets.tp!.slug}&sales_date_to=2026-12-04`, await tokenFor([READ_KEY])).then(dataOf)) as { items: Array<{ slug: string }> };

        const res = await get(`/${second.items[0]!.slug}/lines?take=10`, await tokenFor([READ_KEY]));

        expect(res.status).toBe(200);
        const data = await dataOf(res);
        expect(ResponseItemStockSalesImportLineListSchema.safeParse(data).success).toBe(true);
        const lines = (data as { items: Array<{ item: { sku: string }; qty: number; kind: string; outlet: { code: string } }> }).items;
        expect(lines.map((line) => [line.outlet.code, line.item.sku, line.qty, line.kind])).toEqual([
            [code("tp"), `${P}ABC-10`, -2, "CUSTOMER_RETURN"],
            [code("tp"), `${P}GOR-30`, 1, "SALE"],
        ]);
    });

    test("searches by SKU or item name, filters by outlet, and pages", async () => {
        const token = await tokenFor([READ_KEY]);
        const skusOf = async (query: string) =>
            ((await dataOf(await get(`/${first.slug}/lines?${query}`, token))) as { items: Array<{ outlet: { slug: string } }>; total: number });

        expect((await skusOf(`outlet=${outlets.gc!.slug}`)).items.map((line) => line.outlet.slug)).toEqual([outlets.gc!.slug]);
        expect((await skusOf(`search=${P}gor`)).total).toBe(2);
        expect((await skusOf(`search=nomatch`)).total).toBe(0);
        const paged = await skusOf("take=1&page=2");
        expect(paged.total).toBe(2);
        expect(paged.items).toHaveLength(1);
    });

    test("the lines of an unknown import answer 404", async () => {
        const res = await get(`/${P}missing/lines`, await tokenFor([READ_KEY]));
        expect(res.status).toBe(404);
    });
});

describe("auth (AC174 read part)", () => {
    test("each read answers 401 without a token and 403 without the read key", async () => {
        const noRead = await tokenFor([KEY]);
        for (const path of ["", `/${first.slug}`, `/${first.slug}/lines`]) {
            expect((await get(path)).status).toBe(401);
            expect((await get(path, noRead)).status).toBe(403);
        }
    });

    test("the reads write no activity log row (A04)", async () => {
        const token = await tokenFor([READ_KEY]);
        await get("", token);
        await get(`/${first.slug}`, token);
        await get(`/${first.slug}/lines`, token);

        expect(await logCount()).toBe(0);
    });

    test("a static path is never read as a slug: the template needs the import key", async () => {
        const res = await get("/template", await tokenFor([READ_KEY]));
        expect(res.status).toBe(403);
    });
});
