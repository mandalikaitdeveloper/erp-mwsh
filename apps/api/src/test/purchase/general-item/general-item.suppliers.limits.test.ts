import { describe, test, expect, beforeAll, afterEach } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { cleanupGeneralFixtures, seedGeneral, seedSupplier } from "./general-item.fixture.js";

/*
 * Security review S06, S12: every number of a supplier row has a range that fits its column, so an
 * oversized value answers 422 with no state change, not a database overflow (500).
 */

const BASE = "/api/app/purchase/general-items";
let writer: string;

beforeAll(async () => {
    writer = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", is_system: false, email: "staff@test.local",
        perms: ["inventory:item:read", "inventory:item:write", "supplier:read"],
    });
    await cleanupGeneralFixtures();
});

afterEach(async () => {
    await cleanupGeneralFixtures();
});

const put = (slug: string, row: Record<string, unknown>) => app.request(`${BASE}/${slug}/suppliers`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${writer}`, "content-type": "application/json" },
    body: JSON.stringify({ suppliers: [row] }),
});

describe("PUT /purchase/general-items/:slug/suppliers numeric ranges (S06, S12)", () => {
    test.each([
        ["lead_time above Int4", { lead_time: 3_000_000_000 }],
        ["min_buy above Decimal(18,2)", { min_buy: 1e17 }],
        ["supplier_slug over 255 characters", { supplier_slug: "s".repeat(300) }],
    ])("%s → 422 and no link", async (_name, extra) => {
        const item = await seedGeneral("LIMIT");
        const supplier = await seedSupplier(false);
        const res = await put(item.slug, { supplier_slug: supplier.slug, unit_price: 100, currency: "IDR", ...extra });
        expect(res.status).toBe(422);
        expect(await prisma.supplierMaterial.count({ where: { raw_material_id: item.id } })).toBe(0);
    });
});
