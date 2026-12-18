import { describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { updateManualRmForecast, updateSafetyRatioRm } from "../../modules/application/forecast/rm/internal/rm-forecast.mutation.shared.js";
import { ensureQcWarehouse } from "../fixtures/qc-warehouse.js";
import { itemPlanningFixture } from "./rm/fixtures/item-planning.fixture.js";

// ST-08: forecast and planning use GOOD on operational (non-QC) warehouses only.
// S3b-1 T13 removed the old RM list and detail reader test (BR3, L234): the item reader tests own the current stock and Open PO 0 (BR8, BR9).
// Fixture for October 2026: GOOD 50, HOLD 10, REJECT 5 on a STANDARD warehouse and GOOD 20 on a QC warehouse.
const ACTOR = "stock-availability.test@test.local";
const OCTOBER = new Date("2026-10-01T00:00:00.000Z");

describe("RM forecast and planning readers", () => {
    // S3b-2 T11 (L234): the old case ran on an RM row and subtracted the operational GOOD stock of the month (ST-08: GOOD 50
    // outside the QC warehouse, so need 200 - 50 = 150). On items the stock is the live GOOD total over every live Warehouse,
    // QC_INCOMING included; HOLD and REJECT do not count (README BR8, ID4). The same fixture gives 50 + 20 = 70, so need is 130.
    test("updateManualRmForecast and updateSafetyRatioRm subtract the live GOOD stock of the item (BR8)", async () => {
        const itemFixture = itemPlanningFixture("SCA-ITEM-");
        await itemFixture.cleanup();
        await itemFixture.pinSetting();
        try {
            const item = await itemFixture.createRm({ sku: "SCA-ITEM-RM" });
            await itemFixture.setStock(item.id, "RM", 50);
            await itemFixture.setStock(item.id, "RM", 10, "HOLD");
            await itemFixture.setStock(item.id, "RM", 5, "REJECT");
            const qc = await ensureQcWarehouse();
            await prisma.itemStockBalance.create({ data: { item_id: item.id, item_type: "RM", warehouse_id: qc.id, stock_condition: "GOOD", qty: 20 } });
            await prisma.rMForecast.create({
                data: { item_id: item.id, item_type: "RM", month: 10, year: 2026, base_forecast: 100, final_forecast: 100, forecast_for: OCTOBER, generated_in: OCTOBER, is_actionable: true, updated_by: ACTOR },
            });
            const october = () => prisma.rMForecast.findUniqueOrThrow({ where: { item_id_month_year: { item_id: item.id, month: 10, year: 2026 } } });

            await updateManualRmForecast(prisma, { item_id: item.id, month: 10, year: 2026, final_forecast: 200 }, ACTOR);
            expect(Number((await october()).need_produce)).toBe(130);

            await updateSafetyRatioRm(prisma, { item_id: item.id, month: 10, year: 2026, add_ss_ratio: 0 }, ACTOR);
            const after = await october();
            expect(Number(after.need_produce)).toBeCloseTo(Number(after.final_forecast) - 70, 2);
        } finally {
            await itemFixture.cleanup();
            await itemFixture.restoreSetting();
        }
    });
});
