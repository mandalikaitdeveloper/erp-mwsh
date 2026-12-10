import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { z } from "zod";
import { TEST_STAFF_ID } from "../../setup.js";
import { ensureSystemWarehouse } from "../../fixtures/system-warehouse.js";

// T30: the removed shared schema of the old lookup. T31 replaces this file with the destination-warehouses test.
const ResponsePurchaseTrackingQcWarehouseListSchema = z.array(z.object({ slug: z.string(), name: z.string() }));

// bun test --serial src/test/purchase/tracking/tracking.qc-warehouses.test.ts
// GET /api/app/purchase/tracking/qc-warehouses: receipt-flow BR17, AC22 (lists active QC_INCOMING, no Warehouse key)
// and AC23 (403 without purchase:tracking:write or without qc:incoming:create).
const ENDPOINT = "/api/app/purchase/tracking/qc-warehouses";
const PREFIX = "tqcw-";
const P = PERMISSIONS.purchase;
const QC_CREATE = PERMISSIONS.qc.incomingCreate;

const token = (perms: string[]) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });
const get = (t?: string) => app.request(ENDPOINT,t ? { headers: { Authorization: `Bearer ${t}` } } : {});

const tokens = { both: "", trackingOnly: "", qcOnly: "", none: "" };

beforeAll(async () => {
    // No Warehouse key in any token (AC22).
    tokens.both = await token([P.trackingWrite, QC_CREATE]);
    tokens.trackingOnly = await token([P.trackingWrite]);
    tokens.qcOnly = await token([QC_CREATE]);
    tokens.none = await token([]);
});

const cleanup = async () => {
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX } } });
};
beforeEach(cleanup);
afterEach(cleanup);

const seed = (name: string, over: { stock_role?: "QC_INCOMING" | "STANDARD"; deleted?: boolean } = {}) =>
    prisma.warehouse.create({
        data: {
            slug: `${PREFIX}${name.toLowerCase().replaceAll(" ", "-")}`,
            name: `${PREFIX}${name}`,
            type: ["RAW_MATERIAL"],
            stock_role: over.stock_role ?? "QC_INCOMING",
            deleted_at: over.deleted ? new Date() : null,
            updated_by: "qc-warehouses-fixture@test.local",
        },
        select: { slug: true },
    });

describe("GET /qc-warehouses: 401 and 403", () => {
    test("401 without a token", async () => {
        expect((await get()).status).toBe(401);
    });

    test("403 without purchase:tracking:write", async () => {
        expect((await get(tokens.qcOnly)).status).toBe(403);
        expect((await get(tokens.none)).status).toBe(403);
    });

    test("403 without qc:incoming:create (AC23)", async () => {
        expect((await get(tokens.trackingOnly)).status).toBe(403);
    });
});

describe("GET /qc-warehouses: 200 (AC22)", () => {
    test("lists only active QC_INCOMING Warehouses for a token with both keys and no Warehouse key", async () => {
        const [b, a] = [await seed("B gudang"), await seed("A gudang")];
        await seed("Standard", { stock_role: "STANDARD" });
        await seed("Dihapus", { deleted: true });
        const inTransit = await ensureSystemWarehouse();

        const response = await get(tokens.both);

        expect(response.status).toBe(200);
        const data = ResponsePurchaseTrackingQcWarehouseListSchema.parse((await response.json() as { data: unknown }).data);
        const mine = data.filter((option) => option.slug.startsWith(PREFIX));
        // Ordered by name, slug and name only.
        expect(mine).toEqual([
            { slug: a.slug, name: `${PREFIX}A gudang` },
            { slug: b.slug, name: `${PREFIX}B gudang` },
        ]);
        expect(data.map((option) => option.slug)).not.toContain(inTransit.slug);
        for (const option of data) expect(Object.keys(option).sort()).toEqual(["name", "slug"]);
    });

    test("caps the list at 100 rows, sorted by name", async () => {
        const names = Array.from({ length: 101 }, (_, index) => `${PREFIX}${String(index).padStart(3, "0")}`);
        await prisma.warehouse.createMany({
            data: names.map((name) => ({
                slug: name,
                name,
                type: ["RAW_MATERIAL" as const],
                stock_role: "QC_INCOMING" as const,
                updated_by: "qc-warehouses-fixture@test.local",
            })),
        });

        const response = await get(tokens.both);

        expect(response.status).toBe(200);
        const data = ResponsePurchaseTrackingQcWarehouseListSchema.parse((await response.json() as { data: unknown }).data);
        expect(data).toHaveLength(100);
        const mine = data.map((option) => option.name).filter((name) => name.startsWith(PREFIX));
        expect(mine).toEqual([...mine].sort());
    });

    test("answers an empty array when no QC Warehouse is active", async () => {
        await seed("Dihapus", { deleted: true });

        const response = await get(tokens.both);

        expect(response.status).toBe(200);
        const data = ResponsePurchaseTrackingQcWarehouseListSchema.parse((await response.json() as { data: unknown }).data);
        expect(data.filter((option) => option.slug.startsWith(PREFIX))).toEqual([]);
    });
});
