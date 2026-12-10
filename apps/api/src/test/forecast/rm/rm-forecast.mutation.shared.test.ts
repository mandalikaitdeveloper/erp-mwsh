import { afterEach, beforeEach, describe, test, expect } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import {
    bulkResetForecastRm,
    deleteForecastRmByPeriod,
    resetForecastRmByRm,
} from "../../../modules/application/forecast/rm/internal/rm-forecast.reset.shared.js";
import {
    finalizeForecastRmPeriod,
    unfinalizeForecastRmPeriod,
    updateManualRmForecast,
    updateSafetyRatioRm,
    upsertSafetyPercentageRm,
} from "../../../modules/application/forecast/rm/internal/rm-forecast.mutation.shared.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";
import { ConflictError, NotFoundError } from "../../../lib/errors.js";

// S3b-2 T11 (BR3, BR22, BR25): the manual update, the safety ratio, the safety percentage, the reset by item, and the bulk
// reset write item rows only. An old RM row of the same month never changes. Every case runs on the real test database.
//
// Replaced (L234): the fake-transaction cases of the old RM-slug writers. "rejects with ConflictError when the period is
// FINALIZED", "succeeds when the period is DRAFT", the four Others cases (target row, 11-month propagation, skip of ADJUSTED and
// FINALIZED periods, the "concurrent FINALIZED target" cases), "upserts the RM forecast parameter", and "throws NotFoundError
// for a missing RM" now run on item rows below. The row lock (FOR UPDATE) serializes a finalize, so a fake that returns a
// FINALIZED row after a count of 0 is replaced by a real FINALIZED row that answers 409 and stays unchanged.
const ACTOR = "rm-mutation-shared@test.local";
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
const FORECAST_MONTH = { month: 3, year: 2027 };

const fixture = itemPlanningFixture("RMMS-");
const anchor = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

async function cleanup() {
    await prisma.rMForecast.deleteMany({ where: { rm_id: { startsWith: "rmms-old" } } });
    await prisma.rMSafetyStock.deleteMany({ where: { rm_id: { startsWith: "rmms-old" } } });
    await prisma.rawMaterial.deleteMany({ where: { id: { startsWith: "rmms-old" } } });
    await prisma.rmForecastBuffer.deleteMany({ where: { name: { startsWith: "RMMS" } } });
    await fixture.cleanup();
}

async function createItem(suffix: string, options: { others?: boolean } = {}) {
    const item = await fixture.createRm({ sku: `RMMS-${suffix}` });
    if (options.others) await prisma.item.update({ where: { id: item.id }, data: { is_others: true } });
    return item;
}

type SeedRow = { status?: "DRAFT" | "ADJUSTED" | "FINALIZED"; base?: number; month?: number; year?: number; actionable?: boolean };

async function seedItemRow(itemId: string, row: SeedRow = {}) {
    const month = row.month ?? FORECAST_MONTH.month;
    const year = row.year ?? FORECAST_MONTH.year;
    const base = row.base ?? 100;
    await prisma.rMForecast.create({
        data: {
            item_id: itemId, item_type: "RM", month, year, status: row.status ?? "DRAFT",
            base_forecast: base, final_forecast: base, is_actionable: row.actionable ?? true,
            forecast_for: anchor(month, year), generated_in: anchor(month, year),
        },
    });
}

const itemRow = (itemId: string, month = FORECAST_MONTH.month, year = FORECAST_MONTH.year) =>
    prisma.rMForecast.findUniqueOrThrow({ where: { item_id_month_year: { item_id: itemId, month, year } } });

async function seedOldRmRow(status: "DRAFT" | "FINALIZED" = "DRAFT") {
    const oldRm = await prisma.rawMaterial.create({ data: { id: "rmms-old", slug: "rmms-old", name: "RM old" } });
    await prisma.rMForecast.create({
        data: {
            rm_id: oldRm.id, ...FORECAST_MONTH, status, base_forecast: 10, final_forecast: 10,
            forecast_for: anchor(FORECAST_MONTH.month, FORECAST_MONTH.year), generated_in: anchor(FORECAST_MONTH.month, FORECAST_MONTH.year),
        },
    });
    await prisma.rMSafetyStock.create({
        data: { rm_id: oldRm.id, ...FORECAST_MONTH, mean_absolute_error: 1, safety_stock_quantity: 3, safety_stock_ratio: 5, z_value_used: 1.65 },
    });
    return oldRm;
}

const oldRowSnapshot = async (rmId: string) => ({
    forecasts: await prisma.rMForecast.findMany({ where: { rm_id: rmId }, orderBy: { id: "asc" } }),
    safety: await prisma.rMSafetyStock.findMany({ where: { rm_id: rmId }, orderBy: { id: "asc" } }),
});

describe("item writes (S3b-2 T11)", () => {
    beforeEach(async () => {
        await cleanup();
        await fixture.pinSetting();
    });
    afterEach(async () => {
        await cleanup();
        await fixture.restoreSetting();
    });

    describe("updateManualRmForecast", () => {
        test("writes the item row as ADJUSTED, subtracts the live stock, and leaves the old RM row of the month unchanged (BR3)", async () => {
            const item = await createItem("MAN-1");
            await seedItemRow(item.id);
            await fixture.setStock(item.id, "RM", 50);
            const oldRm = await seedOldRmRow();
            const oldBefore = await oldRowSnapshot(oldRm.id);

            const result = await updateManualRmForecast(prisma, { item_id: item.id, ...FORECAST_MONTH, final_forecast: 150 }, ACTOR);

            const row = await itemRow(item.id);
            expect(result.message).toContain("berhasil");
            expect(row.status).toBe("ADJUSTED");
            expect(Number(row.final_forecast)).toBe(150);
            expect(Number(row.need_produce)).toBe(100);
            expect(row.updated_by).toBe(ACTOR);
            expect(row.adjusted_at).not.toBeNull();
            expect(await oldRowSnapshot(oldRm.id)).toEqual(oldBefore);
        });

        test("an additional ratio write sets the ratio and recomputes the final forecast from the base", async () => {
            const item = await createItem("MAN-2");
            await seedItemRow(item.id, { base: 200 });

            await updateManualRmForecast(prisma, { item_id: item.id, ...FORECAST_MONTH, additional_ratio: 10 }, ACTOR);

            const row = await itemRow(item.id);
            expect(row.status).toBe("ADJUSTED");
            expect(Number(row.additional_ratio)).toBe(10);
            expect(Number(row.final_forecast)).toBe(220);
        });

        test("rejects a FINALIZED item row with 409 and leaves it unchanged", async () => {
            const item = await createItem("MAN-FIN");
            await seedItemRow(item.id, { status: "FINALIZED" });
            const before = await itemRow(item.id);

            await expect(
                updateManualRmForecast(prisma, { item_id: item.id, ...FORECAST_MONTH, final_forecast: 150 }, ACTOR),
            ).rejects.toBeInstanceOf(ConflictError);

            expect(await itemRow(item.id)).toEqual(before);
        });

        test("answers 404 for an unknown item and for a regular item without a forecast row", async () => {
            const item = await createItem("MAN-NOROW");

            await expect(
                updateManualRmForecast(prisma, { item_id: UNKNOWN_ID, ...FORECAST_MONTH, final_forecast: 150 }, ACTOR),
            ).rejects.toBeInstanceOf(NotFoundError);
            await expect(
                updateManualRmForecast(prisma, { item_id: item.id, ...FORECAST_MONTH, final_forecast: 150 }, ACTOR),
            ).rejects.toMatchObject({ statusCode: 404, message: "Forecast RM untuk periode ini belum di-run" });
            expect(await prisma.rMForecast.count({ where: { item_id: item.id } })).toBe(0);
        });

        test("Others: creates the target row when the item has no forecast row", async () => {
            await fixture.pinSetting({ fgForecastActive: false });
            const item = await createItem("OTH-1", { others: true });

            await updateManualRmForecast(prisma, { item_id: item.id, ...FORECAST_MONTH, final_forecast: 250 }, ACTOR);

            const row = await itemRow(item.id);
            expect(Number(row.base_forecast)).toBe(250);
            expect(Number(row.final_forecast)).toBe(250);
            expect(row.is_actionable).toBe(true);
            expect(row.status).toBe("ADJUSTED");
            expect(row.item_type).toBe("RM");
        });

        test("Others: a base edit propagates through the next 11 months as DRAFT", async () => {
            await fixture.pinSetting({ fgForecastActive: false });
            const item = await createItem("OTH-2", { others: true });

            await updateManualRmForecast(prisma, { item_id: item.id, ...FORECAST_MONTH, final_forecast: 250 }, ACTOR);

            const rows = await prisma.rMForecast.findMany({ where: { item_id: item.id } });
            expect(rows).toHaveLength(12);
            expect(rows.filter((row) => row.status === "DRAFT")).toHaveLength(11);
            expect(rows.every((row) => Number(row.base_forecast) === 250)).toBe(true);
        });

        test("Others: periods already ADJUSTED or FINALIZED keep their values during propagation", async () => {
            await fixture.pinSetting({ fgForecastActive: false });
            const item = await createItem("OTH-3", { others: true });
            await seedItemRow(item.id, { month: 4, year: 2027, status: "ADJUSTED", base: 10 });
            await seedItemRow(item.id, { month: 5, year: 2027, status: "FINALIZED", base: 10 });

            await updateManualRmForecast(prisma, { item_id: item.id, ...FORECAST_MONTH, final_forecast: 250 }, ACTOR);

            expect(await prisma.rMForecast.count({ where: { item_id: item.id } })).toBe(12);
            expect(Number((await itemRow(item.id, 4, 2027)).base_forecast)).toBe(10);
            expect((await itemRow(item.id, 5, 2027)).status).toBe("FINALIZED");
        });

        test("Others: a FINALIZED target answers 409 and creates no row", async () => {
            await fixture.pinSetting({ fgForecastActive: false });
            const item = await createItem("OTH-FIN", { others: true });
            await seedItemRow(item.id, { status: "FINALIZED" });

            await expect(
                updateManualRmForecast(prisma, { item_id: item.id, ...FORECAST_MONTH, final_forecast: 250 }, ACTOR),
            ).rejects.toBeInstanceOf(ConflictError);

            expect(await prisma.rMForecast.count({ where: { item_id: item.id } })).toBe(1);
        });
    });

    describe("updateSafetyRatioRm", () => {
        test("writes the item row as ADJUSTED and the additional ratio of the item safety row; the old RM rows stay", async () => {
            const item = await createItem("SR-1");
            await seedItemRow(item.id, { base: 100 });
            const oldRm = await seedOldRmRow();
            const oldBefore = await oldRowSnapshot(oldRm.id);

            await updateSafetyRatioRm(prisma, { item_id: item.id, ...FORECAST_MONTH, add_ss_ratio: 20 }, ACTOR);

            const row = await itemRow(item.id);
            const safety = await prisma.rMSafetyStock.findUniqueOrThrow({
                where: { item_id_month_year: { item_id: item.id, ...FORECAST_MONTH } },
            });
            expect(row.status).toBe("ADJUSTED");
            expect(Number(row.final_forecast)).toBe(120);
            expect(Number(safety.additional_ratio)).toBe(20);
            expect(safety.item_type).toBe("RM");
            expect(await oldRowSnapshot(oldRm.id)).toEqual(oldBefore);
        });

        test("rejects a FINALIZED item row with 409", async () => {
            const item = await createItem("SR-FIN");
            await seedItemRow(item.id, { status: "FINALIZED" });

            await expect(
                updateSafetyRatioRm(prisma, { item_id: item.id, ...FORECAST_MONTH, add_ss_ratio: 5 }, ACTOR),
            ).rejects.toBeInstanceOf(ConflictError);
        });

        test("answers 404 for an unknown item", async () => {
            await expect(
                updateSafetyRatioRm(prisma, { item_id: UNKNOWN_ID, ...FORECAST_MONTH, add_ss_ratio: 5 }, ACTOR),
            ).rejects.toBeInstanceOf(NotFoundError);
        });

        test("Others: creates the target row when the item has no forecast row", async () => {
            await fixture.pinSetting({ fgForecastActive: false });
            const item = await createItem("SR-OTH", { others: true });

            await updateSafetyRatioRm(prisma, { item_id: item.id, ...FORECAST_MONTH, add_ss_ratio: 10 }, ACTOR);

            expect((await itemRow(item.id)).status).toBe("ADJUSTED");
        });
    });

    describe("upsertSafetyPercentageRm (BR25, AC29)", () => {
        test("AC29: a first save creates one parameter row with the item id; a second save updates the same row", async () => {
            const item = await createItem("SP-1");
            expect(await prisma.rawMaterialForecastParam.count({ where: { item_id: item.id } })).toBe(0);

            await upsertSafetyPercentageRm(prisma, { item_id: item.id, safety_percentage: 10 }, ACTOR);
            const first = await prisma.rawMaterialForecastParam.findMany({ where: { item_id: item.id } });
            await upsertSafetyPercentageRm(prisma, { item_id: item.id, safety_percentage: 15 }, ACTOR);
            const second = await prisma.rawMaterialForecastParam.findMany({ where: { item_id: item.id } });

            expect(first).toHaveLength(1);
            expect(first[0]?.item_type).toBe("RM");
            expect(Number(first[0]?.safety_percentage)).toBe(10);
            expect(first[0]?.rm_id).toBeNull();
            expect(second).toHaveLength(1);
            expect(second[0]?.id).toBe(first[0]?.id);
            expect(Number(second[0]?.safety_percentage)).toBe(15);
        });

        test("BR25: an extra z_value in the body saves the safety percentage and leaves the z value of the row unchanged", async () => {
            const item = await createItem("SP-Z");
            await prisma.rawMaterialForecastParam.create({ data: { item_id: item.id, item_type: "RM", z_value: 2.5, total_need_horizon: 4 } });
            // A variable, not a literal: the service type has no z_value, and a caller that sends one must change nothing.
            const body = { item_id: item.id, safety_percentage: 10, z_value: 3.3 };

            await upsertSafetyPercentageRm(prisma, body, ACTOR);

            const row = await prisma.rawMaterialForecastParam.findUniqueOrThrow({ where: { item_id: item.id } });
            expect(Number(row.safety_percentage)).toBe(10);
            expect(Number(row.z_value)).toBe(2.5);
            expect(row.total_need_horizon).toBe(4);
        });

        test("a first save without a row leaves the z value at its database default", async () => {
            const item = await createItem("SP-ZD");

            const body = { item_id: item.id, safety_percentage: 10, z_value: 3.3 };

            await upsertSafetyPercentageRm(prisma, body, ACTOR);

            const row = await prisma.rawMaterialForecastParam.findUniqueOrThrow({ where: { item_id: item.id } });
            expect(Number(row.z_value)).toBe(1.65);
        });

        test("answers 404 for an unknown item and writes no row", async () => {
            await expect(
                upsertSafetyPercentageRm(prisma, { item_id: UNKNOWN_ID, safety_percentage: 25 }, ACTOR),
            ).rejects.toBeInstanceOf(NotFoundError);
            expect(await prisma.rawMaterialForecastParam.count({ where: { item_id: UNKNOWN_ID } })).toBe(0);
        });
    });

    describe("resetForecastRmByRm and bulkResetForecastRm (BR3)", () => {
        test("reset by item deletes the unfinalized item rows from the month on; the old RM row of the month stays", async () => {
            const item = await createItem("RS-1");
            await seedItemRow(item.id);
            await seedItemRow(item.id, { month: 4, year: 2027 });
            await seedItemRow(item.id, { month: 2, year: 2027 });
            await prisma.rMSafetyStock.create({
                data: { item_id: item.id, item_type: "RM", ...FORECAST_MONTH, mean_absolute_error: 1, safety_stock_quantity: 3, safety_stock_ratio: 5, z_value_used: 1.65 },
            });
            const oldRm = await seedOldRmRow();
            const oldBefore = await oldRowSnapshot(oldRm.id);

            const result = await resetForecastRmByRm(prisma, item.id, FORECAST_MONTH.month, FORECAST_MONTH.year, ACTOR);

            expect(result).toMatchObject({ forecast: 2, safety_stock: 1, skipped_count: 0 });
            expect(await prisma.rMForecast.count({ where: { item_id: item.id } })).toBe(1);
            expect((await prisma.rMForecast.findFirstOrThrow({ where: { item_id: item.id } })).month).toBe(2);
            expect(await oldRowSnapshot(oldRm.id)).toEqual(oldBefore);
        });

        test("reset by item keeps a FINALIZED item row and reports the skip", async () => {
            const item = await createItem("RS-FIN");
            await seedItemRow(item.id, { status: "FINALIZED" });

            const result = await resetForecastRmByRm(prisma, item.id, FORECAST_MONTH.month, FORECAST_MONTH.year, ACTOR);

            expect(result).toMatchObject({ forecast: 0, safety_stock: 0, skipped_count: 1 });
            expect(await prisma.rMForecast.count({ where: { item_id: item.id } })).toBe(1);
        });

        test("reset by item answers 404 for an unknown item", async () => {
            await expect(resetForecastRmByRm(prisma, UNKNOWN_ID, 1, 2027, ACTOR)).rejects.toBeInstanceOf(NotFoundError);
        });

        test("an old RM Work Order of the month never blocks the reset by item", async () => {
            const item = await createItem("RS-WO");
            await seedItemRow(item.id);
            const oldRm = await seedOldRmRow();
            await prisma.rMWorkOrder.create({ data: { rm_id: oldRm.id, ...FORECAST_MONTH, quantity: 5, created_by: ACTOR } });
            try {
                const result = await resetForecastRmByRm(prisma, item.id, FORECAST_MONTH.month, FORECAST_MONTH.year, ACTOR);
                expect(result.forecast).toBe(1);
            } finally {
                await prisma.rMWorkOrder.deleteMany({ where: { rm_id: oldRm.id } });
            }
        });

        test("bulk reset takes item ids, counts an unknown id as skipped, and leaves the old RM rows", async () => {
            const first = await createItem("BR-1");
            const second = await createItem("BR-2");
            await seedItemRow(first.id);
            await seedItemRow(second.id, { status: "FINALIZED" });
            const oldRm = await seedOldRmRow();
            const oldBefore = await oldRowSnapshot(oldRm.id);

            const result = await bulkResetForecastRm(prisma, [first.id, second.id, UNKNOWN_ID], FORECAST_MONTH.month, FORECAST_MONTH.year, ACTOR);

            expect(result).toMatchObject({ forecast: 1, safety_stock: 0, skipped_count: 2 });
            expect(await prisma.rMForecast.count({ where: { item_id: first.id } })).toBe(0);
            expect(await prisma.rMForecast.count({ where: { item_id: second.id } })).toBe(1);
            expect(await oldRowSnapshot(oldRm.id)).toEqual(oldBefore);
        });
    });
});

// BR3, BR20: finalize, unfinalize, and period delete touch item rows only. An old RM row and an item row share the table and
// the period 2027-01; the old row never changes. The old row is not an item, so no test reads it through the item readers.
describe("finalize, unfinalize, and period delete with an old RM row and an item row (BR3, BR20)", () => {
    const PERIOD = { month: 1, year: 2027 };
    const forecastFor = new Date(Date.UTC(2027, 0, 1));
    let itemId = "";
    let oldRmId = "";

    const rowOf = (owner: { item_id: string } | { rm_id: string }) => prisma.rMForecast.findFirstOrThrow({ where: { ...owner, ...PERIOD } });
    const common = { ...PERIOD, base_forecast: new Prisma.Decimal(10), final_forecast: new Prisma.Decimal(10), forecast_for: forecastFor, generated_in: forecastFor };

    beforeEach(async () => {
        await cleanup();
        await fixture.pinSetting();
        itemId = (await fixture.createRm({ sku: "RMMS-R1" })).id;
        oldRmId = (await prisma.rawMaterial.create({ data: { id: "rmms-old", slug: "rmms-old", name: "RM old" } })).id;
        await prisma.rMForecast.create({ data: { ...common, item_id: itemId, item_type: "RM", status: "DRAFT" } });
        await prisma.rMForecast.create({ data: { ...common, rm_id: oldRmId, status: "DRAFT" } });
        await prisma.rMSafetyStock.create({ data: { ...PERIOD, item_id: itemId, item_type: "RM", mean_absolute_error: 1, safety_stock_quantity: 3, safety_stock_ratio: 5, z_value_used: 1.65 } });
        await prisma.rMSafetyStock.create({ data: { ...PERIOD, rm_id: oldRmId, mean_absolute_error: 1, safety_stock_quantity: 3, safety_stock_ratio: 5, z_value_used: 1.65 } });
    });
    afterEach(async () => {
        await cleanup();
        await fixture.restoreSetting();
    });

    test("finalize finalizes the item row only and counts one", async () => {
        const result = await finalizeForecastRmPeriod(prisma, PERIOD, ACTOR);

        expect(result.count).toBe(1);
        expect((await rowOf({ item_id: itemId })).status).toBe("FINALIZED");
        expect((await rowOf({ rm_id: oldRmId })).status).toBe("DRAFT");
    });

    test("unfinalize reopens the item row only", async () => {
        await prisma.rMForecast.updateMany({ where: { ...PERIOD }, data: { status: "FINALIZED" } });

        const result = await unfinalizeForecastRmPeriod(prisma, PERIOD, ACTOR);

        expect(result.count).toBe(1);
        expect((await rowOf({ item_id: itemId })).status).toBe("DRAFT");
        expect((await rowOf({ rm_id: oldRmId })).status).toBe("FINALIZED");
    });

    test("period delete removes the item forecast and safety rows only, and counts only the item row", async () => {
        const result = await deleteForecastRmByPeriod(prisma, PERIOD, ACTOR);

        expect(result).toMatchObject({ forecast: 1, safety_stock: 1, skipped_count: 0 });
        expect(await prisma.rMForecast.count({ where: { item_id: itemId, ...PERIOD } })).toBe(0);
        expect(await prisma.rMSafetyStock.count({ where: { item_id: itemId, ...PERIOD } })).toBe(0);
        expect(await prisma.rMForecast.count({ where: { rm_id: oldRmId, ...PERIOD } })).toBe(1);
        expect(await prisma.rMSafetyStock.count({ where: { rm_id: oldRmId, ...PERIOD } })).toBe(1);
    });

    test("period delete keeps a FINALIZED item row and reports it as skipped; the old row still stays", async () => {
        await prisma.rMForecast.updateMany({ where: { item_id: itemId, ...PERIOD }, data: { status: "FINALIZED" } });

        const result = await deleteForecastRmByPeriod(prisma, PERIOD, ACTOR);

        expect(result).toMatchObject({ forecast: 0, skipped_count: 1 });
        expect(await prisma.rMForecast.count({ where: { item_id: itemId, ...PERIOD } })).toBe(1);
        expect(await prisma.rMForecast.count({ where: { rm_id: oldRmId, ...PERIOD } })).toBe(1);
    });

    test("an old RM Work Order of the period never blocks the item period delete", async () => {
        // The allocation guard reads item Work Orders only (BR3); an old Work Order of the same period is not read.
        await prisma.rMWorkOrder.create({ data: { rm_id: oldRmId, ...PERIOD, quantity: 5, created_by: ACTOR } });
        try {
            const result = await deleteForecastRmByPeriod(prisma, PERIOD, ACTOR);
            expect(result.forecast).toBe(1);
        } finally {
            await prisma.rMWorkOrder.deleteMany({ where: { rm_id: oldRmId } });
        }
    });

    test("finalize stores the active buffer percentage on the item row only", async () => {
        await prisma.rmForecastBuffer.create({ data: { name: "RMMS Normal", name_key: "rmms normal", percentage: 15, is_active: true, created_by: "t", updated_by: "t" } });

        await finalizeForecastRmPeriod(prisma, PERIOD, ACTOR);

        expect((await rowOf({ item_id: itemId })).buffer_percentage_snapshot?.toNumber()).toBe(15);
        expect((await rowOf({ rm_id: oldRmId })).buffer_percentage_snapshot).toBeNull();
    });
});
