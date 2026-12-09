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
