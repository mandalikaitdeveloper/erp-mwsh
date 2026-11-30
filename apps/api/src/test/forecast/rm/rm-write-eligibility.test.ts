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
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "./forecast-setting.snapshot.js";

// BE-SEC-04, BR11: while FG Forecast is active, an Others RM outside every BOM-eligible recipe is not in Forecast RM.
// Each RM-slug write answers the same 404 as the detail read and changes no row. Inactive mode is unchanged.
const ACTOR = "rm-write-eligibility@test.local";
const PREFIX = "RMWE-";
const PERIOD = { month: 12, year: 2026 };
const NOT_ELIGIBLE = "RM tidak ditemukan / tidak eligible forecast";

async function cleanup(): Promise<void> {
    const rmIds = (await prisma.rawMaterial.findMany({ where: { barcode: { startsWith: PREFIX } }, select: { id: true } })).map((row) => row.id);
    await prisma.fGRecipeItem.deleteMany({ where: { recipe: { fg: { code: { startsWith: PREFIX } } } } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.rMNeedOverride.deleteMany({ where: { rm_id: { in: rmIds } } });
    await prisma.rMPlanningVisibility.deleteMany({ where: { rm_id: { in: rmIds } } });
    await prisma.rMSafetyStock.deleteMany({ where: { rm_id: { in: rmIds } } });
    await prisma.rawMaterialForecastParam.deleteMany({ where: { rm_id: { in: rmIds } } });
    await prisma.rMForecast.deleteMany({ where: { rm_id: { in: rmIds } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: PREFIX } } });
}

// The settings singleton outlives this file. Save it before the tests and restore it after them.
let forecastSettingBefore: ForecastSettingSnapshot | undefined;
beforeAll(async () => { forecastSettingBefore = await snapshotForecastSetting(); });
afterAll(async () => {
    if (forecastSettingBefore !== undefined) await restoreForecastSetting(forecastSettingBefore);
});
beforeEach(cleanup);
afterEach(cleanup);

const setFgForecastActive = (active: boolean) => prisma.forecastSetting.upsert({
    where: { id: 1 },
    create: { id: 1, fg_forecast_active: active },
    update: { fg_forecast_active: active },
});

async function createOthersRm(suffix: string) {
    return prisma.rawMaterial.create({
        data: { barcode: `${PREFIX}${suffix}`, slug: `${PREFIX}${suffix}`.toLowerCase(), name: `RM ${suffix}`, is_others: true },
    });
}

// An override row, so a write that changes it is visible in the test.
async function seedOverride(rmId: string): Promise<void> {
    await prisma.rMNeedOverride.create({ data: { rm_id: rmId, ...PERIOD, quantity: 9, created_by: ACTOR } });
}

async function rowCount(rmId: string): Promise<number> {
    const counts = await Promise.all([
        prisma.rMForecast.count({ where: { rm_id: rmId } }),
        prisma.rMSafetyStock.count({ where: { rm_id: rmId } }),
        prisma.rawMaterialForecastParam.count({ where: { rm_id: rmId } }),
        prisma.rMNeedOverride.count({ where: { rm_id: rmId } }),
        prisma.rMPlanningVisibility.count({ where: { rm_id: rmId } }),
    ]);
    return counts.reduce((sum, count) => sum + count, 0);
}

type RmWrite = { name: string; run: (slug: string) => Promise<unknown> };

const WRITES: RmWrite[] = [
    { name: "updateManualRmForecast", run: (slug) => updateManualRmForecast(prisma, { rm_slug: slug, ...PERIOD, final_forecast: 150 }, ACTOR) },
    { name: "updateSafetyRatioRm", run: (slug) => updateSafetyRatioRm(prisma, { rm_slug: slug, ...PERIOD, add_ss_ratio: 5 }, ACTOR) },
    { name: "upsertTotalNeedHorizonRm", run: (slug) => upsertTotalNeedHorizonRm(prisma, { rm_slug: slug, total_need_horizon: 4 }, ACTOR) },
    { name: "upsertSafetyPercentageRm", run: (slug) => upsertSafetyPercentageRm(prisma, { rm_slug: slug, safety_percentage: 7 }, ACTOR) },
    { name: "setPlanningHorizon", run: (slug) => setPlanningHorizon(prisma, { rm_slugs: [slug], total_need_horizon: 4 }, ACTOR) },
    { name: "savePlanningOverride", run: (slug) => savePlanningOverride(prisma, { rm_slug: slug, ...PERIOD, quantity: 5 }, ACTOR) },
    { name: "resetPlanningOverride", run: (slug) => resetPlanningOverride(prisma, { rm_slug: slug, ...PERIOD }, ACTOR) },
    { name: "setPlanningVisibility", run: (slug) => setPlanningVisibility(prisma, { rm_slugs: [slug], ...PERIOD, hidden: true }, ACTOR) },
];

describe("RM forecast writes skip an Others RM outside every recipe while FG Forecast is active (BE-SEC-04)", () => {
    for (const write of WRITES) {
        test(`${write.name}: an excluded Others RM answers 404 and changes no row while active`, async () => {
            await setFgForecastActive(true);
            const rm = await createOthersRm(`ACT-${write.name}`);
            await seedOverride(rm.id);
            const before = await rowCount(rm.id);

            await expect(write.run(rm.slug)).rejects.toMatchObject({ statusCode: 404, message: NOT_ELIGIBLE });

            expect(await rowCount(rm.id)).toBe(before);
            expect(Number((await prisma.rMNeedOverride.findFirstOrThrow({ where: { rm_id: rm.id } })).quantity)).toBe(9);
        });

        test(`${write.name}: the same write is unchanged while inactive`, async () => {
            await setFgForecastActive(false);
            const rm = await createOthersRm(`OFF-${write.name}`);

            await expect(write.run(rm.slug)).resolves.toBeDefined();
        });
    }

    test("an Others RM in an ACTIVE recipe stays writable while active", async () => {
        await setFgForecastActive(true);
        const rm = await createOthersRm("RECIPE");
        const fg = await prisma.finishGood.create({
            data: { code: `${PREFIX}FG`, slug: `${PREFIX}fg`.toLowerCase(), name: "FG write eligibility", status: "ACTIVE", updated_by: ACTOR },
        });
        await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
        await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rm.id, quantity: 1 } });

        await setPlanningHorizon(prisma, { rm_slugs: [rm.slug], total_need_horizon: 4 }, ACTOR);

        expect((await prisma.rawMaterialForecastParam.findUniqueOrThrow({ where: { rm_id: rm.id } })).total_need_horizon).toBe(4);
    });
});
