import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { approveWorkOrder, saveWorkOrder } from "../../../modules/application/forecast/rm/rm-forecast.service.js";

const RM_ID = "rm-work-order-race";
const RM_SLUG = "rm-work-order-race";
const ACTOR = "rm-work-order-race@test.local";

async function cleanup() {
    await prisma.rMWorkOrder.deleteMany({ where: { rm_id: RM_ID } });
    await prisma.rawMaterial.deleteMany({ where: { id: RM_ID } });
}

beforeEach(async () => {
    await cleanup();
    await prisma.rawMaterial.create({
        data: { id: RM_ID, slug: RM_SLUG, barcode: "RM-WO-RACE", name: "RM WO Race", is_others: false, updated_by: ACTOR },
    });
});
afterEach(cleanup);

describe("saveWorkOrder concurrency", () => {
    test("handles two concurrent creates without leaking a unique error", async () => {
        const results = await Promise.allSettled([
            saveWorkOrder({ rm_slug: RM_SLUG, month: 1, year: 2026, work_order_quantity: 10 }, ACTOR),
            saveWorkOrder({ rm_slug: RM_SLUG, month: 1, year: 2026, work_order_quantity: 20 }, ACTOR),
        ]);

        expect(results.every((result) => result.status === "fulfilled")).toBe(true);
        expect(await prisma.rMWorkOrder.count({ where: { rm_id: RM_ID, month: 1, year: 2026 } })).toBe(1);
    });

    test("cannot overwrite an approved row", async () => {
        await saveWorkOrder({ rm_slug: RM_SLUG, month: 1, year: 2026, work_order_quantity: 10 }, ACTOR);
        await approveWorkOrder({ rm_slug: RM_SLUG, month: 1, year: 2026 }, ACTOR);

        await expect(saveWorkOrder(
            { rm_slug: RM_SLUG, month: 1, year: 2026, work_order_quantity: 20 },
            ACTOR,
        )).rejects.toThrow("Workorder APPROVED harus direset sebelum diubah");

        const row = await prisma.rMWorkOrder.findUniqueOrThrow({
            where: { rm_id_month_year: { rm_id: RM_ID, month: 1, year: 2026 } },
        });
        expect(row.quantity.toNumber()).toBe(10);
        expect(row.status).toBe("APPROVED");
    });
});
