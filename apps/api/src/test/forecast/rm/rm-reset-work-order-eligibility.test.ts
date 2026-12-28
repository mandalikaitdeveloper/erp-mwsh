import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import type { AuditActor } from "../../../lib/activity-logger.js";
import {
    bulkResetForecastRm,
    deleteForecastRmByPeriod,
    resetForecastRmByRm,
} from "../../../modules/application/forecast/rm/internal/rm-forecast.reset.shared.js";
import {
    approveItemWorkOrder,
    deleteItemCorrection,
    resetWorkOrder,
    saveItemCorrection,
    saveWorkOrder,
} from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import type { RequestUser } from "../../../types/index.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";
import { cleanupLegacyRows, createLegacyRm } from "../../fixtures/legacy-rows.js";
import { cleanupUnitFixtures, markLegacyUnitsOf } from "../sign-off/sign-off.fixtures.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "./forecast-setting.snapshot.js";

// BE-SEC-04, BR11: while FG Forecast is active, an Others RM outside every BOM-eligible recipe is not in Forecast RM.
// The Work Order writers, the period delete, the reset by item, and the bulk reset work on items (S3b-1, S3b-2 T11).
// A write for one item answers 404 and changes no row. A bulk or period write skips that RM and reports it in
// skipped_count. Inactive mode is unchanged.
const ACTOR_EMAIL = "rm-reset-wo-eligibility@test.local";
const ACTOR: AuditActor = ACTOR_EMAIL;
const PREFIX = "RMRWE-";
const PERIOD = { month: 11, year: 2037 };
const ITEM_NOT_ELIGIBLE = "Item tidak ditemukan / tidak eligible forecast";
const fixture = itemPlanningFixture("RMRWEI-");
// A system token passes every candidate key; the gate (DRAFT unit) then answers 422 for approve and correction.
const SYSTEM_USER: RequestUser = { id: "rm-reset-wo", role: "system", perms: [], email: "rm-reset-wo-eligibility@test.local", is_system: true };

async function cleanup(): Promise<void> {
    await cleanupUnitFixtures();
    await cleanupLegacyRows();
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

// Guards the old-row filter (`item_id IS NOT NULL`, kept until S12d): an old RM row is the BR3 case below.
const createRm = (suffix: string) => createLegacyRm(`rwei-${suffix}`);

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

// Counts the rows of an OLD RM (the BR3 case below shows that an item write never touches them).
const forecastCount = (rmId: string) => prisma.rMForecast.count({ where: { rm_id: rmId } });

async function createItem(suffix: string, isOthers: boolean) {
    const item = await fixture.createRm({ sku: `RMRWEI-${suffix}` });
    if (isOthers) await prisma.item.update({ where: { id: item.id }, data: { is_others: true } });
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

const itemForecastCount = (itemId: string) => prisma.rMForecast.count({ where: { item_id: itemId } });

const seedWorkOrder = (itemId: string) => prisma.rMWorkOrder.create({
    data: { item_id: itemId, item_type: "RM", ...PERIOD, quantity: 20, created_by: ACTOR_EMAIL },
});

// Old RM reset cases moved to items (S3b-2 T11, L234): "an excluded Others RM answers 404 and keeps its rows while active",
// "the same reset is unchanged while inactive", and the two bulk cases (skip while active, both taken while inactive).
describe("RM forecast reset skips an Others item outside every recipe while FG Forecast is active (BE-SEC-04)", () => {
    test("resetForecastRmByRm: an excluded Others item answers 404 and keeps its rows while active", async () => {
        await setFgForecastActive(true);
        const item = await createItem("RESET-ACT", true);
        await seedItemForecast(item.id);

        await expect(resetForecastRmByRm(prisma, item.id, PERIOD.month, PERIOD.year, ACTOR))
            .rejects.toMatchObject({ statusCode: 404, message: ITEM_NOT_ELIGIBLE });

        expect(await itemForecastCount(item.id)).toBe(1);
        expect(await prisma.rMSafetyStock.count({ where: { item_id: item.id } })).toBe(1);
    });

    test("resetForecastRmByRm: the same reset is unchanged while inactive", async () => {
        await setFgForecastActive(false);
        const item = await createItem("RESET-OFF", true);
        await seedItemForecast(item.id);

        const result = await resetForecastRmByRm(prisma, item.id, PERIOD.month, PERIOD.year, ACTOR);

        expect(result).toMatchObject({ forecast: 1, safety_stock: 1, skipped_count: 0 });
        expect(await itemForecastCount(item.id)).toBe(0);
    });

    test("bulkResetForecastRm: skips the excluded Others item, resets a regular item, and counts the skip while active", async () => {
        await setFgForecastActive(true);
        const excluded = await createItem("BULK-ACT-OTH", true);
        const regular = await createItem("BULK-ACT-REG", false);
        await seedItemForecast(excluded.id);
        await seedItemForecast(regular.id);

        const result = await bulkResetForecastRm(prisma, [excluded.id, regular.id], PERIOD.month, PERIOD.year, ACTOR);

        expect(result).toMatchObject({ forecast: 1, safety_stock: 1, skipped_count: 1 });
        expect(await itemForecastCount(excluded.id)).toBe(1);
        expect(await prisma.rMSafetyStock.count({ where: { item_id: excluded.id } })).toBe(1);
        expect(await itemForecastCount(regular.id)).toBe(0);
    });

    test("bulkResetForecastRm: the same bulk reset takes both items while inactive", async () => {
        await setFgForecastActive(false);
        const other = await createItem("BULK-OFF-OTH", true);
        const regular = await createItem("BULK-OFF-REG", false);
        await seedItemForecast(other.id);
        await seedItemForecast(regular.id);

        const result = await bulkResetForecastRm(prisma, [other.id, regular.id], PERIOD.month, PERIOD.year, ACTOR);

        expect(result).toMatchObject({ forecast: 2, safety_stock: 2, skipped_count: 0 });
        expect(await itemForecastCount(other.id)).toBe(0);
    });

    test("deleteForecastRmByPeriod: skips the excluded Others item and counts the skip while active", async () => {
        await setFgForecastActive(true);
        const excluded = await createItem("PERIOD-ACT-OTH", true);
        const regular = await createItem("PERIOD-ACT-REG", false);
        await seedItemForecast(excluded.id);
        await seedItemForecast(regular.id);

        const result = await deleteForecastRmByPeriod(prisma, PERIOD, ACTOR);

        expect(result).toMatchObject({ forecast: 1, safety_stock: 1, skipped_count: 1 });
        expect(await itemForecastCount(excluded.id)).toBe(1);
        expect(await itemForecastCount(regular.id)).toBe(0);
    });

    test("deleteForecastRmByPeriod: an old RM row of the same period stays; item rows change; Work Order Changes stay (BR3)", async () => {
        await setFgForecastActive(true);
        const regular = await createItem("PERIOD-OLD-REG", false);
        const oldRm = await createRm("PERIOD-OLD");
        await seedItemForecast(regular.id);
        await seedForecast(oldRm.id);
        const changeBase = { month: PERIOD.month, year: PERIOD.year, type: "CREATED" as const, after: { quantity: 20 }, created_by: ACTOR_EMAIL };
        await prisma.rMWorkOrderChange.create({ data: { ...changeBase, item_id: regular.id, item_type: "RM" } });
        await prisma.rMWorkOrderChange.create({ data: { ...changeBase, rm_id: oldRm.id } });

        const result = await deleteForecastRmByPeriod(prisma, PERIOD, ACTOR);

        expect(result).toMatchObject({ forecast: 1, safety_stock: 1 });
        expect(await itemForecastCount(regular.id)).toBe(0);
        expect(await prisma.rMSafetyStock.count({ where: { item_id: regular.id } })).toBe(0);
        expect(await forecastCount(oldRm.id)).toBe(1);
        expect(await prisma.rMSafetyStock.count({ where: { rm_id: oldRm.id } })).toBe(1);
        expect(await prisma.rMWorkOrderChange.count({ where: { item_id: regular.id } })).toBe(1);
        expect(await prisma.rMWorkOrderChange.count({ where: { rm_id: oldRm.id } })).toBe(1);
    });

    test("deleteForecastRmByPeriod: the same period delete takes both items while inactive", async () => {
        await setFgForecastActive(false);
        const other = await createItem("PERIOD-OFF-OTH", true);
        const regular = await createItem("PERIOD-OFF-REG", false);
        await seedItemForecast(other.id);
        await seedItemForecast(regular.id);

        const result = await deleteForecastRmByPeriod(prisma, PERIOD, ACTOR);

        expect(result).toMatchObject({ forecast: 2, safety_stock: 2, skipped_count: 0 });
        expect(await itemForecastCount(other.id)).toBe(0);
    });
});

type WorkOrderWrite = {
    name: string;
    // Seeds the rows the write needs.
    seed: (itemId: string) => Promise<void>;
    run: (itemId: string) => Promise<unknown>;
    // The rows the write would change; they must stay the same on a rejected write.
    snapshot: (itemId: string) => Promise<unknown>;
    // The gate answers 422 for approve and correction while the unit is DRAFT; that proves the item passed the eligibility check.
    inactiveOutcome: "changes" | "reaches the stage gate";
};

const workOrderSnapshot = async (itemId: string) => ({
    orders: await prisma.rMWorkOrder.findMany({ where: { item_id: itemId }, orderBy: { id: "asc" } }),
    corrections: await prisma.rMRecommendationCorrection.findMany({ where: { item_id: itemId }, orderBy: { id: "asc" } }),
    changes: await prisma.rMWorkOrderChange.count({ where: { item_id: itemId } }),
});

const WORK_ORDER_WRITES: WorkOrderWrite[] = [
    {
        name: "saveWorkOrder",
        seed: async () => undefined,
        run: (id) => saveWorkOrder({ item_id: id, ...PERIOD, work_order_quantity: 15, expected_work_order_id: null, expected_version: 0 }, ACTOR_EMAIL),
        snapshot: workOrderSnapshot,
        inactiveOutcome: "changes",
    },
    {
        name: "resetWorkOrder",
        seed: async (id) => { await seedWorkOrder(id); },
        run: async (id) => {
            const order = await prisma.rMWorkOrder.findFirstOrThrow({ where: { item_id: id } });
            return resetWorkOrder(id, PERIOD.month, PERIOD.year, order.id, order.version, ACTOR_EMAIL);
        },
        snapshot: workOrderSnapshot,
        inactiveOutcome: "changes",
    },
    {
        name: "approveItemWorkOrder",
        // A legacy unit (recommendation approval BR20): the old stage gate answers it, so a DRAFT unit is 422 as before.
        // A unit without the legacy row is a new-flow unit, and approve per row answers 409 RECOMMENDATION_FLOW_UNIT.
        seed: async (id) => { await markLegacyUnitsOf([(await seedWorkOrder(id)).id]); },
        run: async (id) => {
            const order = await prisma.rMWorkOrder.findFirstOrThrow({ where: { item_id: id } });
            return approveItemWorkOrder(id, { ...PERIOD, work_order_id: order.id, expected_version: order.version }, SYSTEM_USER, ACTOR_EMAIL);
        },
        snapshot: workOrderSnapshot,
        inactiveOutcome: "reaches the stage gate",
    },
    {
        name: "saveItemCorrection",
        // A legacy unit with one open DRAFT WO: a unit without the legacy row is a new-flow unit (409 RECOMMENDATION_FLOW_UNIT, BR21).
        seed: async (id) => { await markLegacyUnitsOf([(await seedWorkOrder(id)).id]); },
        run: (id) => saveItemCorrection(id, { ...PERIOD, quantity: 12, reason: null, expected_version: 0 }, SYSTEM_USER, ACTOR_EMAIL),
        snapshot: workOrderSnapshot,
        inactiveOutcome: "reaches the stage gate",
    },
    {
        name: "deleteItemCorrection",
        seed: async (id) => {
            await markLegacyUnitsOf([(await seedWorkOrder(id)).id]);
            await prisma.rMRecommendationCorrection.create({
                data: { item_id: id, item_type: "RM", ...PERIOD, quantity: 12, version: 1, created_by: ACTOR_EMAIL, updated_by: ACTOR_EMAIL },
            });
        },
        run: (id) => deleteItemCorrection(id, { ...PERIOD, expected_version: 1 }, SYSTEM_USER, ACTOR_EMAIL),
        snapshot: workOrderSnapshot,
        inactiveOutcome: "reaches the stage gate",
    },
];

describe("item Work Order writes reject an Others RM item outside every recipe while FG Forecast is active (BE-SEC-04)", () => {
  // T47 (N9): the old approve and correction answer 503 before the release; the unchanged-while-inactive cases need the released state.
  useApprovalRelease();
    for (const write of WORK_ORDER_WRITES) {
        test(`${write.name}: an excluded Others item answers 404 and changes no row while active`, async () => {
            await setFgForecastActive(true);
            const item = await createItem(`WO-ACT-${write.name}`, true);
            await write.seed(item.id);
            const before = await write.snapshot(item.id);

            await expect(write.run(item.id)).rejects.toMatchObject({ statusCode: 404, message: ITEM_NOT_ELIGIBLE });

            expect(await write.snapshot(item.id)).toEqual(before);
        });

        test(`${write.name}: the same write is unchanged while inactive`, async () => {
            await setFgForecastActive(false);
            const item = await createItem(`WO-OFF-${write.name}`, true);
            await write.seed(item.id);
            const before = await write.snapshot(item.id);

            if (write.inactiveOutcome === "changes") {
                await write.run(item.id);
                expect(await write.snapshot(item.id)).not.toEqual(before);
            } else {
                // Not a 404: the item passed the eligibility check and the DRAFT unit refused the write (wo-signature BR25, BR29).
                await expect(write.run(item.id)).rejects.toMatchObject({ statusCode: 422 });
                expect(await write.snapshot(item.id)).toEqual(before);
            }
        });
    }
});
