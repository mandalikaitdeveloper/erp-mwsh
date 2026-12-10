import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import {
    updateManualRmForecast,
    updateSafetyRatioRm,
    upsertSafetyPercentageRm,
    upsertTotalNeedHorizonRm,
} from "../../../modules/application/forecast/rm/internal/rm-forecast.mutation.shared.js";
import {
    resetPlanningOverride,
    savePlanningOverride,
    setPlanningHorizon,
    setPlanningVisibility,
} from "../../../modules/application/forecast/rm/internal/rm-planning.mutation.shared.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "./forecast-setting.snapshot.js";

// BE-SEC-04, BR11: while FG Forecast is active, an Others RM outside every BOM-eligible recipe is not in Forecast RM.
// Each write answers the same 404 as the detail read and changes no row. Inactive mode is unchanged.
// S3b-2 T11 (L234): the "old RM writes (S3b-2)" block is gone. Its three writers (manual update, safety ratio, safety
// percentage) now take `item_id` and run in the item block below, with the same two rules: the excluded Others item answers
// 404 and changes no row while active, and the same write works while inactive.
const ACTOR = "rm-write-eligibility@test.local";
const PERIOD = { month: 12, year: 2026 };

// The settings singleton outlives this file. Save it before the tests and restore it after them.
let forecastSettingBefore: ForecastSettingSnapshot | undefined;
beforeAll(async () => { forecastSettingBefore = await snapshotForecastSetting(); });
afterAll(async () => {
    if (forecastSettingBefore !== undefined) await restoreForecastSetting(forecastSettingBefore);
});

const setFgForecastActive = (active: boolean) => prisma.forecastSetting.upsert({
    where: { id: 1 },
    create: { id: 1, fg_forecast_active: active },
    update: { fg_forecast_active: active },
});

// Item writes (S3b-1, BR1, AB2): the same rule on Others RM items. The recipe is an ACTIVE FG item with a line.
const itemFixture = itemPlanningFixture("RMWEI-");
const ITEM_NOT_ELIGIBLE = "Item tidak ditemukan / tidak eligible forecast";

async function createOthersItem(suffix: string) {
    const item = await itemFixture.createRm({ sku: `RMWEI-${suffix}` });
    await prisma.item.update({ where: { id: item.id }, data: { is_others: true } });
    return item;
}

async function itemRowCount(itemId: string): Promise<number> {
    const counts = await Promise.all([
        prisma.rMForecast.count({ where: { item_id: itemId } }),
        prisma.rMSafetyStock.count({ where: { item_id: itemId } }),
        prisma.rawMaterialForecastParam.count({ where: { item_id: itemId } }),
        prisma.rMNeedOverride.count({ where: { item_id: itemId } }),
        prisma.rMPlanningVisibility.count({ where: { item_id: itemId } }),
    ]);
    return counts.reduce((sum, count) => sum + count, 0);
}

type ItemWrite = { name: string; run: (itemId: string) => Promise<unknown> };

const ITEM_WRITES: ItemWrite[] = [
    { name: "upsertTotalNeedHorizonRm", run: (id) => upsertTotalNeedHorizonRm(prisma, { item_id: id, total_need_horizon: 4 }, ACTOR) },
    { name: "updateManualRmForecast", run: (id) => updateManualRmForecast(prisma, { item_id: id, ...PERIOD, final_forecast: 150 }, ACTOR) },
    { name: "updateSafetyRatioRm", run: (id) => updateSafetyRatioRm(prisma, { item_id: id, ...PERIOD, add_ss_ratio: 5 }, ACTOR) },
    { name: "upsertSafetyPercentageRm", run: (id) => upsertSafetyPercentageRm(prisma, { item_id: id, safety_percentage: 7 }, ACTOR) },
    { name: "setPlanningHorizon", run: (id) => setPlanningHorizon(prisma, { item_ids: [id], total_need_horizon: 4 }, ACTOR) },
    { name: "savePlanningOverride", run: (id) => savePlanningOverride(prisma, { item_id: id, ...PERIOD, quantity: 5 }, ACTOR) },
    { name: "resetPlanningOverride", run: (id) => resetPlanningOverride(prisma, { item_id: id, ...PERIOD }, ACTOR) },
    { name: "setPlanningVisibility", run: (id) => setPlanningVisibility(prisma, { item_ids: [id], ...PERIOD, hidden: true }, ACTOR) },
];

describe("item writes skip an Others RM item outside every recipe while FG Forecast is active (BE-SEC-04)", () => {
    beforeEach(() => itemFixture.cleanup());
    afterEach(() => itemFixture.cleanup());

    for (const write of ITEM_WRITES) {
        test(`${write.name}: an excluded Others item answers 404 and changes no row while active`, async () => {
            await setFgForecastActive(true);
            const item = await createOthersItem(`ACT-${write.name}`);
            await prisma.rMNeedOverride.create({ data: { item_id: item.id, item_type: "RM", ...PERIOD, quantity: 9, created_by: ACTOR } });
            const before = await itemRowCount(item.id);

            await expect(write.run(item.id)).rejects.toMatchObject({ statusCode: 404, message: ITEM_NOT_ELIGIBLE });

            expect(await itemRowCount(item.id)).toBe(before);
            expect(Number((await prisma.rMNeedOverride.findFirstOrThrow({ where: { item_id: item.id } })).quantity)).toBe(9);
        });

        test(`${write.name}: the same write is unchanged while inactive`, async () => {
            await setFgForecastActive(false);
            const item = await createOthersItem(`OFF-${write.name}`);

            await expect(write.run(item.id)).resolves.toBeDefined();
        });
    }

    test("an Others item in an ACTIVE recipe stays writable while active", async () => {
        await setFgForecastActive(true);
        const item = await createOthersItem("RECIPE");
        const fg = await itemFixture.createFg({ sku: "RMWEI-FG" });
        await itemFixture.setRecipe(fg.id, [{ componentId: item.id, quantity: 1 }]);

        await setPlanningHorizon(prisma, { item_ids: [item.id], total_need_horizon: 4 }, ACTOR);

        expect((await prisma.rawMaterialForecastParam.findUniqueOrThrow({ where: { item_id: item.id } })).total_need_horizon).toBe(4);
    });

    test("a FG item of the recipe that is not ACTIVE does not make the Others item eligible", async () => {
        await setFgForecastActive(true);
        const item = await createOthersItem("INACTIVE-RECIPE");
        const fg = await itemFixture.createFg({ sku: "RMWEI-FG-OFF", status: "DISCONTINUE" });
        await itemFixture.setRecipe(fg.id, [{ componentId: item.id, quantity: 1 }]);

        await expect(setPlanningHorizon(prisma, { item_ids: [item.id], total_need_horizon: 4 }, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    });
});
