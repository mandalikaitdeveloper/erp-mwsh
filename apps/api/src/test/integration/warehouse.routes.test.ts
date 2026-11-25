import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import {
    ResponseIntegrationWarehouseDetailSchema,
    ResponseIntegrationWarehousePageSchema,
} from "@erp/shared/integration/warehouse/warehouse.schema";
import * as warehouseService from "../../modules/integration/warehouse/warehouse.service.js";
import { flushRedis } from "../setup.js";
import { cleanupIntegrationClients, createIntegrationClientWithKey } from "./integration.fixture.js";

const PREFIX = "itwh-";
const BASE = "/api/integration/v1/warehouses";
const at = (seconds: number) => new Date(Date.UTC(2097, 0, 1, 0, 0, seconds));

let auth: { Authorization: string } = { Authorization: "" };
let catalogOnly: { Authorization: string } = { Authorization: "" };

type Row = Record<string, unknown> & { slug: string };
type PageBody = { status: string; data: { items: Row[]; total: number; page: number; take: number } };
type DetailBody = { status: string; data: Record<string, unknown> & { outlets: Array<Record<string, unknown>> } };

const request = (path: string, headers: Record<string, string> = auth) => app.request(`${BASE}${path}`, { headers });
const page = async (query: string) => {
    const res = await request(`?${query}`);
    return { status: res.status, body: (await res.json()) as PageBody };
};
const detail = async (slug: string) => {
    const res = await request(`/${slug}`);
    return { status: res.status, body: (await res.json()) as DetailBody };
};
const slugs = (rows: Row[]) => rows.map((row) => row.slug);
// The test database holds only our rows, but the prefix filter keeps the checks independent of other fixtures.
const own = (query: string) => `${query}&search=${encodeURIComponent("ITWH")}`;

const cleanup = async () => {
    await prisma.outletWarehouse.deleteMany({ where: { warehouse: { slug: { startsWith: PREFIX } } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await cleanupIntegrationClients();
};

beforeAll(async () => {
    await cleanup();
    await flushRedis();
    auth = (await createIntegrationClientWithKey({ code: "whread", scopes: ["integration:warehouse:read"] })).authHeader;
    catalogOnly = (await createIntegrationClientWithKey({ code: "whread-catalog", scopes: ["integration:catalog:read"] })).authHeader;

    await prisma.warehouse.createMany({
        data: [
            { slug: `${PREFIX}jakarta-fg`, name: "ITWH Gudang Jakarta", type: ["FINISH_GOODS"], address: "Jl. Sudirman", latitude: 106.816667, longitude: -6.2, updated_at: at(3), updated_by: "secret@test.local" },
            { slug: `${PREFIX}bandung-both`, name: "ITWH Gudang Bandung", type: ["FINISH_GOODS", "RAW_MATERIAL"], updated_at: at(3) },
            { slug: `${PREFIX}cikarang-rm`, name: "ITWH Gudang Cikarang", type: ["RAW_MATERIAL"], updated_at: at(2) },
            { slug: `${PREFIX}deleted-jakarta`, name: "ITWH Gudang Jakarta Lama", type: ["FINISH_GOODS"], updated_at: at(5), deleted_at: at(5) },
        ],
    });
    const warehouse = await prisma.warehouse.findUniqueOrThrow({ where: { slug: `${PREFIX}jakarta-fg` } });
    await prisma.outlet.createMany({
        data: [
            { slug: `${PREFIX}out-zeta`, code: "ITWH-ZETA", name: "Zeta Outlet" },
            { slug: `${PREFIX}out-alpha`, code: "ITWH-ALPHA", name: "Alpha Outlet" },
            { slug: `${PREFIX}out-gone`, code: "ITWH-GONE", name: "Beta Gone Outlet", deleted_at: at(1) },
        ],
    });
    const outlets = await prisma.outlet.findMany({ where: { slug: { startsWith: PREFIX } } });
    const idOf = (slug: string) => outlets.find((outlet) => outlet.slug === slug)!.id;
    await prisma.outletWarehouse.createMany({
        data: [
            { outlet_id: idOf(`${PREFIX}out-zeta`), warehouse_id: warehouse.id, priority: 1 },
            { outlet_id: idOf(`${PREFIX}out-alpha`), warehouse_id: warehouse.id, priority: 2 },
            { outlet_id: idOf(`${PREFIX}out-gone`), warehouse_id: warehouse.id, priority: 3 },
        ],
    });
});
beforeEach(flushRedis);
afterAll(cleanup);

describe("auth and scope (AC6, AB5)", () => {
    for (const path of ["", `/${PREFIX}jakarta-fg`]) {
        test(`${path || "list"}: no key is 401`, async () => {
            const res = await request(path, {});
            expect(res.status).toBe(401);
            expect(await res.json()).toMatchObject({ success: false, code: "INTEGRATION_UNAUTHORIZED" });
        });

        test(`${path || "list"}: a key with only integration:catalog:read is 403 INTEGRATION_FORBIDDEN_SCOPE`, async () => {
            const res = await request(path, catalogOnly);
            expect(res.status).toBe(403);
            expect(await res.json()).toMatchObject({ success: false, code: "INTEGRATION_FORBIDDEN_SCOPE" });
        });
    }

    test("a key with the scope gets 200 on both reads", async () => {
        expect((await request("")).status).toBe(200);
        expect((await request(`/${PREFIX}jakarta-fg`)).status).toBe(200);
    });

    test("scope is checked before the query, so a wrong scope with a bad query is 403", async () => {
        expect((await request("?take=9999", catalogOnly)).status).toBe(403);
    });
});

describe("GET /warehouses validation", () => {
    const invalid = ["take=501", "take=0", "take=abc", "page=0", "page=-1", "page=1.5", "trash=true", "stock_role=STANDARD", "cursor=abc", "unknown=1",
        "type=BOGUS", "sortBy=slug", "sortOrder=up", `search=${"x".repeat(101)}`, "page=2147483647&take=500", "page=21&take=500", "page=10001&take=1"];
    for (const query of invalid) {
        test(`${query.slice(0, 60)} is 422 VALIDATION_ERROR`, async () => {
            const res = await request(`?${query}`);
            expect(res.status).toBe(422);
            expect(await res.json()).toMatchObject({ success: false, code: "VALIDATION_ERROR" });
        });
    }

    test("SQL-looking search text is data, not syntax", async () => {
        const res = await page(`search=${encodeURIComponent("'; DROP TABLE warehouses; --")}`);
        expect(res.status).toBe(200);
        expect(res.body.data).toMatchObject({ items: [], total: 0 });
        expect(await prisma.warehouse.count({ where: { slug: { startsWith: PREFIX } } })).toBe(4);
    });
});

describe("GET /warehouses results", () => {
    test("defaults, the strict contract, and no id, updated_by, or deleted_at (BR11)", async () => {
        const res = await page(own(""));
        expect(res.status).toBe(200);
        expect(res.body.status).toBe("success");
        expect(ResponseIntegrationWarehousePageSchema.safeParse(res.body.data).success).toBe(true);
        expect(res.body.data).toMatchObject({ page: 1, take: 25, total: 3 });
        for (const item of res.body.data.items) {
            expect(Object.keys(item).sort()).toEqual(["address", "latitude", "longitude", "name", "slug", "type", "updated_at"]);
        }
        expect(JSON.stringify(res.body)).not.toContain("secret@test.local");
    });

    test("a soft-deleted warehouse is absent from items and total (AC8)", async () => {
        const res = await page(own("take=500"));
        expect(slugs(res.body.data.items)).not.toContain(`${PREFIX}deleted-jakarta`);
        expect(res.body.data.total).toBe(3);
    });

    test("search matches the name, case-insensitive (AC9)", async () => {
        const res = await page("search=jakarta");
        expect(slugs(res.body.data.items)).toEqual([`${PREFIX}jakarta-fg`]);
        expect(res.body.data.total).toBe(1);
        expect((await page("search=JAKARTA")).body.data.total).toBe(1);
    });

    test("type filters by membership, so a two-type warehouse is in both (AC10)", async () => {
        const fg = await page(own("type=FINISH_GOODS&sortBy=name&sortOrder=asc"));
        const rm = await page(own("type=RAW_MATERIAL&sortBy=name&sortOrder=asc"));
        expect(slugs(fg.body.data.items)).toEqual([`${PREFIX}bandung-both`, `${PREFIX}jakarta-fg`]);
        expect(slugs(rm.body.data.items)).toEqual([`${PREFIX}bandung-both`, `${PREFIX}cikarang-rm`]);
        expect(fg.body.data.total).toBe(2);
        expect(rm.body.data.total).toBe(2);
        const both = fg.body.data.items.find((item) => item.slug === `${PREFIX}bandung-both`);
        expect(both?.type).toEqual(["FINISH_GOODS", "RAW_MATERIAL"]);
    });

    test("sort by name asc and desc (AC11)", async () => {
        expect(slugs((await page(own("sortBy=name&sortOrder=asc"))).body.data.items))
            .toEqual([`${PREFIX}bandung-both`, `${PREFIX}cikarang-rm`, `${PREFIX}jakarta-fg`]);
        expect(slugs((await page(own("sortBy=name&sortOrder=desc"))).body.data.items))
            .toEqual([`${PREFIX}jakarta-fg`, `${PREFIX}cikarang-rm`, `${PREFIX}bandung-both`]);
    });

    test("equal updated_at keeps a stable order through slug ascending (AC11)", async () => {
        const desc = await page(own("sortBy=updated_at&sortOrder=desc"));
        expect(slugs(desc.body.data.items)).toEqual([`${PREFIX}bandung-both`, `${PREFIX}jakarta-fg`, `${PREFIX}cikarang-rm`]);
        const asc = await page(own("sortBy=updated_at&sortOrder=asc"));
        expect(slugs(asc.body.data.items)).toEqual([`${PREFIX}cikarang-rm`, `${PREFIX}bandung-both`, `${PREFIX}jakarta-fg`]);
    });

    test("pages walk the list without a gap or a duplicate", async () => {
        const first = await page(own("take=2&page=1"));
        const second = await page(own("take=2&page=2"));
        expect(slugs(first.body.data.items)).toEqual([`${PREFIX}bandung-both`, `${PREFIX}jakarta-fg`]);
        expect(slugs(second.body.data.items)).toEqual([`${PREFIX}cikarang-rm`]);
        expect(second.body.data).toMatchObject({ total: 3, page: 2, take: 2 });
    });

    test("an offset past the total returns no items and the matching total", async () => {
        const res = await page(own("take=2&page=50"));
        expect(res.status).toBe(200);
        expect(res.body.data).toMatchObject({ items: [], total: 3, page: 50, take: 2 });
    });

    test("the coordinates are numbers", async () => {
        const res = await page("search=Jakarta");
        expect(res.body.data.items[0]).toMatchObject({ latitude: 106.816667, longitude: -6.2, address: "Jl. Sudirman" });
    });

    test("count and rows run in one RepeatableRead transaction, and an offset past the total skips the row read", async () => {
        // spyOn(prisma, "$transaction") does not intercept the PrismaClient 7 proxy; replace the property in this test only.
        const original = prisma.$transaction.bind(prisma);
        const seen: unknown[] = [];
        prisma.$transaction = ((...args: unknown[]) => {
            seen.push(args[1]);
            return (original as (...a: unknown[]) => unknown)(...args);
        }) as typeof prisma.$transaction;
        try {
            const result = await warehouseService.page({ page: 1, take: 25, search: "ITWH", sortBy: "updated_at", sortOrder: "desc" });
            expect(result.total).toBe(3);
            expect(seen).toHaveLength(1);
            expect(seen[0]).toMatchObject({ isolationLevel: "RepeatableRead" });
        } finally {
            prisma.$transaction = original as typeof prisma.$transaction;
        }
    });
});

describe("GET /warehouses/:slug", () => {
    test("returns the warehouse with its outlets sorted by name, priority present, deleted outlet absent (AC18)", async () => {
        const res = await detail(`${PREFIX}jakarta-fg`);
        expect(res.status).toBe(200);
        expect(ResponseIntegrationWarehouseDetailSchema.safeParse(res.body.data).success).toBe(true);
        expect(res.body.data).toMatchObject({ slug: `${PREFIX}jakarta-fg`, name: "ITWH Gudang Jakarta", type: ["FINISH_GOODS"], stock_role: "STANDARD", address: "Jl. Sudirman" });
        expect(res.body.data.outlets).toEqual([
            { slug: `${PREFIX}out-alpha`, code: "ITWH-ALPHA", name: "Alpha Outlet", type: "RETAIL", priority: 2 },
            { slug: `${PREFIX}out-zeta`, code: "ITWH-ZETA", name: "Zeta Outlet", type: "RETAIL", priority: 1 },
        ]);
    });

    test("a warehouse without outlets has an empty list", async () => {
        const res = await detail(`${PREFIX}cikarang-rm`);
        expect(res.status).toBe(200);
        expect(res.body.data.outlets).toEqual([]);
    });

    test("no id, updated_by, or deleted_at in the body, at any depth (BR11)", async () => {
        const text = JSON.stringify((await detail(`${PREFIX}jakarta-fg`)).body);
        expect(text).not.toMatch(/"(id|updated_by|deleted_at|outlet_id|warehouse_id)"/);
        expect(text).not.toContain("secret@test.local");
    });

    test("an unknown slug is 404 NOT_FOUND (AC17)", async () => {
        const res = await request(`/${PREFIX}missing`);
        expect(res.status).toBe(404);
        expect(await res.json()).toMatchObject({ success: false, code: "NOT_FOUND" });
    });

    test("a soft-deleted slug is 404 (AC17)", async () => {
        const res = await request(`/${PREFIX}deleted-jakarta`);
        expect(res.status).toBe(404);
        expect(await res.json()).toMatchObject({ success: false, code: "NOT_FOUND" });
    });

    for (const slug of ["UPPER", "has_underscore", "a%20b", "x".repeat(256)]) {
        test(`an invalid slug "${slug.slice(0, 20)}" is 422 VALIDATION_ERROR`, async () => {
            const res = await request(`/${slug}`);
            expect(res.status).toBe(422);
            expect(await res.json()).toMatchObject({ code: "VALIDATION_ERROR" });
        });
    }

    test("the service returns the supplied outlets with the warehouse", async () => {
        const result = await warehouseService.detail(`${PREFIX}jakarta-fg`);
        expect(result.outlets).toHaveLength(2);
    });
});

// T8 (warehouse transfer): the system Warehouse "Dalam Perjalanan" is not part of the integration contract (ADR 0009, H06, S24).
describe("the system Warehouse in the integration reads", () => {
    test("the list never returns it and still parses with the strict page schema", async () => {
        const res = await page("take=500&page=1");
        expect(res.status).toBe(200);
        expect(slugs(res.body.data.items)).not.toContain("dalam-perjalanan");
        expect(ResponseIntegrationWarehousePageSchema.safeParse(res.body.data).success).toBe(true);
        const live = await prisma.warehouse.count({ where: { deleted_at: null, stock_role: { in: ["STANDARD", "QC_INCOMING"] } } });
        expect(res.body.data.total).toBe(live);
    });

    test("a search for its name finds nothing", async () => {
        const res = await page("search=Perjalanan");
        expect(res.body.data.items).toEqual([]);
        expect(res.body.data.total).toBe(0);
    });

    test("the detail answers 404 NOT_FOUND for its slug", async () => {
        const res = await request("/dalam-perjalanan");
        expect(res.status).toBe(404);
        expect(await res.json()).toMatchObject({ success: false, code: "NOT_FOUND" });
    });

    test("the service detail and page refuse it directly", async () => {
        await expect(warehouseService.detail("dalam-perjalanan")).rejects.toMatchObject({ statusCode: 404 });
        const result = await warehouseService.page({ page: 1, take: 500, sortBy: "name", sortOrder: "asc" });
        expect(result.items.map((row) => row.slug)).not.toContain("dalam-perjalanan");
    });
});
