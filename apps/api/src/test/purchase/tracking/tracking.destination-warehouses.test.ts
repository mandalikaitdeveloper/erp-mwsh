import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { ResponsePurchaseTrackingDestinationWarehouseListSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { setMainWarehouse } from "../../fixtures/main-warehouse.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { ensureSystemWarehouse } from "../../fixtures/system-warehouse.js";

// bun test --serial src/test/purchase/tracking/tracking.destination-warehouses.test.ts
// GET /api/app/purchase/tracking/destination-warehouses: Tandai Tiba destinations (BR12, BR13 reader part, AC46).
// The list holds the live main Warehouses only (main_kind set, at most two); kind comes from main_kind. It needs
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

// The list reads the main marks of the whole table, so each test starts with no holder.
const cleanup = async () => {
    await prisma.warehouse.updateMany({ where: { main_kind: { not: null } }, data: { main_kind: null } });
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
        select: { id: true, slug: true, name: true },
    });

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

describe("GET /destination-warehouses: 200 (AC46, BR13 reader part)", () => {
    test("AC46: lists the two main Warehouses only, with kind from main_kind (W1 main RM, F1 main FG, W2, F2, Q live)", async () => {
        const w1 = await seed("A gudang W1");
        const f1 = await seed("B gudang F1", { type: ["FINISH_GOODS"] });
        await seed("C gudang W2");
        await seed("D gudang F2", { type: ["FINISH_GOODS"] });
        await ensureQcWarehouse();
        await seed("Dihapus", { deleted: true });
        const inTransit = await ensureSystemWarehouse();
        await setMainWarehouse("RAW_MATERIAL", w1.id);
        await setMainWarehouse("FINISH_GOODS", f1.id);

        const response = await get(tokens.both);

        expect(response.status).toBe(200);
        const data = ResponsePurchaseTrackingDestinationWarehouseListSchema.parse((await response.json() as { data: unknown }).data);
        expect(data).toEqual([
            { slug: w1.slug, name: `${PREFIX}A gudang W1`, kind: "RM" },
            { slug: f1.slug, name: `${PREFIX}B gudang F1`, kind: "FG" },
        ]);
        expect(data.map((option) => option.slug)).not.toContain(inTransit.slug);
        for (const option of data) expect(Object.keys(option).sort()).toEqual(["kind", "name", "slug"]);
    });

    test("AC46: a holder with both types takes its kind from main_kind, not from its type list", async () => {
        const both = await seed("Dua tipe", { type: ["RAW_MATERIAL", "FINISH_GOODS"] });
        await setMainWarehouse("FINISH_GOODS", both.id);

        const data = ResponsePurchaseTrackingDestinationWarehouseListSchema.parse(
            (await (await get(tokens.both)).json() as { data: unknown }).data,
        );

        expect(data).toEqual([{ slug: both.slug, name: `${PREFIX}Dua tipe`, kind: "FG" }]);
    });

    test("AC46: one holder only (the RM mark) lists one option", async () => {
        const w1 = await seed("A gudang W1");
        await seed("B gudang W2");
        await setMainWarehouse("RAW_MATERIAL", w1.id);

        const data = ResponsePurchaseTrackingDestinationWarehouseListSchema.parse(
            (await (await get(tokens.both)).json() as { data: unknown }).data,
        );

        expect(data).toEqual([{ slug: w1.slug, name: `${PREFIX}A gudang W1`, kind: "RM" }]);
    });

    test("AC46: answers an empty array when no Warehouse holds a mark", async () => {
        await seed("A gudang W1");
        await seed("Dihapus", { deleted: true });
        await ensureQcWarehouse();

        const response = await get(tokens.both);

        expect(response.status).toBe(200);
        const data = ResponsePurchaseTrackingDestinationWarehouseListSchema.parse((await response.json() as { data: unknown }).data);
        expect(data).toEqual([]);
    });

    test("AC46: a trashed holder cannot exist (CHECK warehouses_main_kind_check)", async () => {
        const w1 = await seed("A gudang W1");
        await setMainWarehouse("RAW_MATERIAL", w1.id);

        await expect(
            (async () => {
                await prisma.warehouse.update({ where: { slug: w1.slug }, data: { deleted_at: new Date() } });
            })(),
        ).rejects.toThrow();
    });
});
