import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { TEST_SUPERADMIN_ID } from "../setup.js";

// BR8, AC15 (stock-module-refactor T9): the legacy tab endpoint GET /api/app/warehouse/:slug/stock is removed.
// An existing Warehouse is needed: the legacy handler answered 404 for an unknown slug, which would hide a mounted route.
// T13 moves the item stock to /warehouse/stock and puts the tab on /:slug/stock: that task replaces this test.
const SLUG = "wlst-removed-tab";

const cleanup = () => prisma.warehouse.deleteMany({ where: { slug: SLUG } });

beforeAll(async () => {
    await cleanup();
    await prisma.warehouse.create({ data: { slug: SLUG, name: "WLST Removed Tab", type: ["FINISH_GOODS"], updated_by: "t@test.local" } });
});

afterAll(cleanup);

describe("LEGACY-STOCK-TAB-REMOVED GET /api/app/warehouse/:slug/stock", () => {
    test("answers 404 for a superadmin on an existing Warehouse, so no legacy handler is mounted", async () => {
        const token = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", email: "superadmin@test.local", perms: [], is_system: true });

        const res = await app.request(`/api/app/warehouse/${SLUG}/stock?period_month=2026-11`, { headers: { Authorization: `Bearer ${token}` } });

        expect(res.status).toBe(404);
    });
});
