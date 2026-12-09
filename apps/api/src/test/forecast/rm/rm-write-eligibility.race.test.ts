import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import type { AuditActor } from "../../../lib/activity-logger.js";
import {
    updateManualRmForecast,
    updateSafetyRatioRm,
    upsertSafetyPercentageRm,
    upsertTotalNeedHorizonRm,
} from "../../../modules/application/forecast/rm/internal/rm-forecast.mutation.shared.js";
import {
    bulkResetForecastRm,
    deleteForecastRmByPeriod,
    resetForecastRmByRm,
} from "../../../modules/application/forecast/rm/internal/rm-forecast.reset.shared.js";
import { saveWorkOrder } from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import { hold, lockWaiters, waitUntil } from "../../inventory/issuance/rm/rm-issuance.fixture.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "./forecast-setting.snapshot.js";

// BE2-DGUARD-1, D14, T07: the eligibility check of an RM write reads the FG Forecast mode inside the write
// transaction with FOR SHARE. A settings save that turns the mode active waits for a running write. A write that
// waits on that save sees the new mode and rejects an Others RM outside every recipe.
const ACTOR_EMAIL = "rm-write-eligibility-race@test.local";
const ACTOR: AuditActor = ACTOR_EMAIL;
const PREFIX = "RMRACE-";
const PERIOD = { month: 10, year: 2038 };
const NOT_ELIGIBLE = "RM tidak ditemukan / tidak eligible forecast";
const ITEM_NOT_ELIGIBLE = "Item tidak ditemukan / tidak eligible forecast";
const fixture = itemPlanningFixture("RMRACEI-");

async function cleanup(): Promise<void> {
    const rmIds = (await prisma.rawMaterial.findMany({ where: { barcode: { startsWith: PREFIX } }, select: { id: true } })).map((row) => row.id);
    await prisma.rMWorkOrderChange.deleteMany({ where: { rm_id: { in: rmIds } } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { in: rmIds } } });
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
beforeEach(async () => { await cleanup(); await fixture.cleanup(); });
afterEach(async () => { await cleanup(); await fixture.cleanup(); });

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

async function seedForecast(rmId: string): Promise<void> {
    await prisma.rMForecast.create({
        data: {
            rm_id: rmId, ...PERIOD, status: "DRAFT", base_forecast: 10, final_forecast: 10,
            forecast_for: new Date(Date.UTC(PERIOD.year, PERIOD.month - 1, 1)),
            generated_in: new Date(Date.UTC(PERIOD.year, PERIOD.month - 1, 1)),
        },
    });
    await prisma.rMSafetyStock.create({
        data: { rm_id: rmId, ...PERIOD, mean_absolute_error: 1, safety_stock_quantity: 3, safety_stock_ratio: 5, z_value_used: 1.65 },
    });
}

// Every row a write could change. A rejected write leaves it equal.
const snapshotRows = async (rmId: string) => ({
    forecasts: await prisma.rMForecast.findMany({ where: { rm_id: rmId }, orderBy: { id: "asc" } }),
    safety: await prisma.rMSafetyStock.findMany({ where: { rm_id: rmId }, orderBy: { id: "asc" } }),
    params: await prisma.rawMaterialForecastParam.findMany({ where: { rm_id: rmId } }),
    orders: await prisma.rMWorkOrder.findMany({ where: { rm_id: rmId }, orderBy: { id: "asc" } }),
});

describe("a settings save waits for a running old RM write (D14, S3b-2 paths)", () => {
    test("resetForecastRmByRm: the save waits, and the reset that ran under the inactive mode commits first", async () => {
        await setFgForecastActive(false);
        const rm = await createOthersRm("RESET-RUN");
        await seedForecast(rm.id);
        const order = await prisma.rMWorkOrder.create({ data: { rm_id: rm.id, ...PERIOD, quantity: 20, created_by: ACTOR_EMAIL } });
        // The reset checks the mode, then waits on this Work Order row.
        const holder = await hold((tx) => tx.$queryRaw`SELECT id FROM rm_work_orders WHERE id = ${order.id} FOR UPDATE`);
        const reset = resetForecastRmByRm(prisma, rm.slug, PERIOD.month, PERIOD.year, ACTOR).then(() => null, (error: unknown) => error);
        let settingWrite: Promise<unknown> | undefined;
        try {
            await waitUntil(async () => (await lockWaiters()) >= 1);
            // A Prisma promise is lazy: .then starts the save.
            settingWrite = setFgForecastActive(true).then(() => undefined);
            await waitUntil(async () => (await lockWaiters()) >= 2);
        } finally {
            await holder.release();
        }
        expect(await reset).toBeNull();
        await settingWrite;
        expect(await prisma.rMForecast.count({ where: { rm_id: rm.id } })).toBe(0);
        expect((await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 } })).fg_forecast_active).toBe(true);
    });

    test("updateManualRmForecast: the save waits, and the write that ran under the inactive mode commits first", async () => {
        await setFgForecastActive(false);
        const rm = await createOthersRm("MANUAL-RUN");
        await seedForecast(rm.id);
        const forecast = await prisma.rMForecast.findFirstOrThrow({ where: { rm_id: rm.id } });
        // The write checks the mode, then waits on this forecast row.
        const holder = await hold((tx) => tx.$queryRaw`SELECT id FROM rm_forecasts WHERE id = ${forecast.id} FOR UPDATE`);
        const write = updateManualRmForecast(prisma, { rm_slug: rm.slug, ...PERIOD, final_forecast: 150 }, ACTOR_EMAIL)
            .then(() => null, (error: unknown) => error);
        let settingWrite: Promise<unknown> | undefined;
        try {
            await waitUntil(async () => (await lockWaiters()) >= 1);
            settingWrite = setFgForecastActive(true).then(() => undefined);
            await waitUntil(async () => (await lockWaiters()) >= 2);
        } finally {
            await holder.release();
        }
        expect(await write).toBeNull();
        await settingWrite;
        const written = await prisma.rMForecast.findUniqueOrThrow({ where: { id: forecast.id } });
        expect(Number(written.base_forecast)).toBe(150);
        expect(written.status).toBe("ADJUSTED");
        expect((await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 } })).fg_forecast_active).toBe(true);
    });
});

type SingleWrite = { name: string; run: (slug: string) => Promise<unknown> };

const SINGLE_WRITES: SingleWrite[] = [
    { name: "resetForecastRmByRm", run: (slug) => resetForecastRmByRm(prisma, slug, PERIOD.month, PERIOD.year, ACTOR) },
    { name: "updateManualRmForecast", run: (slug) => updateManualRmForecast(prisma, { rm_slug: slug, ...PERIOD, final_forecast: 150 }, ACTOR_EMAIL) },
    { name: "updateSafetyRatioRm", run: (slug) => updateSafetyRatioRm(prisma, { rm_slug: slug, ...PERIOD, add_ss_ratio: 5 }, ACTOR_EMAIL) },
    { name: "upsertSafetyPercentageRm", run: (slug) => upsertSafetyPercentageRm(prisma, { rm_slug: slug, safety_percentage: 7 }, ACTOR_EMAIL) },
];

describe("an old RM write that waits on the mode lock sees the new mode (D14, S3b-2 paths)", () => {
    for (const write of SINGLE_WRITES) {
        test(`${write.name}: answers 404 and changes no row`, async () => {
            await setFgForecastActive(false);
            const rm = await createOthersRm(`WAIT-${write.name}`);
            await seedForecast(rm.id);
            const before = await snapshotRows(rm.id);
            // An uncommitted save that turns the mode active. The write reads the mode before it commits.
            const holder = await hold((tx) => tx.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: true } }));
            const running = write.run(rm.slug).then(() => null, (error: unknown) => error);
            try {
                await waitUntil(async () => (await lockWaiters()) >= 1);
            } finally {
                await holder.release();
            }
            expect(await running).toMatchObject({ statusCode: 404, message: NOT_ELIGIBLE });
            expect(await snapshotRows(rm.id)).toEqual(before);
        });
    }

    test("bulkResetForecastRm (S3b-2, old RM rows): skips the Others RM and keeps its rows", async () => {
        await setFgForecastActive(false);
        const rm = await createOthersRm("WAIT-BULK");
        await seedForecast(rm.id);
        const holder = await hold((tx) => tx.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: true } }));
        const running = bulkResetForecastRm(prisma, [rm.slug], PERIOD.month, PERIOD.year, ACTOR).then((result) => result, (error: unknown) => error);
        try {
            await waitUntil(async () => (await lockWaiters()) >= 1);
        } finally {
            await holder.release();
        }
        expect(await running).toMatchObject({ forecast: 0, safety_stock: 0, skipped_count: 1 });
        expect(await prisma.rMForecast.count({ where: { rm_id: rm.id } })).toBe(1);
    });
});

// Item rows (S3b-1, L381): the same held-lock races on item writers.
async function createOthersItem(suffix: string) {
    const item = await fixture.createRm({ sku: `RMRACEI-${suffix}` });
    await prisma.item.update({ where: { id: item.id }, data: { is_others: true } });
    return item;
}

async function seedItemForecast(itemId: string): Promise<void> {
    await prisma.rMForecast.create({
        data: {
            item_id: itemId, item_type: "RM", ...PERIOD, status: "DRAFT", base_forecast: 10, final_forecast: 10,
            forecast_for: new Date(Date.UTC(PERIOD.year, PERIOD.month - 1, 1)),
            generated_in: new Date(Date.UTC(PERIOD.year, PERIOD.month - 1, 1)),
        },
    });
    await prisma.rMSafetyStock.create({
        data: { item_id: itemId, item_type: "RM", ...PERIOD, mean_absolute_error: 1, safety_stock_quantity: 3, safety_stock_ratio: 5, z_value_used: 1.65 },
    });
}

const snapshotItemRows = async (itemId: string) => ({
    forecasts: await prisma.rMForecast.findMany({ where: { item_id: itemId }, orderBy: { id: "asc" } }),
    safety: await prisma.rMSafetyStock.findMany({ where: { item_id: itemId }, orderBy: { id: "asc" } }),
    params: await prisma.rawMaterialForecastParam.findMany({ where: { item_id: itemId } }),
    orders: await prisma.rMWorkOrder.findMany({ where: { item_id: itemId }, orderBy: { id: "asc" } }),
});

describe("item rows: a settings save waits for a running period delete (D14, L381)", () => {
    test("deleteForecastRmByPeriod: the save waits, and the delete that ran under the inactive mode commits first", async () => {
        await setFgForecastActive(false);
        const item = await createOthersItem("PERIOD-RUN");
        await seedItemForecast(item.id);
        const order = await prisma.rMWorkOrder.create({ data: { item_id: item.id, item_type: "RM", ...PERIOD, quantity: 20, created_by: ACTOR_EMAIL } });
        // The delete checks the mode, then waits on this Work Order row.
        const holder = await hold((tx) => tx.$queryRaw`SELECT id FROM rm_work_orders WHERE id = ${order.id} FOR UPDATE`);
        const running = deleteForecastRmByPeriod(prisma, PERIOD, ACTOR).then(() => null, (error: unknown) => error);
        let settingWrite: Promise<unknown> | undefined;
        try {
            await waitUntil(async () => (await lockWaiters()) >= 1);
            settingWrite = setFgForecastActive(true).then(() => undefined);
            await waitUntil(async () => (await lockWaiters()) >= 2);
        } finally {
            await holder.release();
        }
        expect(await running).toBeNull();
        await settingWrite;
        expect(await prisma.rMForecast.count({ where: { item_id: item.id } })).toBe(0);
        expect((await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 } })).fg_forecast_active).toBe(true);
    });
});

type ItemSingleWrite = { name: string; run: (itemId: string) => Promise<unknown> };

const ITEM_SINGLE_WRITES: ItemSingleWrite[] = [
    { name: "upsertTotalNeedHorizonRm", run: (id) => upsertTotalNeedHorizonRm(prisma, { item_id: id, total_need_horizon: 4 }, ACTOR_EMAIL) },
    {
        name: "saveWorkOrder",
        run: (id) => saveWorkOrder({ item_id: id, ...PERIOD, work_order_quantity: 15, expected_work_order_id: null, expected_version: 0 }, ACTOR_EMAIL),
    },
];

describe("item rows: a write that waits on the mode lock sees the new mode (D14, L381)", () => {
    for (const write of ITEM_SINGLE_WRITES) {
        test(`${write.name}: answers 404 and changes no row`, async () => {
            await setFgForecastActive(false);
            const item = await createOthersItem(`WAIT-${write.name}`);
            await seedItemForecast(item.id);
            const before = await snapshotItemRows(item.id);
            // An uncommitted save that turns the mode active. The write reads the mode before it commits.
            const holder = await hold((tx) => tx.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: true } }));
            const running = write.run(item.id).then(() => null, (error: unknown) => error);
            try {
                await waitUntil(async () => (await lockWaiters()) >= 1);
            } finally {
                await holder.release();
            }
            expect(await running).toMatchObject({ statusCode: 404, message: ITEM_NOT_ELIGIBLE });
            expect(await snapshotItemRows(item.id)).toEqual(before);
        });
    }

    test("deleteForecastRmByPeriod: skips the Others item and keeps its rows", async () => {
        await setFgForecastActive(false);
        const item = await createOthersItem("WAIT-PERIOD");
        await seedItemForecast(item.id);
        const holder = await hold((tx) => tx.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: true } }));
        const running = deleteForecastRmByPeriod(prisma, PERIOD, ACTOR).then((result) => result, (error: unknown) => error);
        try {
            await waitUntil(async () => (await lockWaiters()) >= 1);
        } finally {
            await holder.release();
        }
        expect(await running).toMatchObject({ forecast: 0, safety_stock: 0, skipped_count: 1 });
        expect(await prisma.rMForecast.count({ where: { item_id: item.id } })).toBe(1);
    });
});
