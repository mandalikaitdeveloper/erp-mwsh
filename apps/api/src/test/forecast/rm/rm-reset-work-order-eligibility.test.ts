import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import type { AuditActor } from "../../../lib/activity-logger.js";
import {
    bulkResetForecastRm,
    deleteForecastRmByPeriod,
    resetForecastRmByRm,
} from "../../../modules/application/forecast/rm/internal/rm-forecast.reset.shared.js";
import {
    approveWorkOrderWithClient,
    deleteCorrectionWithClient,
    saveCorrectionWithClient,
} from "../../../modules/application/forecast/rm/internal/rm-work-order.shared.js";
import { resetWorkOrder, saveWorkOrder } from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "./forecast-setting.snapshot.js";

// BE-SEC-04, BR11: while FG Forecast is active, an Others RM outside every BOM-eligible recipe is not in Forecast RM.
// A write for one RM slug answers 404 and changes no row. A bulk or period write skips that RM and reports it in
// skipped_count. Inactive mode is unchanged.
const ACTOR_EMAIL = "rm-reset-wo-eligibility@test.local";
const ACTOR: AuditActor = ACTOR_EMAIL;
const PREFIX = "RMRWE-";
const PERIOD = { month: 11, year: 2037 };
const NOT_ELIGIBLE = "RM tidak ditemukan / tidak eligible forecast";

async function cleanup(): Promise<void> {
    const rmIds = (await prisma.rawMaterial.findMany({ where: { barcode: { startsWith: PREFIX } }, select: { id: true } })).map((row) => row.id);
    await prisma.rMWorkOrderChange.deleteMany({ where: { rm_id: { in: rmIds } } });
    await prisma.rMRecommendationCorrection.deleteMany({ where: { rm_id: { in: rmIds } } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { in: rmIds } } });
    await prisma.rMSafetyStock.deleteMany({ where: { rm_id: { in: rmIds } } });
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

async function createRm(suffix: string, isOthers: boolean) {
    return prisma.rawMaterial.create({
        data: { barcode: `${PREFIX}${suffix}`, slug: `${PREFIX}${suffix}`.toLowerCase(), name: `RM ${suffix}`, is_others: isOthers },
    });
}

async function seedForecast(rmId: string): Promise<void> {
    await prisma.rMForecast.create({
        data: {
            rm_id: rmId, ...PERIOD, status: "DRAFT", base_forecast: 10, final_forecast: 10,
            forecast_for: new Date(Date.UTC(PERIOD.year, PERIOD.month - 1, 1)),
            generated_in: new Date(Date.UTC(PERIOD.year, PERIOD.month - 1, 1)),
        },
    });
    await prisma.rMSafetyStock.create({
        data: {
            rm_id: rmId, ...PERIOD, mean_absolute_error: 1, safety_stock_quantity: 3, safety_stock_ratio: 5, z_value_used: 1.65,
        },
    });
}

const forecastCount = (rmId: string) => prisma.rMForecast.count({ where: { rm_id: rmId } });

const seedWorkOrder = (rmId: string) => prisma.rMWorkOrder.create({
    data: { rm_id: rmId, ...PERIOD, quantity: 20, created_by: ACTOR_EMAIL },
});

describe("RM forecast reset skips an Others RM outside every recipe while FG Forecast is active (BE-SEC-04)", () => {
    test("resetForecastRmByRm: an excluded Others RM answers 404 and keeps its rows while active", async () => {
        await setFgForecastActive(true);
        const rm = await createRm("RESET-ACT", true);
        await seedForecast(rm.id);

        await expect(resetForecastRmByRm(prisma, rm.slug, PERIOD.month, PERIOD.year, ACTOR))
            .rejects.toMatchObject({ statusCode: 404, message: NOT_ELIGIBLE });

        expect(await forecastCount(rm.id)).toBe(1);
        expect(await prisma.rMSafetyStock.count({ where: { rm_id: rm.id } })).toBe(1);
    });

    test("resetForecastRmByRm: the same reset is unchanged while inactive", async () => {
        await setFgForecastActive(false);
        const rm = await createRm("RESET-OFF", true);
        await seedForecast(rm.id);

        const result = await resetForecastRmByRm(prisma, rm.slug, PERIOD.month, PERIOD.year, ACTOR);

        expect(result).toMatchObject({ forecast: 1, safety_stock: 1, skipped_count: 0 });
        expect(await forecastCount(rm.id)).toBe(0);
    });

    test("bulkResetForecastRm: skips the excluded Others RM, resets a regular RM, and counts the skip while active", async () => {
        await setFgForecastActive(true);
        const excluded = await createRm("BULK-ACT-OTH", true);
        const regular = await createRm("BULK-ACT-REG", false);
        await seedForecast(excluded.id);
        await seedForecast(regular.id);

        const result = await bulkResetForecastRm(prisma, [excluded.slug, regular.slug], PERIOD.month, PERIOD.year, ACTOR);

        expect(result).toMatchObject({ forecast: 1, safety_stock: 1, skipped_count: 1 });
        expect(await forecastCount(excluded.id)).toBe(1);
        expect(await prisma.rMSafetyStock.count({ where: { rm_id: excluded.id } })).toBe(1);
        expect(await forecastCount(regular.id)).toBe(0);
    });

    test("bulkResetForecastRm: the same bulk reset takes both RM while inactive", async () => {
        await setFgForecastActive(false);
        const other = await createRm("BULK-OFF-OTH", true);
        const regular = await createRm("BULK-OFF-REG", false);
        await seedForecast(other.id);
        await seedForecast(regular.id);

        const result = await bulkResetForecastRm(prisma, [other.slug, regular.slug], PERIOD.month, PERIOD.year, ACTOR);

        expect(result).toMatchObject({ forecast: 2, safety_stock: 2, skipped_count: 0 });
        expect(await forecastCount(other.id)).toBe(0);
    });

    test("deleteForecastRmByPeriod: skips the excluded Others RM and counts the skip while active", async () => {
        await setFgForecastActive(true);
        const excluded = await createRm("PERIOD-ACT-OTH", true);
        const regular = await createRm("PERIOD-ACT-REG", false);
        await seedForecast(excluded.id);
        await seedForecast(regular.id);

        const result = await deleteForecastRmByPeriod(prisma, PERIOD, ACTOR);

        expect(result).toMatchObject({ forecast: 1, safety_stock: 1, skipped_count: 1 });
        expect(await forecastCount(excluded.id)).toBe(1);
        expect(await forecastCount(regular.id)).toBe(0);
    });

    test("deleteForecastRmByPeriod: the same period delete takes both RM while inactive", async () => {
        await setFgForecastActive(false);
        const other = await createRm("PERIOD-OFF-OTH", true);
        const regular = await createRm("PERIOD-OFF-REG", false);
        await seedForecast(other.id);
        await seedForecast(regular.id);

        const result = await deleteForecastRmByPeriod(prisma, PERIOD, ACTOR);

        expect(result).toMatchObject({ forecast: 2, safety_stock: 2, skipped_count: 0 });
        expect(await forecastCount(other.id)).toBe(0);
    });
});

type WorkOrderWrite = {
    name: string;
    // Seeds the rows the write needs.
    seed: (rmId: string) => Promise<void>;
    run: (rm: { id: string; slug: string }) => Promise<unknown>;
    // The rows the write would change; they must stay the same on a rejected write.
    snapshot: (rmId: string) => Promise<unknown>;
};

const workOrderSnapshot = async (rmId: string) => ({
    orders: await prisma.rMWorkOrder.findMany({ where: { rm_id: rmId }, orderBy: { id: "asc" } }),
    corrections: await prisma.rMRecommendationCorrection.findMany({ where: { rm_id: rmId }, orderBy: { id: "asc" } }),
    changes: await prisma.rMWorkOrderChange.count({ where: { rm_id: rmId } }),
});

const WORK_ORDER_WRITES: WorkOrderWrite[] = [
    {
        name: "saveWorkOrder",
        seed: async () => undefined,
        run: (rm) => saveWorkOrder({ rm_slug: rm.slug, ...PERIOD, work_order_quantity: 15, expected_work_order_id: null, expected_version: 0 }, ACTOR_EMAIL),
        snapshot: workOrderSnapshot,
    },
    {
        name: "resetWorkOrder",
        seed: async (rmId) => { await seedWorkOrder(rmId); },
        run: async (rm) => {
            const order = await prisma.rMWorkOrder.findFirstOrThrow({ where: { rm_id: rm.id } });
            return resetWorkOrder(rm.slug, PERIOD.month, PERIOD.year, order.id, order.version, ACTOR_EMAIL);
        },
        snapshot: workOrderSnapshot,
    },
    {
        name: "approveWorkOrderWithClient",
        seed: async (rmId) => { await seedWorkOrder(rmId); },
        run: async (rm) => {
            const order = await prisma.rMWorkOrder.findFirstOrThrow({ where: { rm_id: rm.id } });
            return prisma.$transaction((tx) => approveWorkOrderWithClient(
                tx, { id: rm.id }, { ...PERIOD, work_order_id: order.id, expected_version: order.version }, ACTOR_EMAIL, null,
            ));
        },
        snapshot: workOrderSnapshot,
    },
    {
        name: "saveCorrectionWithClient",
        seed: async () => undefined,
        run: (rm) => prisma.$transaction((tx) => saveCorrectionWithClient(
            tx, { id: rm.id }, { ...PERIOD, quantity: 12, reason: null, expected_version: 0 }, ACTOR_EMAIL, null,
        )),
        snapshot: workOrderSnapshot,
    },
    {
        name: "deleteCorrectionWithClient",
        seed: async (rmId) => {
            await prisma.rMRecommendationCorrection.create({
                data: { rm_id: rmId, ...PERIOD, quantity: 12, version: 1, created_by: ACTOR_EMAIL, updated_by: ACTOR_EMAIL },
            });
        },
        run: (rm) => prisma.$transaction((tx) => deleteCorrectionWithClient(
            tx, { id: rm.id }, { ...PERIOD, expected_version: 1 }, ACTOR_EMAIL, null,
        )),
        snapshot: workOrderSnapshot,
    },
];

describe("RM Work Order writes reject an Others RM outside every recipe while FG Forecast is active (BE-SEC-04)", () => {
    for (const write of WORK_ORDER_WRITES) {
        test(`${write.name}: an excluded Others RM answers 404 and changes no row while active`, async () => {
            await setFgForecastActive(true);
            const rm = await createRm(`WO-ACT-${write.name}`, true);
            await write.seed(rm.id);
            const before = await write.snapshot(rm.id);

            await expect(write.run(rm)).rejects.toMatchObject({ statusCode: 404, message: NOT_ELIGIBLE });

            expect(await write.snapshot(rm.id)).toEqual(before);
        });

        test(`${write.name}: the same write is unchanged while inactive`, async () => {
            await setFgForecastActive(false);
            const rm = await createRm(`WO-OFF-${write.name}`, true);
            await write.seed(rm.id);
            const before = await write.snapshot(rm.id);

            await write.run(rm);

            expect(await write.snapshot(rm.id)).not.toEqual(before);
        });
    }

    test("approveWorkOrderWithClient: a regular RM stays writable while active", async () => {
        await setFgForecastActive(true);
        const rm = await createRm("WO-ACT-REGULAR", false);
        const order = await seedWorkOrder(rm.id);

        const approved = await prisma.$transaction((tx) => approveWorkOrderWithClient(
            tx, { id: rm.id }, { ...PERIOD, work_order_id: order.id, expected_version: order.version }, ACTOR_EMAIL, null,
        ));

        expect(approved.status).toBe("APPROVED");
    });
});
