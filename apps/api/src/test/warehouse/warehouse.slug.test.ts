import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import * as warehouseService from "../../modules/application/warehouse/warehouse.service.js";

const ACTOR = "whslug@test.local";

async function clean() {
    await prisma.warehouse.deleteMany({ where: { slug: { in: ["stock-opname", "stock-opname-2", "stock-opname-3", "item-stock", "item-stock-2", "item-stock-3", "stock", "stock-2", "stock-3"] } } });
}

beforeEach(clean);
afterAll(clean);

describe("Warehouse slug generator", () => {
    test("treats the reserved slug item-stock as taken and goes on to item-stock-2 (api.md, Warehouse slugs)", async () => {
        const created = await warehouseService.create({ name: "Item Stock", type: ["FINISH_GOODS"], stock_role: "STANDARD" }, ACTOR);

        expect(created.slug).toBe("item-stock-2");
    });

    test("AC25: treats the reserved slug stock as taken and goes on to stock-2 (BR16)", async () => {
        const created = await warehouseService.create({ name: "Stock", type: ["FINISH_GOODS"], stock_role: "STANDARD" }, ACTOR);

        expect(created.slug).toBe("stock-2");
    });

    test("treats the reserved slug stock-opname as taken and goes on to stock-opname-2 (BR24)", async () => {
        const created = await warehouseService.create({ name: "Stock Opname", type: ["FINISH_GOODS"], stock_role: "STANDARD" }, ACTOR);

        expect(created.slug).toBe("stock-opname-2");
        expect(created.opname_tolerance_pct).toBe(0);
    });

    test("goes on past a taken numbered slug", async () => {
        await prisma.warehouse.create({ data: { slug: "stock-opname-2", name: "Stock Opname 2", type: ["FINISH_GOODS"] } });

        const created = await warehouseService.create({ name: "Stock Opname", type: ["FINISH_GOODS"], stock_role: "STANDARD" }, ACTOR);

        expect(created.slug).toBe("stock-opname-3");
    });
});
