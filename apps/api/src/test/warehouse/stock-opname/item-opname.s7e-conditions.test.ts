import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { QueryStockOpnameItemDTO } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import prisma from "../../../config/prisma.js";
import * as countService from "../../../modules/application/warehouse/stock-opname/count/count.service.js";
import * as planService from "../../../modules/application/warehouse/stock-opname/plan/plan.service.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import { cleanupItemStock, newItem, newWarehouse, postStock } from "../stock/stock.fixture.js";
import { cleanupOpnames, createItemOpnameRow, systemActor } from "./fixtures.js";

// S7e (BR73, AC140): an ITEM opname counts GOOD only. A Warehouse with GOOD, REJECT, and RETURN of one FG item lists
// that item once, with the GOOD system quantity. REJECT and RETURN add no line (Follow-up 6 of the plan).

const P = "s7ec-opn-";
const SBY = `${P}gfg-sby`;
const SKU = `${P}GOR-30`;
const all: WarehouseScope = { all: true };
const itemQuery = (): QueryStockOpnameItemDTO =>
    ({ page: 1, take: 100, sortOrder: "asc", uncounted_only: false, outside_only: false, extreme_only: false });

async function cleanup() {
    await cleanupOpnames(P);
    await cleanupItemStock(P);
}

beforeAll(cleanup);
afterAll(cleanup);

describe("ITEM opname with GOOD, REJECT, and RETURN of one FG item (S7e, BR73, AC140)", () => {
    test("the start and the count list hold one line with the GOOD system quantity only", async () => {
        const sby = await newWarehouse({ slug: SBY, name: "S7EC Opname Sidoarjo", types: ["FINISH_GOODS"] });
        const gor = await newItem("FG", SKU, `${P}Gor 30`);
        await postStock(sby, [{ itemId: gor, itemType: "FG", delta: 6 }]);
        await postStock(sby, [{ itemId: gor, itemType: "FG", condition: "REJECT", delta: 2 }]);
        await postStock(sby, [{ itemId: gor, itemType: "FG", condition: "RETURN", delta: 3 }]);
        const opname = await createItemOpnameRow({ warehouseId: sby, pjId: systemActor.id, status: "PLANNED", scheduledOn: "2026-11-20" });

        await countService.start(opname.slug, systemActor, all);

        const rows = await prisma.stockOpnameItem.findMany({
            where: { stock_opname_id: opname.id },
            select: { item_id: true, system_qty: true },
        });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ item_id: gor });
        expect(Number(rows[0]!.system_qty)).toBe(6);

        const page = await planService.listItems(opname.slug, itemQuery(), all);
        expect(page.total).toBe(1);
        expect(page.items.map((item) => item.sku)).toEqual([SKU]);
    });
});
