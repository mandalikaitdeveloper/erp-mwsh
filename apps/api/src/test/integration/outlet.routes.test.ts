import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import {
    ResponseIntegrationOutletDetailSchema,
    ResponseIntegrationOutletPageSchema,
} from "@erp/shared/integration/outlet/outlet.schema";
import * as outletService from "../../modules/integration/outlet/outlet.service.js";
import { flushRedis } from "../setup.js";
import { cleanupIntegrationClients, createIntegrationClientWithKey } from "./integration.fixture.js";

const PREFIX = "itol-";
const BASE = "/api/integration/v1/outlets";
const at = (seconds: number) => new Date(Date.UTC(2097, 0, 1, 0, 0, seconds));
const SUPPLIER_CAP = 100;

let auth: { Authorization: string } = { Authorization: "" };
let catalogOnly: { Authorization: string } = { Authorization: "" };
let stockOnly: { Authorization: string } = { Authorization: "" };

type Row = Record<string, unknown> & { slug: string; code: string; suppliers: Array<Record<string, unknown>> };
type PageBody = { status: string; data: { items: Row[]; total: number; page: number; take: number } };
type DetailBody = { status: string; data: Row };

const request = (path: string, headers: Record<string, string> = auth) => app.request(`${BASE}${path}`, { headers });
const page = async (query: string) => {
    const res = await request(`?${query}`);
    return { status: res.status, body: (await res.json()) as PageBody };
};
const detail = async (code: string) => {
    const res = await request(`/${encodeURIComponent(code)}`);
    return { status: res.status, body: (await res.json()) as DetailBody };
};
const codes = (rows: Row[]) => rows.map((row) => row.code);
// The test database holds only our rows, but the prefix filter keeps the checks independent of other fixtures.
const own = (query: string) => `${query}&search=${encodeURIComponent("ITOL")}`;

const cleanup = async () => {
    await prisma.outletWarehouse.deleteMany({ where: { outlet: { slug: { startsWith: PREFIX } } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await cleanupIntegrationClients();
};

beforeAll(async () => {
    await cleanup();
    await flushRedis();
    auth = (await createIntegrationClientWithKey({ code: "olread", scopes: ["integration:outlet:read"] })).authHeader;
    catalogOnly = (await createIntegrationClientWithKey({ code: "olread-catalog", scopes: ["integration:catalog:read"] })).authHeader;
    stockOnly = (await createIntegrationClientWithKey({ code: "olread-stock", scopes: ["integration:outlet-stock:read"] })).authHeader;

    await prisma.outlet.createMany({
        data: [
            { slug: `${PREFIX}out-001`, code: "ITOL-001", name: "ITOL Plaza Alfa", type: "RETAIL", phone: "021555", address: "Jl. Sudirman 1", latitude: -6.2, longitude: 106.816667, updated_at: at(3), updated_by: "secret@test.local" },
            { slug: `${PREFIX}out-002`, code: "ITOL-002", name: "ITOL Online Beta", type: "ONLINE", updated_at: at(3) },
            { slug: `${PREFIX}out-003`, code: "ITOL-003", name: "ITOL Popup Gamma", type: "POPUP", updated_at: at(2) },
            { slug: `${PREFIX}out-009`, code: "ITOL-009", name: "ITOL Plaza Lama", type: "RETAIL", updated_at: at(5), deleted_at: at(5) },
            { slug: `${PREFIX}out-100`, code: "ITOL-100", name: "ITOL Many Suppliers", type: "RETAIL", updated_at: at(1) },
        ],
    });
    await prisma.warehouse.createMany({
        data: [
            { slug: `${PREFIX}wh-zeta`, name: "Gudang Zeta", type: ["FINISH_GOODS"] },
            { slug: `${PREFIX}wh-alfa`, name: "Gudang Alfa", type: ["FINISH_GOODS"] },
            { slug: `${PREFIX}wh-beta`, name: "Gudang Beta", type: ["FINISH_GOODS"] },
            { slug: `${PREFIX}wh-gone`, name: "Gudang Aaa Hapus", type: ["FINISH_GOODS"], deleted_at: at(1) },
            ...Array.from({ length: SUPPLIER_CAP + 1 }, (_, i) => ({
                slug: `${PREFIX}wh-bulk-${String(i).padStart(3, "0")}`, name: `ITOL Bulk ${String(i).padStart(3, "0")}`, type: ["FINISH_GOODS" as const],
            })),
        ],
    });
    const outlets = await prisma.outlet.findMany({ where: { slug: { startsWith: PREFIX } } });
    const warehouses = await prisma.warehouse.findMany({ where: { slug: { startsWith: PREFIX } } });
    const outletId = (slug: string) => outlets.find((outlet) => outlet.slug === slug)!.id;
    const warehouseId = (slug: string) => warehouses.find((warehouse) => warehouse.slug === slug)!.id;
    const first = outletId(`${PREFIX}out-001`);
    await prisma.outletWarehouse.createMany({
        data: [
            { outlet_id: first, warehouse_id: warehouseId(`${PREFIX}wh-zeta`), priority: 1 },
            { outlet_id: first, warehouse_id: warehouseId(`${PREFIX}wh-alfa`), priority: 2 },
            { outlet_id: first, warehouse_id: warehouseId(`${PREFIX}wh-beta`), priority: 2 },
            { outlet_id: first, warehouse_id: warehouseId(`${PREFIX}wh-gone`), priority: 1 },
            ...warehouses.filter((warehouse) => warehouse.slug.startsWith(`${PREFIX}wh-bulk-`)).map((warehouse) => ({
                outlet_id: outletId(`${PREFIX}out-100`), warehouse_id: warehouse.id, priority: 1,
            })),
        ],
    });
});
beforeEach(flushRedis);
afterAll(cleanup);

describe("auth and scope (AC6, AB5)", () => {
    for (const path of ["", `/ITOL-001`]) {
        test(`${path || "list"}: no key is 401`, async () => {
            const res = await request(path, {});
            expect(res.status).toBe(401);
            expect(await res.json()).toMatchObject({ success: false, code: "INTEGRATION_UNAUTHORIZED" });
        });

        test(`${path || "list"}: an unknown key is 401`, async () => {
            const res = await request(path, { Authorization: "Bearer erp_unknown_0000000000000000000000000000000000000000" });
            expect(res.status).toBe(401);
            expect(await res.json()).toMatchObject({ success: false, code: "INTEGRATION_UNAUTHORIZED" });
        });

        test(`${path || "list"}: a key with only integration:catalog:read is 403 INTEGRATION_FORBIDDEN_SCOPE`, async () => {
            const res = await request(path, catalogOnly);
            expect(res.status).toBe(403);
            expect(await res.json()).toMatchObject({ success: false, code: "INTEGRATION_FORBIDDEN_SCOPE" });
        });

        test(`${path || "list"}: a key with only integration:outlet-stock:read is 403`, async () => {
            expect((await request(path, stockOnly)).status).toBe(403);
        });
    }

    test("a key with the scope gets 200 on both reads", async () => {
        expect((await request("")).status).toBe(200);
        expect((await request("/ITOL-001")).status).toBe(200);
    });

    test("scope is checked before the query, so a wrong scope with a bad query is 403", async () => {
        expect((await request("?take=9999", catalogOnly)).status).toBe(403);
    });

    test("the outlet read scope does not open the outlet stock read", async () => {
        expect((await request("/ITOL-001/stock")).status).toBe(403);
    });
});

describe("GET /outlets validation", () => {
    const invalid = ["take=501", "take=0", "take=abc", "page=0", "page=-1", "page=1.5", "trash=true", "cursor=abc", "updated_since=2026-01-01T00:00:00Z", "unknown=1",
        "type=BOGUS", "sortBy=created_at", "sortBy=slug", "sortOrder=up", `search=${"x".repeat(101)}`, "page=2147483647&take=500", "page=21&take=500", "page=10001&take=1"];
    for (const query of invalid) {
        test(`${query.slice(0, 60)} is 422 VALIDATION_ERROR`, async () => {
            const res = await request(`?${query}`);
            expect(res.status).toBe(422);
            expect(await res.json()).toMatchObject({ success: false, code: "VALIDATION_ERROR" });
        });
    }

    test("SQL-looking search text is data, not syntax", async () => {
        const res = await page(`search=${encodeURIComponent("'; DROP TABLE outlets; --")}`);
        expect(res.status).toBe(200);
        expect(res.body.data).toMatchObject({ items: [], total: 0 });
        expect(await prisma.outlet.count({ where: { slug: { startsWith: PREFIX } } })).toBe(5);
    });
});

describe("GET /outlets results", () => {
    test("defaults, the strict contract, and no id, updated_by, or deleted_at (BR-wire)", async () => {
        const res = await page(own(""));
        expect(res.status).toBe(200);
        expect(res.body.status).toBe("success");
        expect(ResponseIntegrationOutletPageSchema.safeParse(res.body.data).success).toBe(true);
        expect(res.body.data).toMatchObject({ page: 1, take: 25, total: 4 });
        for (const item of res.body.data.items) {
            expect(Object.keys(item).sort()).toEqual(["code", "name", "phone", "slug", "suppliers", "type", "updated_at"]);
        }
        const text = JSON.stringify(res.body);
        expect(text).not.toMatch(/"(id|updated_by|deleted_at|outlet_id|warehouse_id)"/);
        expect(text).not.toContain("secret@test.local");
    });

    test("a soft-deleted outlet is absent from items and total (AC8)", async () => {
        const res = await page(own("take=500"));
        expect(codes(res.body.data.items)).not.toContain("ITOL-009");
        expect(res.body.data.total).toBe(4);
        const plaza = await page("search=plaza");
        expect(codes(plaza.body.data.items)).toEqual(["ITOL-001"]);
        expect(plaza.body.data.total).toBe(1);
    });

    test("search matches the name and the code, case-insensitive (AC9)", async () => {
        expect(codes((await page("search=plaza")).body.data.items)).toEqual(["ITOL-001"]);
        expect(codes((await page("search=PLAZA")).body.data.items)).toEqual(["ITOL-001"]);
        const byCode = await page("search=itol-002");
        expect(codes(byCode.body.data.items)).toEqual(["ITOL-002"]);
        expect(byCode.body.data.total).toBe(1);
        expect((await page("search=ITOL-00")).body.data.total).toBe(3);
    });

    test("type is an exact filter and combines with search (AC10)", async () => {
        const retail = await page(own("type=RETAIL&sortBy=code&sortOrder=asc"));
        expect(codes(retail.body.data.items)).toEqual(["ITOL-001", "ITOL-100"]);
        expect(retail.body.data.total).toBe(2);
        const both = await page("type=RETAIL&search=plaza");
        expect(codes(both.body.data.items)).toEqual(["ITOL-001"]);
        expect((await page("type=ONLINE&search=plaza")).body.data.total).toBe(0);
        expect(codes((await page(own("type=POPUP"))).body.data.items)).toEqual(["ITOL-003"]);
    });

    test("sort by code asc and desc (AC11)", async () => {
        expect(codes((await page(own("sortBy=code&sortOrder=asc"))).body.data.items)).toEqual(["ITOL-001", "ITOL-002", "ITOL-003", "ITOL-100"]);
        expect(codes((await page(own("sortBy=code&sortOrder=desc"))).body.data.items)).toEqual(["ITOL-100", "ITOL-003", "ITOL-002", "ITOL-001"]);
    });

    test("sort by name and by type", async () => {
        expect(codes((await page(own("sortBy=name&sortOrder=asc"))).body.data.items)).toEqual(["ITOL-100", "ITOL-002", "ITOL-001", "ITOL-003"]);
        const byType = await page(own("sortBy=type&sortOrder=asc"));
        expect(byType.status).toBe(200);
        expect(byType.body.data.total).toBe(4);
    });

    test("equal updated_at keeps the same order on every load, through slug ascending (AC11)", async () => {
        const query = own("sortBy=updated_at&sortOrder=desc");
        const first = codes((await page(query)).body.data.items);
        expect(first).toEqual(["ITOL-001", "ITOL-002", "ITOL-003", "ITOL-100"]);
        for (let i = 0; i < 3; i += 1) expect(codes((await page(query)).body.data.items)).toEqual(first);
        expect(codes((await page(own("sortBy=updated_at&sortOrder=asc"))).body.data.items)).toEqual(["ITOL-100", "ITOL-003", "ITOL-001", "ITOL-002"]);
    });

    test("pages walk the list without a gap or a duplicate", async () => {
        const one = await page(own("take=2&page=1"));
        const two = await page(own("take=2&page=2"));
        expect(codes(one.body.data.items)).toEqual(["ITOL-001", "ITOL-002"]);
        expect(codes(two.body.data.items)).toEqual(["ITOL-003", "ITOL-100"]);
        expect(two.body.data).toMatchObject({ total: 4, page: 2, take: 2 });
    });

    test("an offset past the total returns no items and the matching total", async () => {
        const res = await page(own("take=2&page=50"));
        expect(res.status).toBe(200);
        expect(res.body.data).toMatchObject({ items: [], total: 4, page: 50, take: 2 });
    });

    test("suppliers: live warehouses only, priority then name then slug; an outlet with none has an empty list (AC18, AC19)", async () => {
        const res = await page(own("sortBy=code&sortOrder=asc"));
        const byCode = new Map(res.body.data.items.map((item) => [item.code, item]));
        expect(byCode.get("ITOL-001")?.suppliers).toEqual([
            { slug: `${PREFIX}wh-zeta`, name: "Gudang Zeta", priority: 1 },
            { slug: `${PREFIX}wh-alfa`, name: "Gudang Alfa", priority: 2 },
            { slug: `${PREFIX}wh-beta`, name: "Gudang Beta", priority: 2 },
        ]);
        expect(byCode.get("ITOL-002")?.suppliers).toEqual([]);
    });

    test("suppliers are capped at 100 per outlet (AB6)", async () => {
        const res = await page("search=ITOL-100");
        expect(res.body.data.items[0]?.suppliers).toHaveLength(SUPPLIER_CAP);
        expect(res.body.data.items[0]?.suppliers[0]).toMatchObject({ name: "ITOL Bulk 000" });
        expect(ResponseIntegrationOutletPageSchema.safeParse(res.body.data).success).toBe(true);
    });

    test("the row fields are the contract values", async () => {
        const res = await page("search=ITOL-001");
        expect(res.body.data.items[0]).toMatchObject({ slug: `${PREFIX}out-001`, code: "ITOL-001", name: "ITOL Plaza Alfa", type: "RETAIL", phone: "021555" });
        expect((await page("search=ITOL-002")).body.data.items[0]?.phone).toBeNull();
    });

    test("count and rows run in one RepeatableRead transaction", async () => {
        // spyOn(prisma, "$transaction") does not intercept the PrismaClient 7 proxy; replace the property in this test only.
        const original = prisma.$transaction.bind(prisma);
        const seen: unknown[] = [];
        prisma.$transaction = ((...args: unknown[]) => {
            seen.push(args[1]);
            return (original as (...a: unknown[]) => unknown)(...args);
        }) as typeof prisma.$transaction;
        try {
            const result = await outletService.page({ page: 1, take: 25, search: "ITOL", sortBy: "updated_at", sortOrder: "desc" });
            expect(result.total).toBe(4);
            expect(seen).toHaveLength(1);
            expect(seen[0]).toMatchObject({ isolationLevel: "RepeatableRead" });
        } finally {
            prisma.$transaction = original as typeof prisma.$transaction;
        }
    });

    test("the service returns no items and the total for an offset past the total", async () => {
        const result = await outletService.page({ page: 50, take: 2, search: "ITOL", sortBy: "code", sortOrder: "asc" });
        expect(result).toMatchObject({ items: [], total: 4, page: 50, take: 2 });
    });
});

describe("GET /outlets/:code", () => {
    test("returns the outlet with its live suppliers in order (AC18)", async () => {
        const res = await detail("ITOL-001");
        expect(res.status).toBe(200);
        expect(ResponseIntegrationOutletDetailSchema.safeParse(res.body.data).success).toBe(true);
        expect(res.body.data).toMatchObject({
            slug: `${PREFIX}out-001`, code: "ITOL-001", name: "ITOL Plaza Alfa", type: "RETAIL", phone: "021555",
            address: "Jl. Sudirman 1", latitude: -6.2, longitude: 106.816667,
        });
        expect(res.body.data.suppliers).toEqual([
            { slug: `${PREFIX}wh-zeta`, name: "Gudang Zeta", priority: 1 },
            { slug: `${PREFIX}wh-alfa`, name: "Gudang Alfa", priority: 2 },
            { slug: `${PREFIX}wh-beta`, name: "Gudang Beta", priority: 2 },
        ]);
    });

    test("an outlet without suppliers has an empty list, and null optional fields (AC19)", async () => {
        const res = await detail("ITOL-002");
        expect(res.status).toBe(200);
        expect(res.body.data.suppliers).toEqual([]);
        expect(res.body.data).toMatchObject({ phone: null, address: null, latitude: null, longitude: null });
    });

    test("suppliers are capped at 100 (AB6)", async () => {
        const res = await detail("ITOL-100");
        expect(res.body.data.suppliers).toHaveLength(SUPPLIER_CAP);
        expect(ResponseIntegrationOutletDetailSchema.safeParse(res.body.data).success).toBe(true);
    });

    test("no id, updated_by, or deleted_at in the body, at any depth", async () => {
        const text = JSON.stringify((await detail("ITOL-001")).body);
        expect(text).not.toMatch(/"(id|updated_by|deleted_at|outlet_id|warehouse_id)"/);
        expect(text).not.toContain("secret@test.local");
    });

    test("a soft-deleted code is 404 NOT_FOUND with the outlet text (AC17)", async () => {
        const res = await request("/ITOL-009");
        expect(res.status).toBe(404);
        expect(await res.json()).toMatchObject({ success: false, code: "NOT_FOUND", message: "Outlet tidak ditemukan" });
    });

    test("the code is case-sensitive: itol-001 for the active ITOL-001 is 404 (AC17)", async () => {
        const res = await request("/itol-001");
        expect(res.status).toBe(404);
        expect(await res.json()).toMatchObject({ success: false, code: "NOT_FOUND", message: "Outlet tidak ditemukan" });
    });

    test("an unknown code is 404", async () => {
        expect((await request("/ITOL-404")).status).toBe(404);
    });

    for (const code of ["x".repeat(51), "%20", "A%00B", "%20ITOL-001%20", "ITOL%20001", "A%09B", "A%0AB"]) {
        test(`an invalid code "${code.slice(0, 20)}" is 422 VALIDATION_ERROR`, async () => {
            const res = await request(`/${code}`);
            expect(res.status).toBe(422);
            expect(await res.json()).toMatchObject({ code: "VALIDATION_ERROR" });
        });
    }

    test("the service returns the outlet with its suppliers", async () => {
        const result = await outletService.detail("ITOL-001");
        expect(result.suppliers).toHaveLength(3);
    });
});
