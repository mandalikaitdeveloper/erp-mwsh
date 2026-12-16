import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { Prisma } from "@prisma/client";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { ResponseIntegrationOutletStockSchema } from "@erp/shared/integration/outlet-stock/outlet-stock.schema";
import { flushRedis } from "../setup.js";
import { cleanupItemStock, newItem } from "../warehouse/stock/stock.fixture.js";
import { cleanupIntegrationClients, createIntegrationClientWithKey } from "./integration.fixture.js";

// GET /outlets/{code}/stock on items (S11 BR7–BR9, BR18; AC5 outlet part, AC9–AC13). qty = GOOD + RETURN of the live item balance.
// The balances are written with a fixed updated_at, so the tests control the "latest of the two rows" (a ledger post would use the clock).

const PREFIX = "itstk-";
// '#' wajib di-URL-encode: membuktikan code outlet dibaca dari path yang sudah di-decode.
const OUTLET_CODE = "ITSTK#1";
const at = (seconds: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, seconds));
const OTHER_OUTLET = "ITSTK-OTHER";

let stockAuth: { Authorization: string } = { Authorization: "" };
let catalogAuth: { Authorization: string } = { Authorization: "" };
let outletId = "";
let otherOutletId = "";
const itemId: Record<string, string> = {};

type StockBody = {
    data: {
        outlet: { slug: string; code: string; name: string; type: string };
        items: Array<{ fg_code: string; fg_name: string; qty: number; updated_at: string | null }>;
        last_updated_at: string | null; next_cursor: string | null; server_time: string;
    };
    code?: string; message?: string; details?: Array<{ code: string; path: string[]; message: string }>;
};
const path = (code: string, query = "") => `/api/integration/v1/outlets/${encodeURIComponent(code)}/stock${query ? `?${query}` : ""}`;
const get = async (query = "", code = OUTLET_CODE, headers = stockAuth): Promise<{ status: number; body: StockBody }> => {
    const res = await app.request(path(code, query), { headers });
    return { status: res.status, body: (await res.json()) as StockBody };
};
const sku = (key: string) => `ITSTK-${key.toUpperCase()}`;

const cleanup = async () => {
    await prisma.fGStock.deleteMany({ where: { fg: { slug: { startsWith: PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await cleanupItemStock(sku(""));
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await cleanupIntegrationClients();
};

const balance = (key: string, condition: "GOOD" | "RETURN", qty: number, updated_at: Date, outlet = outletId) =>
    prisma.itemStockBalance.create({ data: { item_id: itemId[key]!, item_type: "FG", outlet_id: outlet, stock_condition: condition, qty, updated_at } });

beforeAll(async () => {
    await cleanup();
    await flushRedis();
    stockAuth = (await createIntegrationClientWithKey({ code: "stock", scopes: ["integration:outlet-stock:read"] })).authHeader;
    catalogAuth = (await createIntegrationClientWithKey({ code: "stockcatalog" })).authHeader;
    outletId = (await prisma.outlet.create({ data: { code: OUTLET_CODE, slug: `${PREFIX}outlet`, name: "IT Stock Outlet" } })).id;
    otherOutletId = (await prisma.outlet.create({ data: { code: OTHER_OUTLET, slug: `${PREFIX}other`, name: "IT Other Outlet" } })).id;
    await prisma.outlet.create({ data: { code: "ITSTK-DEL", slug: `${PREFIX}outlet-del`, name: "IT Stock Outlet deleted", deleted_at: at(1) } });
    for (const key of ["a", "b", "c", "d", "f", "g", "h"]) itemId[key] = await newItem("FG", sku(key), `IT Stock ${key}`);
    itemId.rm = await newItem("RM", sku("rm"), "IT Stock rm");
    await prisma.item.update({ where: { id: itemId.d! }, data: { deleted_at: at(1) } });
    await balance("a", "GOOD", 5, at(1));                        // AC9: GOOD 5 + RETURN 2 = 7, latest at(2)
    await balance("a", "RETURN", 2, at(2));
    await balance("a", "GOOD", 100, at(40), otherOutletId);      // another outlet, same item
    await balance("b", "RETURN", 3, at(6));                      // RETURN only still counts
    await balance("c", "GOOD", 0, at(3));                        // AC10: GOOD 0 and RETURN 0 → hidden without fg_codes
    await balance("c", "RETURN", 0, at(3));
    await balance("d", "GOOD", 3, at(20));                       // trashed item: out of the list and of last_updated_at
    await balance("h", "GOOD", 6, at(4));                        // AC13: GOOD at(4), RETURN at(5) → latest at(5)
    await balance("h", "RETURN", 1, at(5));
    // f: live FG without a balance row. rm: an RM item cannot hold outlet stock.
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

describe("GET /outlets/{code}/stock — without fg_codes (BR7, BR8)", () => {
    test("AC9, AC10: qty is GOOD + RETURN, rows with qty 0 and trashed items are hidden, sorted by SKU, no fg_slug", async () => {
        const res = await get();

        expect(res.status).toBe(200);
        expect(ResponseIntegrationOutletStockSchema.safeParse(res.body.data).success).toBe(true);
        expect(res.body.data.outlet).toEqual({ slug: `${PREFIX}outlet`, code: OUTLET_CODE, name: "IT Stock Outlet", type: "RETAIL" });
        expect(res.body.data.items.map((item) => [item.fg_code, item.qty])).toEqual([[sku("a"), 7], [sku("b"), 3], [sku("h"), 7]]);
        expect(res.body.data.items[0]).toEqual({ fg_code: sku("a"), fg_name: "IT Stock a", qty: 7, updated_at: at(2).toISOString() });
        expect(res.body.data.next_cursor).toBeNull();
        expect(JSON.stringify(res.body.data)).not.toMatch(/fg_slug|period_month|location_id|"id"|fg_id/);
    });

    test("AC13: last_updated_at is the latest balance update of live FG items at this outlet", async () => {
        // Candidates: a at(2), b at(6), c at(3), h at(5). Not: trashed d at(20), another outlet at(40).
        expect((await get()).body.data.last_updated_at).toBe(at(6).toISOString());
    });

    test("AC13: GOOD at 10:00 and RETURN at 11:00 give 11:00 as the row updated_at", async () => {
        const res = await get(`fg_codes=${sku("h")}`);

        expect(res.body.data.items).toEqual([{ fg_code: sku("h"), fg_name: "IT Stock h", qty: 7, updated_at: at(5).toISOString() }]);
    });

    test("take=1 walks every item once by SKU and ends with next_cursor null", async () => {
        const seen: string[] = [];
        let cursor: string | null = null;
        do {
            const res: { status: number; body: StockBody } = await get(`take=1${cursor ? `&cursor=${cursor}` : ""}`);
            expect(res.status).toBe(200);
            expect(res.body.data.items.length).toBeLessThanOrEqual(1);
            seen.push(...res.body.data.items.map((item) => item.fg_code));
            cursor = res.body.data.next_cursor;
        } while (cursor);
        expect(seen).toEqual([sku("a"), sku("b"), sku("h")]);
    });

    test("a cursor made from the SKU keyset resumes after that SKU", async () => {
        const first = await get("take=1");

        const second = await get(`take=2&cursor=${first.body.data.next_cursor}`);

        expect(second.body.data.items.map((item) => item.fg_code)).toEqual([sku("b"), sku("h")]);
    });

    test("an adjust between two pages changes last_updated_at on the next page", async () => {
        const first = await get("take=1");
        expect(first.body.data.last_updated_at).toBe(at(6).toISOString());
        const row = await prisma.itemStockBalance.findFirstOrThrow({ where: { item_id: itemId.b!, outlet_id: outletId, stock_condition: "RETURN" } });
        await prisma.itemStockBalance.update({ where: { id: row.id }, data: { qty: 4, updated_at: at(50) } });
        try {
            const second = await get(`take=1&cursor=${first.body.data.next_cursor}`);
            expect(second.body.data.last_updated_at).toBe(at(50).toISOString());
        } finally {
            await prisma.itemStockBalance.update({ where: { id: row.id }, data: { qty: 3, updated_at: at(6) } });
        }
    });

    test("BR18: an old fg_stocks row of the outlet is ignored", async () => {
        const fg = await prisma.finishGood.create({ data: { code: "ITSTK-OLD", slug: `${PREFIX}old`, name: "IT Old FG" } });
        await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: outletId, period_month: new Date(Date.UTC(2026, 0, 1)), qty: 9, updated_at: at(90), stock_condition: "GOOD" } });

        const list = await get();
        const named = await get("fg_codes=ITSTK-OLD");

        expect(list.body.data.items.map((item) => item.fg_code)).toEqual([sku("a"), sku("b"), sku("h")]);
        expect(list.body.data.last_updated_at).toBe(at(6).toISOString());
        expect(named.status).toBe(422);
    });
});

describe("GET /outlets/{code}/stock — cursor (BR3, AC5)", () => {
    const encode = (payload: unknown) => Buffer.from(encodeURIComponent(JSON.stringify(payload))).toString("base64url");

    for (const [label, cursor] of [
        ["the old full payload", encode({ m: "full", s: "edp-rose-30ml" })],
        ["the old incremental payload", encode({ m: "inc", u: "2026-10-15T01:02:03.456Z", s: "edp-rose-30ml" })],
        ["the text abc", "abc"],
    ] as const) {
        test(`${label} answers 422 "Cursor tidak valid"`, async () => {
            const res = await get(`cursor=${cursor}`);

            expect(res.status).toBe(422);
            expect(res.body.code).toBe("VALIDATION_ERROR");
            expect(JSON.stringify(res.body.details)).toContain("Cursor tidak valid");
        });
    }

    test("an incremental FG cursor is refused for the stock endpoint", async () => {
        const cursor = encode({ m: "fg-inc", u: "2026-10-15T01:02:03.456Z", k: sku("a") });

        expect((await get(`cursor=${cursor}`)).status).toBe(422);
    });
});

describe("GET /outlets/{code}/stock — with fg_codes (BR8)", () => {
    test("AC11: returns every requested FG in one response, sorted by SKU, with qty 0 and null updated_at when no balance", async () => {
        const res = await get(`fg_codes=${[sku("h"), sku("f"), sku("c"), sku("a")].join(",")}`);

        expect(res.status).toBe(200);
        expect(ResponseIntegrationOutletStockSchema.safeParse(res.body.data).success).toBe(true);
        expect(res.body.data.items.map((item) => [item.fg_code, item.qty, item.updated_at])).toEqual([
            [sku("a"), 7, at(2).toISOString()],
            [sku("c"), 0, at(3).toISOString()],
            [sku("f"), 0, null],
            [sku("h"), 7, at(5).toISOString()],
        ]);
        expect(res.body.data.next_cursor).toBeNull();
    });

    test("a balance at another outlet does not count", async () => {
        await balance("f", "GOOD", 8, at(70), otherOutletId);
        try {
            const res = await get(`fg_codes=${sku("f")}`);

            expect(res.body.data.items.map((item) => [item.fg_code, item.qty, item.updated_at])).toEqual([[sku("f"), 0, null]]);
        } finally {
            await prisma.itemStockBalance.deleteMany({ where: { item_id: itemId.f!, outlet_id: otherOutletId } });
        }
    });

    test("AC12: an unknown code, an RM SKU, and a trashed item answer 422 and are named in input order", async () => {
        const res = await get(`fg_codes=ITSTK-ZZZ,${sku("a")},${sku("rm")},${sku("d")}`);

        expect(res.status).toBe(422);
        expect(res.body.code).toBe("VALIDATION_ERROR");
        expect(res.body.details).toEqual([{ code: "custom", path: ["fg_codes"], message: `FG code tidak dikenal: ITSTK-ZZZ, ${sku("rm")}, ${sku("d")}` }]);
    });

    test("fg_codes with take or cursor is 422", async () => {
        expect((await get(`fg_codes=${sku("a")}&take=10`)).status).toBe(422);
        const cursor = (await get("take=1")).body.data.next_cursor;
        expect((await get(`fg_codes=${sku("a")}&cursor=${cursor}`)).status).toBe(422);
    });

    test("an unknown outlet is 404 before FG codes are checked", async () => {
        expect((await get("fg_codes=ITSTK-ZZZ", "ITSTK-NOPE")).status).toBe(404);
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

describe("GET /outlets/{code}/stock — code param validation (follow-up Q3, L183)", () => {
    for (const [label, code] of [["NUL", "ITSTK\u0000X"], ["tab", "ITSTK\tX"], ["newline", "ITSTK\nX"], ["DEL", "ITSTK\u007fX"]] as const) {
        test(`a code with a ${label} character is 422 VALIDATION_ERROR, not 500`, async () => {
            const res = await get("", code);
            expect(res.status).toBe(422);
            expect(res.body.code).toBe("VALIDATION_ERROR");
        });
    }
});
