import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { ResponsePurchaseTrackingDestinationWarehouseListSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { ensureSystemWarehouse } from "../../fixtures/system-warehouse.js";

// bun test --serial src/test/purchase/tracking/tracking.destination-warehouses.test.ts
// GET /api/app/purchase/tracking/destination-warehouses: Tandai Tiba destinations (part B, BR12, BR13, AC29, server part).
// The list holds active STANDARD warehouses of type RAW_MATERIAL (kind RM) or FINISH_GOODS (kind FG). It needs
// purchase:tracking:write and qc:incoming:create (401, 403). Replaces GET /purchase/tracking/qc-warehouses.
const ENDPOINT = "/api/app/purchase/tracking/destination-warehouses";
const PREFIX = "tdw-";
const P = PERMISSIONS.purchase;
const QC_CREATE = PERMISSIONS.qc.incomingCreate;

const token = (perms: string[]) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });
const get = (t?: string) => app.request(ENDPOINT, t ? { headers: { Authorization: `Bearer ${t}` } } : {});

const tokens = { both: "", trackingOnly: "", qcOnly: "", none: "" };

beforeAll(async () => {
    // No Warehouse key in any token (AC22 of receipt-flow, kept for the destination lookup).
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

const seed = (
    name: string,
    over: { type?: Array<"RAW_MATERIAL" | "FINISH_GOODS">; stock_role?: "QC_INCOMING" | "STANDARD" | "IN_TRANSIT"; deleted?: boolean } = {},
) =>
    prisma.warehouse.create({
        data: {
            slug: `${PREFIX}${name.toLowerCase().replaceAll(" ", "-")}`,
            name: `${PREFIX}${name}`,
            type: over.type ?? ["RAW_MATERIAL"],
            stock_role: over.stock_role ?? "STANDARD",
            deleted_at: over.deleted ? new Date() : null,
            updated_by: "destination-warehouses-fixture@test.local",
        },
        select: { slug: true, name: true },
    });

const mine = <T extends { slug: string }>(data: T[]): T[] => data.filter((option) => option.slug.startsWith(PREFIX));

describe("GET /destination-warehouses: 401 and 403", () => {
    test("401 without a token", async () => {
        expect((await get()).status).toBe(401);
    });

    test("403 without qc:incoming:create", async () => {
        expect((await get(tokens.trackingOnly)).status).toBe(403);
    });

    test("403 without purchase:tracking:write", async () => {
        expect((await get(tokens.qcOnly)).status).toBe(403);
        expect((await get(tokens.none)).status).toBe(403);
    });
});

describe("GET /destination-warehouses: 200 (AC29, server part)", () => {
    test("AC29: lists the active RM and FG STANDARD warehouses with their kind, and no QC, IN_TRANSIT or deleted warehouse", async () => {
        const rm = await seed("A gudang RM");
        const fg = await seed("B gudang FG", { type: ["FINISH_GOODS"] });
        await ensureQcWarehouse();
        await seed("Dihapus", { deleted: true });
        const inTransit = await ensureSystemWarehouse();

        const response = await get(tokens.both);

        expect(response.status).toBe(200);
        const data = ResponsePurchaseTrackingDestinationWarehouseListSchema.parse((await response.json() as { data: unknown }).data);
        expect(mine(data)).toEqual([
            { slug: rm.slug, name: `${PREFIX}A gudang RM`, kind: "RM" },
            { slug: fg.slug, name: `${PREFIX}B gudang FG`, kind: "FG" },
        ]);
        expect(data.map((option) => option.slug)).not.toContain(inTransit.slug);
        for (const option of data) expect(Object.keys(option).sort()).toEqual(["kind", "name", "slug"]);
    });

    test("AC29: a STANDARD warehouse with both types is listed as RM", async () => {
        const both = await seed("Dua tipe", { type: ["RAW_MATERIAL", "FINISH_GOODS"] });

        const data = ResponsePurchaseTrackingDestinationWarehouseListSchema.parse(
            (await (await get(tokens.both)).json() as { data: unknown }).data,
        );

        expect(mine(data)).toEqual([{ slug: both.slug, name: `${PREFIX}Dua tipe`, kind: "RM" }]);
    });

    test("AC29: caps the list at 100 rows, sorted by name", async () => {
        const names = Array.from({ length: 101 }, (_, index) => `${PREFIX}${String(index).padStart(3, "0")}`);
        await prisma.warehouse.createMany({
            data: names.map((name) => ({
                slug: name,
                name,
                type: ["RAW_MATERIAL" as const],
                stock_role: "STANDARD" as const,
                updated_by: "destination-warehouses-fixture@test.local",
            })),
        });

        const response = await get(tokens.both);

        expect(response.status).toBe(200);
        const data = ResponsePurchaseTrackingDestinationWarehouseListSchema.parse((await response.json() as { data: unknown }).data);
        expect(data).toHaveLength(100);
        const names100 = mine(data).map((option) => option.name);
        expect(names100).toEqual([...names100].sort());
    });

    test("AC29: answers an empty array when no destination warehouse is active", async () => {
        await seed("Dihapus", { deleted: true });
        await ensureQcWarehouse();

        const response = await get(tokens.both);

        expect(response.status).toBe(200);
        const data = ResponsePurchaseTrackingDestinationWarehouseListSchema.parse((await response.json() as { data: unknown }).data);
        expect(mine(data)).toEqual([]);
    });
});
