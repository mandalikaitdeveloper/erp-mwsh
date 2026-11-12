import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import {
    getForecastRm,
    getForecastRmDetail,
} from "../../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { givePairUnit } from "../../../fixtures/pair-unit.js";

const PREFIX = "RMBA-";
const ANCHOR = { month: 10, year: 2026 };
const FORECAST_SETTING_ID = 1;
const monthDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

let previousFgForecastActive: boolean | null = null;
const setMode = async (active: boolean): Promise<void> => {
    await prisma.forecastSetting.upsert({
        where: { id: FORECAST_SETTING_ID },
        create: { id: FORECAST_SETTING_ID, fg_forecast_active: active },
        update: { fg_forecast_active: active },
    });
};

beforeAll(async () => {
    const setting = await prisma.forecastSetting.findUnique({ where: { id: FORECAST_SETTING_ID } });
    previousFgForecastActive = setting?.fg_forecast_active ?? null;
});
afterAll(async () => {
    if (previousFgForecastActive === null) {
        await prisma.forecastSetting.deleteMany({ where: { id: FORECAST_SETTING_ID } });
    } else {
        await prisma.forecastSetting.update({
            where: { id: FORECAST_SETTING_ID },
            data: { fg_forecast_active: previousFgForecastActive },
        });
    }
});

async function cleanup(): Promise<void> {
    await prisma.rmAnchorGroup.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.rMNeedOverride.deleteMany({ where: { rm: { barcode: { startsWith: PREFIX } } } });
    await prisma.rMForecast.deleteMany({ where: { rm: { barcode: { startsWith: PREFIX } } } });
    await prisma.rMStock.deleteMany({ where: { rm: { barcode: { startsWith: PREFIX } } } });
    await prisma.forecast.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.fGRecipeItem.deleteMany({ where: { rm: { barcode: { startsWith: PREFIX } } } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: PREFIX } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.rmForecastBuffer.deleteMany({});
}
beforeEach(async () => {
    await cleanup();
    await setMode(false);
});
afterEach(cleanup);

const seedBuffer = (percentage: number, name = "Normal") =>
    prisma.rmForecastBuffer.create({
        data: { name, name_key: name.toLowerCase(), percentage, is_active: true, created_by: "t", updated_by: "t" },
    });

const seedRm = async (suffix: string, isOthers = false) =>
    prisma.rawMaterial.create({
        data: { barcode: `${PREFIX}${suffix}`, slug: `${PREFIX}${suffix}`.toLowerCase(), name: `RM ${suffix}`, is_others: isOthers },
    });

type RowInput = {
    rmId: string;
    month: number;
    base: number;
    final: number;
    status?: "DRAFT" | "ADJUSTED" | "FINALIZED";
    snapshot?: number | null;
    actionable?: boolean;
    needProduce?: number;
};

const seedRow = (input: RowInput) =>
    prisma.rMForecast.create({
        data: {
            rm_id: input.rmId,
            month: input.month,
            year: ANCHOR.year,
            base_forecast: new Prisma.Decimal(input.base),
            final_forecast: new Prisma.Decimal(input.final),
            status: input.status ?? "DRAFT",
            buffer_percentage_snapshot: input.snapshot === undefined || input.snapshot === null ? null : new Prisma.Decimal(input.snapshot),
            is_actionable: input.actionable ?? input.month === ANCHOR.month,
            need_produce: new Prisma.Decimal(input.needProduce ?? 0),
            forecast_for: monthDate(input.month, ANCHOR.year),
            generated_in: monthDate(input.month, ANCHOR.year),
        },
    });

const seedStock = (rmId: string, qty: number) =>
    prisma.rMStock.create({ data: { rm_id: rmId, location_id: "RMBA-LOC", period_month: monthDate(ANCHOR.month, ANCHOR.year), qty } });

const query = (extra: Record<string, unknown> = {}) => ({
    start_month: ANCHOR.month,
    start_year: ANCHOR.year,
    horizon: 2,
    search: PREFIX,
    ...extra,
});

const listRow = async (suffix: string, extra: Record<string, unknown> = {}) => {
    const result = await getForecastRm(prisma, query(extra));
    const row = result.items.find((item) => item.rm_code === `${PREFIX}${suffix}`);
    if (!row) throw new Error(`row ${suffix} missing`);
    return row;
};

describe("RM forecast buffer on reads", () => {
    test("AA1: M1 final 1,300, buffer_quantity 100, Total Need uses 1,300 (list and detail)", async () => {
        await seedBuffer(10);
        const rm = await seedRm("A1");
        await seedRow({ rmId: rm.id, month: 10, base: 1000, final: 1200 });
        const list = await listRow("A1");
        const detail = await getForecastRmDetail(prisma, rm.slug, 10, 2026, 2);
        for (const row of [list, detail]) {
            const m1 = row.monthly_data[0]!;
            expect(m1.final_forecast).toBe(1300);
            expect(m1.buffer_quantity).toBe(100);
            expect(m1.buffer_percentage).toBe(10);
            expect(row.total_forecast).toBe(1300);
            expect(row.planning?.monthly[0]?.source_need).toBe(1300);
            expect(row.forecast_buffer).toEqual({ name: "Normal", percentage: 10 });
        }
    });

    test("AA2: FG Forecast active leaves the read unchanged and loads no buffer", async () => {
        await setMode(true);
        await seedBuffer(10);
        const rm = await seedRm("A2");
        await seedRow({ rmId: rm.id, month: 10, base: 1000, final: 1200 });
        const row = await getForecastRmDetail(prisma, rm.slug, 10, 2026, 2);
        expect(row.monthly_data[0]!.buffer_quantity ?? 0).toBe(0);
        expect(row.monthly_data[0]!.buffer_percentage ?? null).toBeNull();
        expect(row.forecast_buffer ?? null).toBeNull();
        expect(row.monthly_data[0]!.final_forecast).not.toBe(1300);
    });

    test("AA3: no active buffer keeps every value at the stored number", async () => {
        const rm = await seedRm("A3");
        await seedRow({ rmId: rm.id, month: 10, base: 1000, final: 1200 });
        const row = await listRow("A3");
        expect(row.monthly_data[0]!.final_forecast).toBe(1200);
        expect(row.monthly_data[0]!.buffer_quantity).toBe(0);
        expect(row.monthly_data[0]!.buffer_percentage ?? null).toBeNull();
        expect(row.forecast_buffer ?? null).toBeNull();
        expect(row.planning?.monthly[0]?.source_need).toBe(1200);
    });

    test("AA4 read side: FINALIZED M1 keeps its snapshot, DRAFT M2 follows the active buffer", async () => {
        await seedBuffer(20);
        const rm = await seedRm("A4");
        await seedRow({ rmId: rm.id, month: 10, base: 1000, final: 1200, status: "FINALIZED", snapshot: 10 });
        await seedRow({ rmId: rm.id, month: 11, base: 1000, final: 1200 });
        const row = await listRow("A4");
        expect(row.monthly_data[0]!.final_forecast).toBe(1300);
        expect(row.monthly_data[0]!.buffer_percentage).toBe(10);
        expect(row.monthly_data[1]!.final_forecast).toBe(1400);
        expect(row.monthly_data[1]!.buffer_percentage).toBe(20);
    });

    test("BA4: FINALIZED month with a null snapshot gets no buffer", async () => {
        await seedBuffer(20);
        const rm = await seedRm("A4N");
        await seedRow({ rmId: rm.id, month: 10, base: 1000, final: 1200, status: "FINALIZED", snapshot: null });
        const row = await listRow("A4N");
        expect(row.monthly_data[0]!.final_forecast).toBe(1200);
        expect(row.monthly_data[0]!.buffer_percentage ?? null).toBeNull();
        expect(row.forecast_buffer?.name ?? null).toBeNull();
    });

    test("AA6: an RM in a valid anchor group never gets the buffer", async () => {
        await seedBuffer(10);
        const fg = await prisma.finishGood.create({
            data: { code: `${PREFIX}FG`, slug: `${PREFIX}fg`.toLowerCase(), name: "RMBA FG", is_others: false, status: "ACTIVE", updated_by: "t" },
        });
        const anchor = await seedRm("A6A");
        const member = await prisma.rawMaterial.create({
            data: { barcode: `${PREFIX}A6M`, slug: `${PREFIX}a6m`.toLowerCase(), name: "RM A6M", is_others: false, unit_id: await givePairUnit(fg.id), paired_fg_id: fg.id },
        });
        await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: "t" } });
        await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: member.id, quantity: new Prisma.Decimal(1) } });
        await prisma.rmAnchorGroup.create({
            data: {
                name: `${PREFIX}group`,
                anchor_unit_label: "lembar",
                units_per_pack: 100,
                stock_per_anchor_unit: new Prisma.Decimal(2),
                safety_percentage: new Prisma.Decimal(0),
                items: {
                    create: [
                        { rm_id: anchor.id, role: "ANCHOR" },
                        { rm_id: member.id, role: "MEMBER", yield_per_anchor_unit: new Prisma.Decimal(250) },
                    ],
                },
            },
        });
        for (const month of [10, 11]) {
            await prisma.forecast.create({
                data: {
                    fg_id: fg.id, month, year: 2026,
                    base_forecast: new Prisma.Decimal(500), final_forecast: new Prisma.Decimal(500),
                    model_used: "LINEAR_REGRESSION", status: "DRAFT",
                    forecast_for: monthDate(month, 2026), generated_in: monthDate(month, 2026),
                },
            });
        }
        await seedRow({ rmId: anchor.id, month: 10, base: 1000, final: 1200 });
        const withBuffer = await listRow("A6A");
        const withBufferDetail = await getForecastRmDetail(prisma, anchor.slug, 10, 2026, 2);
        await prisma.rmForecastBuffer.deleteMany({});
        const without = await listRow("A6A");
        const withoutDetail = await getForecastRmDetail(prisma, anchor.slug, 10, 2026, 2);
        expect(withBuffer.planning?.source).toBe("FG_BOM");
        expect(withBuffer.planning?.monthly.map((m) => m.source_need)).toEqual(without.planning?.monthly.map((m) => m.source_need));
        expect(withBuffer.total_need).toBe(without.total_need);
        expect(withBuffer.forecast_buffer ?? null).toBeNull();
        expect(withBuffer.monthly_data[0]!.buffer_percentage ?? null).toBeNull();
        expect(withBuffer.monthly_data.map((m) => m.final_forecast)).toEqual(without.monthly_data.map((m) => m.final_forecast));
        expect(withBufferDetail.planning?.source).toBe("FG_BOM");
        expect(withBufferDetail.monthly_data.map((m) => m.final_forecast)).toEqual(withoutDetail.monthly_data.map((m) => m.final_forecast));
        expect(withBufferDetail.planning?.monthly.map((m) => m.source_need)).toEqual(withoutDetail.planning?.monthly.map((m) => m.source_need));
        expect(withBufferDetail.forecast_buffer ?? null).toBeNull();
        await prisma.forecast.deleteMany({ where: { fg_id: fg.id } });
        await prisma.fGRecipeItem.deleteMany({ where: { fg_id: fg.id } });
        await prisma.fGRecipe.deleteMany({ where: { fg_id: fg.id } });
        await prisma.rawMaterial.updateMany({ where: { id: member.id }, data: { paired_fg_id: null } });
        await prisma.finishGood.deleteMany({ where: { id: fg.id } });
    });

    test("AA7: Others RM get the buffer like a regular RM_ENGINE RM, mapper totals buffered", async () => {
        await seedBuffer(10);
        const rm = await seedRm("A7", true);
        await seedRow({ rmId: rm.id, month: 10, base: 1000, final: 1200 });
        const result = await getForecastRm(prisma, query({ is_others: true }));
        const row = result.items.find((item) => item.rm_code === `${PREFIX}A7`)!;
        expect(row.monthly_data[0]!.final_forecast).toBe(1300);
        expect(row.total_forecast).toBe(1300);
        expect(row.forecast_buffer).toEqual({ name: "Normal", percentage: 10 });
    });

    test.each(["%", "_"])("F1: Others list sorted by need_produce treats search %p as a literal", async (search) => {
        await seedBuffer(10);
        const rm = await seedRm("F1", true);
        await seedRow({ rmId: rm.id, month: 10, base: 1000, final: 1200 });
        const plain = await getForecastRm(prisma, query({ is_others: true, sortBy: "need_produce" }));
        expect(plain.items.some((item) => item.rm_code === `${PREFIX}F1`)).toBe(true);
        const result = await getForecastRm(prisma, query({ is_others: true, sortBy: "need_produce", search }));
        expect(result.items).toHaveLength(0);
        expect(result.total).toBe(0);
    });

    test("AA8: a planning override replaces the need; monthly final keeps the buffered value", async () => {
        await seedBuffer(10);
        const rm = await seedRm("A8");
        await seedRow({ rmId: rm.id, month: 10, base: 1000, final: 1200 });
        await prisma.rMNeedOverride.create({
            data: { rm_id: rm.id, month: 10, year: 2026, quantity: new Prisma.Decimal(400), created_by: "t", updated_by: "t" },
        });
        const row = await listRow("A8");
        expect(row.planning?.monthly[0]?.override_need).toBe(400);
        expect(row.planning?.monthly[0]?.effective_need).toBe(400);
        expect(row.monthly_data[0]!.final_forecast).toBe(1300);
    });

    test("AA9: need_produce is live from the buffered M1 final", async () => {
        await seedBuffer(10);
        const rm = await seedRm("A9");
        await seedRow({ rmId: rm.id, month: 10, base: 1000, final: 1200, needProduce: 200 });
        await seedStock(rm.id, 1000);
        const row = await listRow("A9");
        expect(row.need_produce).toBe(300);
    });

    test("BA7: a not-actionable M1 keeps the stored need_produce", async () => {
        await seedBuffer(10);
        const rm = await seedRm("A9N");
        await seedRow({ rmId: rm.id, month: 10, base: 1000, final: 1200, needProduce: 0, actionable: false });
        await seedStock(rm.id, 100);
        const row = await listRow("A9N");
        expect(row.need_produce).toBe(0);
    });

    test("BA9: a month without a row buffers its preview final", async () => {
        await seedBuffer(10);
        const rm = await seedRm("B9");
        await seedRow({ rmId: rm.id, month: 10, base: 1000, final: 1000 });
        // Month 11 has no row: preview base is 0, so nothing is added and nothing breaks.
        const row = await listRow("B9");
        const m2 = row.monthly_data[1]!;
        expect(m2.final_forecast).toBe(0);
        expect(m2.buffer_quantity).toBe(0);
    });

    test("BA6 horizon 1: sourceMonthly holds the buffered M2, so Total Need follows it", async () => {
        await seedBuffer(10);
        const rm = await seedRm("H1");
        await seedRow({ rmId: rm.id, month: 10, base: 1000, final: 1000 });
        await seedRow({ rmId: rm.id, month: 11, base: 1000, final: 1000 });
        const row = await listRow("H1", { horizon: 1 });
        expect(row.planning?.monthly).toHaveLength(1);
        expect(row.planning?.monthly[0]?.source_need).toBe(1100);
        // Total need horizon 2 reads M2 from sourceMonthly: both months buffered, 2,200.
        const wide = await listRow("H1", { horizon: 2 });
        expect(wide.planning?.total_need).toBe(2200);
    });

    test("AB8: 999.99% on a large base stays inside the numeric bounds", async () => {
        await seedBuffer(999.99);
        const rm = await seedRm("B8");
        await seedRow({ rmId: rm.id, month: 10, base: 9_000_000_000, final: 9_000_000_000 });
        const row = await listRow("B8");
        expect(Number.isFinite(row.monthly_data[0]!.final_forecast)).toBe(true);
        expect(row.monthly_data[0]!.buffer_percentage).toBe(999.99);
    });

    test("N2: one buffer query per list request, none while FG Forecast is active", async () => {
        await seedBuffer(10);
        const rmA = await seedRm("Q1");
        const rmB = await seedRm("Q2");
        await seedRow({ rmId: rmA.id, month: 10, base: 100, final: 100 });
        await seedRow({ rmId: rmB.id, month: 10, base: 100, final: 100 });
        let bufferQueries = 0;
        const counting = new Proxy(prisma, {
            get(target, prop) {
                if (prop === "rmForecastBuffer") {
                    return {
                        findFirst: (args: Parameters<typeof prisma.rmForecastBuffer.findFirst>[0]) => {
                            bufferQueries += 1;
                            return target.rmForecastBuffer.findFirst(args);
                        },
                    };
                }
                const value = Reflect.get(target, prop, target) as unknown;
                return typeof value === "function" ? value.bind(target) : value;
            },
        });
        await getForecastRm(counting, query());
        expect(bufferQueries).toBe(1);
        await setMode(true);
        await getForecastRm(counting, query());
        expect(bufferQueries).toBe(1);
    });
});
