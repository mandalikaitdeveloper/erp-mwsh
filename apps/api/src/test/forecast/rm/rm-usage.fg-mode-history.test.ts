import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { getForecastRmDetail } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

// S12e (release BR24, AC41, AC47): with FG Forecast active, the RM Sales History and the recipe safety average show the BOM
// usage (FG item issuance × item recipe line), as the `main` source BOM_ONLY. They are display fields: the planned values
// still come from the BOM need and the stored FG safety, so they do not depend on the issuance.

const PREFIX = `S12EH${Date.now().toString(36).slice(-5)}`;
const fixture = itemPlanningFixture(PREFIX);
const NOV = { year: 2026, month: 11 };

beforeEach(async () => {
    await fixture.restoreSetting();
    await fixture.cleanup();
    await fixture.pinSetting();
});
afterEach(async () => {
    await fixture.restoreSetting();
    await fixture.cleanup();
});
afterAll(async () => {
    await fixture.restoreSetting();
    await fixture.cleanup();
});

/** AC41 data, plus the Others item of AC47. */
async function seed(): Promise<{ fg: string; goR: string; oth: string }> {
    const goR = await fixture.createRm({ sku: `${PREFIX}GOR` });
    const oth = await fixture.createRm({ sku: `${PREFIX}OTH` });
    await prisma.item.update({ where: { id: oth.id }, data: { is_others: true } });
    await fixture.setSafetyPercentage(oth.id, "RM", 50);
    const fg = await fixture.createFg({ sku: `${PREFIX}GOR30` });
    await fixture.setRecipe(fg.id, [{ componentId: goR.id, quantity: 0.3 }, { componentId: oth.id, quantity: 0.1 }]);
    await fixture.setForecast(fg.id, 12, 2026, { base: 200 });
    await fixture.addIssuance(fg.id, NOV, 60, { channel: "ON" });
    await fixture.addIssuance(fg.id, NOV, 40, { channel: "OFF" });
    return { fg: fg.id, goR: goR.id, oth: oth.id };
}

const november = (row: ResponseForecastRmDTO) => row.sales_history.find((entry) => entry.year === NOV.year && entry.month === NOV.month);
const planned = (row: ResponseForecastRmDTO) => ({
    total_need: row.total_need,
    safety_stock: row.safety_stock,
    effective_safety_stock: row.effective_safety_stock,
    net_stock: row.net_stock,
    available_stock: row.available_stock,
    recommendation_quantity: row.recommendation_quantity,
    monthly_needs: row.monthly_data.map((month) => month.final_forecast),
});

describe("S12e BR24: RM usage history in the FG mode", () => {
    test("AC41: the 2026-11 history is 30 (100 × 0.3) and the recipe safety average is 7.5 (30 / 4)", async () => {
        const { goR } = await seed();

        const detail = await getForecastRmDetail(prisma, goR, 12, 2026, 1);

        expect(november(detail)).toMatchObject({ actual_sales: 30 });
        expect(detail.recipe_safety_stock_avg).toBe(7.5);
    });

    test("AC47: deleting the issuance changes only the display fields; the planned values stay, also for an Others item", async () => {
        const { fg, goR, oth } = await seed();
        const beforeGor = await getForecastRmDetail(prisma, goR, 12, 2026, 1);
        const beforeOth = await getForecastRmDetail(prisma, oth, 12, 2026, 1);
        expect(november(beforeOth)).toMatchObject({ actual_sales: 10 });
        expect(beforeOth.recipe_safety_stock_avg).toBe(2.5);

        await prisma.itemIssuance.deleteMany({ where: { item_id: fg } });
        const afterGor = await getForecastRmDetail(prisma, goR, 12, 2026, 1);
        const afterOth = await getForecastRmDetail(prisma, oth, 12, 2026, 1);

        expect(november(afterGor)).toMatchObject({ actual_sales: 0 });
        expect(afterGor.recipe_safety_stock_avg).toBe(0);
        expect(afterOth.recipe_safety_stock_avg).toBe(0);
        expect(planned(afterGor)).toEqual(planned(beforeGor));
        expect(planned(afterOth)).toEqual(planned(beforeOth));
    });
});
