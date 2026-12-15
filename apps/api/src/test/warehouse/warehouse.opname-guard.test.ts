import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import * as warehouseService from "../../modules/application/warehouse/warehouse.service.js";
import { cleanupOpnames, createPlanRow } from "./stock-opname/fixtures.js";
import { TEST_SUPERADMIN_ID } from "../setup.js";
import { demoteQcWarehouse } from "../fixtures/qc-warehouse.js";

const WH = "wog-wh-";
const ACTOR = "wog@test.local";
const all = { all: true } as const;
const id = { wh: "" };

async function clean() {
    await cleanupOpnames(WH);
}

beforeAll(async () => {
    await clean();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH } } });
    id.wh = (await prisma.warehouse.create({ data: { slug: `${WH}a`, name: "WOG A", type: ["RAW_MATERIAL"] } })).id;
});

afterEach(async () => {
    await clean();
    await prisma.warehouse.update({ where: { id: id.wh }, data: { deleted_at: null, stock_role: "STANDARD" } });
});

afterAll(async () => {
    await clean();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH } } });
});

const plan = (status: "COUNTING" | "COUNTED" | "WAITING_APPROVAL" | "POSTED" | "CANCELLED") =>
    createPlanRow({ warehouseId: id.wh, pjId: TEST_SUPERADMIN_ID, status });

describe("Warehouse with an active stock opname (BR9, L5)", () => {
    for (const status of ["COUNTING", "COUNTED", "WAITING_APPROVAL"] as const) {
        test(`soft delete answers 409 while an opname is ${status}`, async () => {
            await plan(status);

            await expect(warehouseService.softDelete(`${WH}a`, ACTOR, all)).rejects.toMatchObject({ statusCode: 409, code: "WAREHOUSE_STOCK_OPNAME_ACTIVE" });
            expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: id.wh } })).deleted_at).toBeNull();
        });
    }

    test("a stock_role change answers 409 while an opname is active", async () => {
        await plan("COUNTING");

        await expect(warehouseService.update(`${WH}a`, { stock_role: "QC_INCOMING" }, ACTOR, all)).rejects.toMatchObject({ statusCode: 409, code: "WAREHOUSE_STOCK_OPNAME_ACTIVE" });
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: id.wh } })).stock_role).toBe("STANDARD");
        // A change that keeps the role is not blocked.
        await expect(warehouseService.update(`${WH}a`, { name: "WOG A2" }, ACTOR, all)).resolves.toMatchObject({ name: "WOG A2" });
    });

    test("soft delete and the role change pass once the opname is posted or cancelled", async () => {
        await plan("POSTED");
        await plan("CANCELLED");
        // This Warehouse takes the role, so a QC Warehouse of an earlier file of the run gives it up (BR35).
        await demoteQcWarehouse();

        await expect(warehouseService.update(`${WH}a`, { stock_role: "QC_INCOMING" }, ACTOR, all)).resolves.toMatchObject({ stock_role: "QC_INCOMING" });
        await expect(warehouseService.softDelete(`${WH}a`, ACTOR, all)).resolves.toEqual({ deleted: true });
    });
});
