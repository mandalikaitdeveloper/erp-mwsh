import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { TEST_SUPERADMIN_ID } from "../setup.js";

// BR2, BR3, BR19 (stock-module-refactor T13): the old item stock paths answer 404 and keep no alias.
// AC3: GET /warehouse/item-stock/fg. AC7: GET /warehouse/:slug/item-stock. The new tab path /:slug/stock answers 200.
// An existing Warehouse is needed: a 404 for an unknown slug would hide a mounted route.
const SLUG = "wosp-old-paths";

const cleanup = () => prisma.warehouse.deleteMany({ where: { slug: SLUG } });

const superToken = () =>
    encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", email: "superadmin@test.local", perms: [], is_system: true });

const get = async (path: string) => app.request(path, { headers: { Authorization: `Bearer ${await superToken()}` } });

beforeAll(async () => {
    await cleanup();
    await prisma.warehouse.create({ data: { slug: SLUG, name: "WOSP Old Paths", type: ["FINISH_GOODS"], updated_by: "t@test.local" } });
});

afterAll(cleanup);

describe("OLD-ITEM-STOCK-PATHS removed", () => {
    test("AC3: GET /api/app/warehouse/item-stock/fg answers 404", async () => {
        expect((await get("/api/app/warehouse/item-stock/fg?page=1&take=25")).status).toBe(404);
    });

    test("BR2: the old outlet prefix /warehouse/item-stock/outlet/sales-import/template answers 404", async () => {
        expect((await get("/api/app/warehouse/item-stock/outlet/sales-import/template")).status).toBe(404);
    });

    test("AC7: GET /api/app/warehouse/:slug/item-stock answers 404 on an existing Warehouse", async () => {
        expect((await get(`/api/app/warehouse/${SLUG}/item-stock`)).status).toBe(404);
    });

    test("BR3: GET /api/app/warehouse/:slug/stock answers 200 on the same Warehouse", async () => {
        expect((await get(`/api/app/warehouse/${SLUG}/stock`)).status).toBe(200);
    });

    test("AC2: GET /api/app/warehouse/stock/fg answers 200", async () => {
        expect((await get("/api/app/warehouse/stock/fg?page=1&take=25")).status).toBe(200);
    });
});

// AB2 (stock-module-refactor): the static mount /warehouse/stock has no root route, and the path never answers 200 with data.
// Both paths fall through to GET /:slug (key warehouse:read, scoped); the reserved slug "stock" has no Warehouse row (BR30).
describe("AB2: the bare /warehouse/stock paths", () => {
    const tokenWith = (perms: string[]) =>
        encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "staff", email: "staff@test.local", perms, is_system: false });
    const getWith = async (path: string, token?: string) =>
        app.request(path, token ? { headers: { Authorization: `Bearer ${token}` } } : {});

    for (const path of ["/api/app/warehouse/stock", "/api/app/warehouse/stock/unknown"]) {
        test(`GET ${path} answers 401 without a token`, async () => {
            expect((await getWith(path)).status).toBe(401);
        });

        test(`GET ${path} answers 404 for a superadmin and carries no data`, async () => {
            const res = await get(path);

            expect(res.status).toBe(404);
            expect((await res.json()).data ?? null).toBeNull();
        });
    }

    test("GET /api/app/warehouse/stock answers 403 for a token with only warehouse:stock:read", async () => {
        const res = await getWith("/api/app/warehouse/stock", await tokenWith(["warehouse:stock:read"]));

        expect(res.status).toBe(403);
    });
});
