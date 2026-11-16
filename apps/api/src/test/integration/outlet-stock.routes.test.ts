import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, setSystemTime, test } from "bun:test";
import { Prisma } from "@prisma/client";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { ResponseIntegrationOutletStockSchema } from "@erp/shared/integration/outlet-stock/outlet-stock.schema";
import { flushRedis } from "../setup.js";
import { deleteItemLeftovers, deleteItems, seedItem } from "../inventory/fg/fg-item.fixture.js";
import { cleanupIntegrationClients, createIntegrationClientWithKey } from "./integration.fixture.js";

const PREFIX = "itstk-";
// '#' wajib di-URL-encode: membuktikan code outlet dibaca dari path yang sudah di-decode.
const OUTLET_CODE = "ITSTK#1";
const businessMonth = new Date(`${currentPeriodMonth()}-01T00:00:00.000Z`);
const month = (offset: number) => new Date(Date.UTC(businessMonth.getUTCFullYear(), businessMonth.getUTCMonth() + offset, 1));
const at = (seconds: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, seconds));
const OTHER_LOCATION = crypto.randomUUID(); // mis. UUID warehouse: location_id tanpa FK

let stockAuth: { Authorization: string } = { Authorization: "" };
let catalogAuth: { Authorization: string } = { Authorization: "" };
let outletId = "";
const fgId: Record<string, string> = {};

type StockBody = {
    data: {
        outlet: { slug: string; code: string; name: string; type: string };
        items: Array<{ fg_slug: string; fg_code: string; fg_name: string; qty: number; updated_at: string | null }>;
        last_updated_at: string | null; next_cursor: string | null; server_time: string;
    };
    code?: string; details?: Array<{ code: string; path: string[]; message: string }>;
};
const path = (code: string, query = "") => `/api/integration/v1/outlets/${encodeURIComponent(code)}/stock${query ? `?${query}` : ""}`;
const get = async (query = "", code = OUTLET_CODE, headers = stockAuth): Promise<{ status: number; body: StockBody }> => {
    const res = await app.request(path(code, query), { headers });
    return { status: res.status, body: (await res.json()) as StockBody };
};

const cleanup = async () => {
    await deleteItems({ slug: { startsWith: PREFIX } });
    await deleteItemLeftovers("ITSTK-");
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await cleanupIntegrationClients();
};

const stock = (fg: string, period: Date, qty: number, updated_at: Date, location = outletId, stock_condition: "GOOD" | "REJECT" = "GOOD") =>
    prisma.itemStock.create({ data: { item_id: fgId[fg]!, location_id: location, period_month: period, qty, updated_at, stock_condition } });

beforeAll(async () => {
    await cleanup();
    await flushRedis();
    stockAuth = (await createIntegrationClientWithKey({ code: "stock", scopes: ["integration:outlet-stock:read"] })).authHeader;
    catalogAuth = (await createIntegrationClientWithKey({ code: "stockcatalog" })).authHeader;
    outletId = (await prisma.outlet.create({ data: { code: OUTLET_CODE, slug: `${PREFIX}outlet`, name: "IT Stock Outlet" } })).id;
    await prisma.outlet.create({ data: { code: "ITSTK-DEL", slug: `${PREFIX}outlet-del`, name: "IT Stock Outlet deleted", deleted_at: at(1) } });
    for (const key of ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"]) {
        const fg = await seedItem({
            sku: `ITSTK-${key.toUpperCase()}`, slug: `${PREFIX}${key}`, name: `IT Stock ${key}`, deleted_at: key === "d" ? at(1) : null,
            roles: key === "j" ? ["RM"] : ["FG"],
        });
        fgId[key] = fg.id;
    }
    // i: the FG role was removed; j: an RM-only item. Neither is a catalog FG, so neither lists stock (T19).
    await prisma.finishGoodDetail.update({ where: { item_id: fgId.i! }, data: { removed_at: at(2) } });
    await stock("a", month(0), 5, at(1));
    await stock("a", month(0), 100, at(40), OTHER_LOCATION); // lokasi lain dengan FG sama
    await stock("b", month(-1), 7, at(2));                    // bulan ini kosong → qty 0, bulan lalu tidak dibawa (rm-stock BR10)
    await stock("c", month(0), 0, at(3));                     // qty 0
    await stock("d", month(0), 3, at(20));                    // FG terhapus
    await stock("e", month(1), 9, at(30));                    // bulan depan saja
    await stock("g", month(0), 2, at(4), outletId, "REJECT"); // hanya REJECT → stok tidak tersedia
    await stock("h", month(-1), 4, at(9));                    // baris lama, bukan as-of
    await stock("h", month(0), 6, at(5));                     // as-of
    await stock("h", month(0), 9, at(60), outletId, "REJECT"); // REJECT bulan ini, bukan stok tersedia
    await stock("i", month(0), 8, at(70));                    // role FG dilepas
    await stock("j", month(0), 3, at(80));                    // hanya role RM
    // f: tanpa data stok
});
beforeEach(flushRedis);
afterAll(cleanup);

describe("GET /outlets/{code}/stock — access", () => {
    test("missing key is 401; a catalog-only client is 403 INTEGRATION_FORBIDDEN_SCOPE", async () => {
        expect((await app.request(path(OUTLET_CODE))).status).toBe(401);
        const forbidden = await get("", OUTLET_CODE, catalogAuth);
        expect(forbidden.status).toBe(403);
        expect(forbidden.body.code).toBe("INTEGRATION_FORBIDDEN_SCOPE");
    });

    test("a stock-only client cannot read the catalog", async () => {
        const res = await app.request("/api/integration/v1/catalog/outlets", { headers: stockAuth });
        expect(res.status).toBe(403);
    });

    test("unknown and soft-deleted outlet codes are 404 NOT_FOUND", async () => {
        for (const code of ["ITSTK-NOPE", "ITSTK-DEL"]) {
            const res = await get("", code);
            expect(res.status).toBe(404);
            expect(res.body.code).toBe("NOT_FOUND");
        }
    });
});

describe("GET /outlets/{code}/stock — without fg_codes", () => {
    test("returns as-of qty <> 0 only, sorted by fg_slug, in the strict contract", async () => {
        const res = await get();
        expect(res.status).toBe(200);
        expect(ResponseIntegrationOutletStockSchema.safeParse(res.body.data).success).toBe(true);
        expect(res.body.data.outlet).toEqual({ slug: `${PREFIX}outlet`, code: OUTLET_CODE, name: "IT Stock Outlet", type: "RETAIL" });
        expect(res.body.data.items.map((i) => [i.fg_slug, i.qty])).toEqual([[`${PREFIX}a`, 5], [`${PREFIX}h`, 6]]);
        expect(res.body.data.next_cursor).toBeNull();
        expect(JSON.stringify(res.body.data)).not.toMatch(/period_month|location_id|"id"|fg_id/);
    });

    test("last_updated_at is the max updated_at of as-of rows of active FG in this outlet", async () => {
        // Kandidat: a at(1), c at(3), h at(5). Bukan: b (bulan lalu saja), d (terhapus), e (bulan depan), h lama at(9), lokasi lain at(40), REJECT g at(4) dan h at(60).
        expect((await get()).body.data.last_updated_at).toBe(at(5).toISOString());
    });

    test("take=1 walks every item once and ends with next_cursor null", async () => {
        const seen: string[] = [];
        let cursor: string | null = null;
        do {
            const res: { status: number; body: StockBody } = await get(`take=1${cursor ? `&cursor=${cursor}` : ""}`);
            expect(res.status).toBe(200);
            expect(res.body.data.items.length).toBeLessThanOrEqual(1);
            seen.push(...res.body.data.items.map((i) => i.fg_slug));
            cursor = res.body.data.next_cursor;
        } while (cursor);
        expect(seen).toEqual([`${PREFIX}a`, `${PREFIX}h`]);
    });

    test("an adjust between two pages changes last_updated_at on the next page", async () => {
        const first = await get("take=1");
        expect(first.body.data.last_updated_at).toBe(at(5).toISOString());
        const row = await prisma.itemStock.findFirstOrThrow({ where: { item_id: fgId.a!, location_id: outletId, period_month: month(0) } });
        await prisma.itemStock.update({ where: { id: row.id }, data: { qty: 8, updated_at: at(50) } });
        const second = await get(`take=1&cursor=${first.body.data.next_cursor}`);
        expect(second.body.data.last_updated_at).toBe(at(50).toISOString());
        await prisma.itemStock.update({ where: { id: row.id }, data: { qty: 5, updated_at: at(1) } });
    });

    test("a correction to an older month does not change qty, updated_at or last_updated_at (spec A11)", async () => {
        const old = await prisma.itemStock.findFirstOrThrow({ where: { item_id: fgId.h!, location_id: outletId, period_month: month(-1) } });
        await prisma.itemStock.update({ where: { id: old.id }, data: { qty: 40 } }); // @updatedAt = now()
        const res = await get("fg_codes=ITSTK-H");
        expect(res.body.data.items).toEqual([{ fg_slug: `${PREFIX}h`, fg_code: "ITSTK-H", fg_name: "IT Stock h", qty: 6, updated_at: at(5).toISOString() }]);
        expect(res.body.data.last_updated_at).toBe(at(5).toISOString());
        await prisma.itemStock.update({ where: { id: old.id }, data: { qty: 4, updated_at: at(9) } });
    });
});

describe("GET /outlets/{code}/stock — negative balance (BR19)", () => {
    test("lists a GOOD -1 balance and still hides qty 0", async () => {
        const row = await stock("f", month(0), -1, at(1));
        try {
            const res = await get();

            expect(res.status).toBe(200);
            expect(res.body.data.items.map((i) => [i.fg_slug, i.qty])).toEqual([[`${PREFIX}a`, 5], [`${PREFIX}f`, -1], [`${PREFIX}h`, 6]]);
        } finally {
            await prisma.itemStock.delete({ where: { id: row.id } });
        }
    });
});

describe("GET /outlets/{code}/stock — balance above 32 bits (T19, IM8)", () => {
    test("item_stocks.qty is Decimal(18,2): a balance past 2^31 is read as a whole number, not a cast error", async () => {
        const row = await stock("f", month(0), 3_000_000_000, at(1));
        try {
            const res = await get("fg_codes=ITSTK-F");

            expect(res.status).toBe(200);
            expect(res.body.data.items.map((i) => [i.fg_code, i.qty])).toEqual([["ITSTK-F", 3_000_000_000]]);
            expect((await get()).body.data.items.find((i) => i.fg_code === "ITSTK-F")?.qty).toBe(3_000_000_000);
        } finally {
            await prisma.itemStock.delete({ where: { id: row.id } });
        }
    });
});

describe("GET /outlets/{code}/stock — with fg_codes (spec U5/U7)", () => {
    test("returns every requested FG in one response, sorted by slug, with qty 0 and null updated_at when no data", async () => {
        const res = await get("fg_codes=ITSTK-H,ITSTK-F,ITSTK-C,ITSTK-G,ITSTK-A");
        expect(res.status).toBe(200);
        expect(ResponseIntegrationOutletStockSchema.safeParse(res.body.data).success).toBe(true);
        expect(res.body.data.items.map((i) => [i.fg_code, i.qty, i.updated_at])).toEqual([
            ["ITSTK-A", 5, at(1).toISOString()],
            ["ITSTK-C", 0, at(3).toISOString()],
            ["ITSTK-F", 0, null],
            ["ITSTK-G", 0, null],
            ["ITSTK-H", 6, at(5).toISOString()],
        ]);
        expect(res.body.data.next_cursor).toBeNull();
    });

    test("an FG with only a previous-month row is returned with qty 0 (rm-stock BR10)", async () => {
        const res = await get("fg_codes=ITSTK-B");
        expect(res.body.data.items.map((i) => [i.fg_code, i.qty, i.updated_at])).toEqual([["ITSTK-B", 0, null]]);
    });

    test("an FG with only a future-month row is returned with qty 0", async () => {
        const res = await get("fg_codes=ITSTK-E");
        expect(res.body.data.items.map((i) => [i.fg_code, i.qty, i.updated_at])).toEqual([["ITSTK-E", 0, null]]);
    });

    test("unknown or deleted FG codes are 422 and named in input order", async () => {
        const res = await get("fg_codes=ITSTK-Z,ITSTK-A,ITSTK-D,ITSTK-Y");
        expect(res.status).toBe(422);
        expect(res.body.code).toBe("VALIDATION_ERROR");
        expect(res.body.details).toEqual([{ code: "custom", path: ["fg_codes"], message: "FG code tidak dikenal: ITSTK-Z, ITSTK-D, ITSTK-Y" }]);
    });

    test("an item whose FG role was removed, or that never had one, is 422 like a deleted FG (T19)", async () => {
        const res = await get("fg_codes=ITSTK-A,ITSTK-I,ITSTK-J");

        expect(res.status).toBe(422);
        expect(res.body.details).toEqual([{ code: "custom", path: ["fg_codes"], message: "FG code tidak dikenal: ITSTK-I, ITSTK-J" }]);
    });

    test("fg_codes with take or cursor is 422", async () => {
        expect((await get("fg_codes=ITSTK-A&take=10")).status).toBe(422);
        const cursor = (await get("take=1")).body.data.next_cursor;
        expect((await get(`fg_codes=ITSTK-A&cursor=${cursor}`)).status).toBe(422);
    });

    test("an unknown outlet is 404 before FG codes are checked", async () => {
        expect((await get("fg_codes=ITSTK-Z", "ITSTK-NOPE")).status).toBe(404);
    });
});

describe("GET /outlets/{code}/stock — Asia/Jakarta business month (#140)", () => {
    afterEach(() => { setSystemTime(); });

    test("reads as-of the Jakarta month when UTC is still the previous month", async () => {
        // 00:30 WIB on the 1st of next month is still the last day of this month in UTC.
        setSystemTime(new Date(Date.UTC(businessMonth.getUTCFullYear(), businessMonth.getUTCMonth() + 1, 0, 17, 30)));
        // fg e has a row only in the next month: it counts as stock once the Jakarta month starts.
        const res = await get("fg_codes=ITSTK-E");
        expect(res.status).toBe(200);
        expect(res.body.data.items.map((i) => [i.fg_code, i.qty])).toEqual([["ITSTK-E", 9]]);
    });
});

describe("GET /outlets/{code}/stock — DB pool busy (spec §13)", () => {
    test("a transaction that cannot start in time (P2028) is 503 INTEGRATION_BUSY with Retry-After: 1", async () => {
        const busy = new Prisma.PrismaClientKnownRequestError("Transaction API error: Unable to start a transaction in the given time.", {
            code: "P2028", clientVersion: Prisma.prismaVersion.client,
        });
        // spyOn(prisma, "$transaction") tidak memotong panggilan pada proxy PrismaClient 7; ganti properti di test ini saja, lalu pulihkan.
        const original = prisma.$transaction;
        const rejectOnce = mock(() => Promise.reject(busy));
        prisma.$transaction = rejectOnce;
        try {
            const res = await app.request(path(OUTLET_CODE), { headers: stockAuth });
            expect(rejectOnce).toHaveBeenCalledTimes(1);
            expect(res.status).toBe(503);
            expect(res.headers.get("Retry-After")).toBe("1");
            expect(((await res.json()) as StockBody).code).toBe("INTEGRATION_BUSY");
        } finally {
            prisma.$transaction = original;
        }
        expect((await get()).status).toBe(200);
    });

    test("an expired transaction at commit (P2028 with meta.operation) stays 500, not 503", async () => {
        const expired = new Prisma.PrismaClientKnownRequestError("Transaction API error: A commit cannot be executed on an expired transaction.", {
            code: "P2028", clientVersion: Prisma.prismaVersion.client, meta: { operation: "commit", timeout: 50, timeTaken: 60 },
        });
        const original = prisma.$transaction;
        const rejectOnce = mock(() => Promise.reject(expired));
        prisma.$transaction = rejectOnce;
        try {
            const res = await app.request(path(OUTLET_CODE), { headers: stockAuth });
            expect(rejectOnce).toHaveBeenCalledTimes(1);
            expect(res.status).toBe(500);
            expect(res.headers.get("Retry-After")).toBeNull();
        } finally {
            prisma.$transaction = original;
        }
        expect((await get()).status).toBe(200);
    });
});
