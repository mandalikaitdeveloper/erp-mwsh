import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { run, updateManual, upsertSafetyRatio } from "../../modules/application/forecast/forecast.service.js";

const ACTOR = "forecast.percentage@test.local";
const PREFIX = "FP-SVC-";
const CHANNEL = "FP_SVC_";

async function cleanup() {
    await prisma.forecast.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.fGSafetyStock.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.fGIssuance.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.forecastGroup.deleteMany({ where: { name_key: { startsWith: "TEST-PCT-" } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: CHANNEL } } });
}

async function createFg(suffix: string, edar: number, safety: number) {
    const fg = await prisma.finishGood.create({
        data: { code: `${PREFIX}${suffix}`, slug: `${PREFIX}${suffix}`.toLowerCase(), name: `Pct ${suffix}`, updated_by: ACTOR },
    });
    await prisma.finishGoodForecastParam.create({
        data: { fg_id: fg.id, z_value: 1.65, lead_time: 30, distribution_percentage: edar, safety_percentage: safety },
    });
    return fg;
}

async function setPercentages(rows: Array<{ year: number; month: number; value: number }>) {
    for (const row of rows) {
        await prisma.forecastPercentage.upsert({
            where: { year_month: { year: row.year, month: row.month } },
            update: { value: row.value },
            create: { year: row.year, month: row.month, value: row.value },
        });
    }
}

async function setMethod(forecast_method: "MODEL" | "PERCENTAGE", fg_forecast_active = true) {
    await prisma.forecastSetting.upsert({
        where: { id: 1 },
        update: { forecast_method, fg_forecast_active, sales_history_months: 3, safety_window_months: 4 },
        create: { id: 1, forecast_method, fg_forecast_active, sales_history_months: 3, safety_window_months: 4 },
    });
}

beforeEach(cleanup);
afterEach(async () => {
    await cleanup();
    await setMethod("MODEL");
    await prisma.forecastPercentage.deleteMany({ where: { OR: [{ year: 2026, month: 1 }, { year: 2026, month: 2 }] } });
});

describe("runForecast — PERCENTAGE", () => {
    test("writes gross base, net final, result marker and per-period safety", async () => {
        const group = await prisma.forecastGroup.create({ data: { name: "Pct", name_key: "TEST-PCT-MAIN" } });
        const ext = await createFg("MB-EXT", 60, 25);
        const parfum = await createFg("MB-PARFUM", 40, 25);
        const atom = await createFg("ATOM", 0, 0);
        for (const [fg, role] of [[ext, "MAIN_BOTTLE"], [parfum, "MAIN_BOTTLE"], [atom, "ATOMIZER"]] as const) {
            await prisma.finishGoodForecastParam.update({
                where: { fg_id: fg.id },
                data: { forecast_group_id: group.id, forecast_role: role },
            });
        }
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL}1`, name: "Pct", created_by: ACTOR } });
        // avg_ext = 4500, avg_parfum = 3000 over 3 months ending 2025-12.
        await prisma.fGIssuance.createMany({ data: [
            { fg_id: ext.id, channel_id: channel.id, year: 2025, month: 10, qty: 4500, created_by: ACTOR },
            { fg_id: ext.id, channel_id: channel.id, year: 2025, month: 11, qty: 4500, created_by: ACTOR },
            { fg_id: ext.id, channel_id: channel.id, year: 2025, month: 12, qty: 4500, created_by: ACTOR },
            { fg_id: parfum.id, channel_id: channel.id, year: 2025, month: 10, qty: 3000, created_by: ACTOR },
            { fg_id: parfum.id, channel_id: channel.id, year: 2025, month: 11, qty: 3000, created_by: ACTOR },
            { fg_id: parfum.id, channel_id: channel.id, year: 2025, month: 12, qty: 3000, created_by: ACTOR },
            { fg_id: atom.id, channel_id: channel.id, year: 2025, month: 12, qty: 9999, created_by: ACTOR },
        ] });
        await prisma.fGStock.create({ data: { fg_id: ext.id, location_id: "WH-1", period_month: new Date("2026-01-01T00:00:00.000Z"), qty: 5000 } });
        await setPercentages([{ year: 2026, month: 1, value: -5 }, { year: 2026, month: 2, value: 3 }]);
        await setMethod("PERCENTAGE", true);

        const result = await run({ fg_slug: ext.slug, start_month: 1, start_year: 2026, horizon: 2 }, ACTOR);
        expect(result.processed_record_count).toBe(6);
        expect(result.processed_fg_count).toBe(3);

        const rows = await prisma.forecast.findMany({
            where: { fg: { code: { startsWith: PREFIX } } },
            orderBy: [{ fg_id: "asc" }, { month: "asc" }],
        });
        const byFg = (id: string) => rows.filter((r) => r.fg_id === id).map((r) => r);
        const extRows = byFg(ext.id);
        expect(extRows.map((r) => Number(r.base_forecast))).toEqual([4275, 4403.25]);
        expect(extRows.map((r) => Number(r.final_forecast))).toEqual([0, 3678.25]);
        expect(extRows.map((r) => r.model_used)).toEqual(["PERCENTAGE", "PERCENTAGE"]);
        expect(extRows.map((r) => r.mape)).toEqual([null, null]);
        expect(extRows.map((r) => Number(r.absolute_error ?? 0))).toEqual([0, 0]);
        expect(extRows[0]!.need_produce.toNumber()).toBe(0);
        expect(extRows[1]!.need_produce.toNumber()).toBe(0);
        const atomRows = byFg(atom.id);
        expect(atomRows.map((r) => Number(r.base_forecast))).toEqual([7125, 7338.75]);

        const safety = await prisma.fGSafetyStock.findMany({ where: { fg_id: ext.id } });
        expect(safety).toHaveLength(2);
        expect(safety.every((s) => Number(s.safety_stock_ratio) === 0)).toBe(true);
        expect(safety.every((s) => Number(s.mean_absolute_error) === 0)).toBe(true);
        expect(Number(safety[0]!.safety_stock_quantity)).toBeGreaterThan(0);
    });

    test("need_produce on M1 equals net final when stock does not cover it", async () => {
        const group = await prisma.forecastGroup.create({ data: { name: "Pct", name_key: "TEST-PCT-NEED" } });
        const mb = await createFg("MB-NEED", 100, 0);
        await prisma.finishGoodForecastParam.update({
            where: { fg_id: mb.id },
            data: { forecast_group_id: group.id, forecast_role: "MAIN_BOTTLE" },
        });
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL}2`, name: "Pct", created_by: ACTOR } });
        await prisma.fGIssuance.createMany({ data: [10, 11, 12].map((month) => ({ fg_id: mb.id, channel_id: channel.id, year: 2025, month, qty: 1000, created_by: ACTOR })) });
        await prisma.fGStock.create({ data: { fg_id: mb.id, location_id: "WH-1", period_month: new Date("2026-01-01T00:00:00.000Z"), qty: 300 } });
        await setPercentages([{ year: 2026, month: 1, value: 0 }]);
        await setMethod("PERCENTAGE", true);

        await run({ fg_slug: mb.slug, start_month: 1, start_year: 2026, horizon: 1 }, ACTOR);
        const row = await prisma.forecast.findFirstOrThrow({ where: { fg_id: mb.id } });
        expect(Number(row.base_forecast)).toBe(1000);
        expect(Number(row.final_forecast)).toBe(700);
        expect(row.need_produce.toNumber()).toBe(700);
    });

    test("does not overwrite a FINALIZED month", async () => {
        const group = await prisma.forecastGroup.create({ data: { name: "Pct", name_key: "TEST-PCT-FIN" } });
        const mb = await createFg("MB-FIN", 100, 0);
        await prisma.finishGoodForecastParam.update({
            where: { fg_id: mb.id },
            data: { forecast_group_id: group.id, forecast_role: "MAIN_BOTTLE" },
        });
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL}3`, name: "Pct", created_by: ACTOR } });
        await prisma.fGIssuance.createMany({ data: [10, 11, 12].map((month) => ({ fg_id: mb.id, channel_id: channel.id, year: 2025, month, qty: 1000, created_by: ACTOR })) });
        await prisma.forecast.create({ data: {
            fg_id: mb.id, month: 1, year: 2026, base_forecast: 111, final_forecast: 111,
            status: "FINALIZED", model_used: "LINEAR_REGRESSION", need_produce: 111,
            forecast_for: new Date("2026-01-01T00:00:00.000Z"), generated_in: new Date("2025-12-01T00:00:00.000Z"),
        } });
        await setPercentages([{ year: 2026, month: 1, value: 0 }]);
        await setMethod("PERCENTAGE", true);

        await run({ fg_slug: mb.slug, start_month: 1, start_year: 2026, horizon: 1 }, ACTOR);
        const row = await prisma.forecast.findFirstOrThrow({ where: { fg_id: mb.id, month: 1 } });
        expect(Number(row.base_forecast)).toBe(111);
        expect(row.status).toBe("FINALIZED");
        expect(row.model_used).toBe("LINEAR_REGRESSION");
    });

    test("a targeted FG run recalculates its whole group", async () => {
        const group = await prisma.forecastGroup.create({ data: { name: "Pct", name_key: "TEST-PCT-TARGET" } });
        const ext = await createFg("T-EXT", 60, 0);
        const parfum = await createFg("T-PARFUM", 40, 0);
        for (const [fg, role] of [[ext, "MAIN_BOTTLE"], [parfum, "MAIN_BOTTLE"]] as const) {
            await prisma.finishGoodForecastParam.update({
                where: { fg_id: fg.id },
                data: { forecast_group_id: group.id, forecast_role: role },
            });
        }
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL}4`, name: "Pct", created_by: ACTOR } });
        await prisma.fGIssuance.createMany({ data: [10, 11, 12].flatMap((month) => [
            { fg_id: ext.id, channel_id: channel.id, year: 2025, month, qty: 600, created_by: ACTOR },
            { fg_id: parfum.id, channel_id: channel.id, year: 2025, month, qty: 400, created_by: ACTOR },
        ]) });
        await setPercentages([{ year: 2026, month: 1, value: 0 }]);
        await setMethod("PERCENTAGE", true);

        await run({ fg_slug: ext.slug, start_month: 1, start_year: 2026, horizon: 1 }, ACTOR);
        const written = await prisma.forecast.findMany({ where: { fg: { code: { startsWith: PREFIX } } } });
        expect(written).toHaveLength(2);
        expect(written.map((r) => Number(r.base_forecast)).sort((a, b) => a - b)).toEqual([400, 600]);
    });

    test("PERCENTAGE with inactive FG forecast falls back to MODEL", async () => {
        const fg = await createFg("FALLBACK", 100, 0);
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL}5`, name: "Pct", created_by: ACTOR } });
        await prisma.fGIssuance.createMany({ data: [10, 11, 12].map((month) => ({ fg_id: fg.id, channel_id: channel.id, year: 2025, month, qty: 100, created_by: ACTOR })) });
        await setMethod("PERCENTAGE", false);

        await run({ fg_slug: fg.slug, start_month: 1, start_year: 2026, horizon: 1 }, ACTOR);
        const row = await prisma.forecast.findFirstOrThrow({ where: { fg_id: fg.id } });
        expect(row.model_used).not.toBe("PERCENTAGE");
    });

    test("rejects manual final/ratio and safety-ratio edits on a PERCENTAGE row", async () => {
        const group = await prisma.forecastGroup.create({ data: { name: "Pct", name_key: "TEST-PCT-GUARD" } });
        const mb = await createFg("MB-GUARD", 100, 10);
        await prisma.finishGoodForecastParam.update({
            where: { fg_id: mb.id },
            data: { forecast_group_id: group.id, forecast_role: "MAIN_BOTTLE" },
        });
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL}7`, name: "Pct", created_by: ACTOR } });
        await prisma.fGIssuance.createMany({ data: [10, 11, 12].map((month) => ({ fg_id: mb.id, channel_id: channel.id, year: 2025, month, qty: 1000, created_by: ACTOR })) });
        await setPercentages([{ year: 2026, month: 1, value: 0 }]);
        await setMethod("PERCENTAGE", true);
        await run({ fg_slug: mb.slug, start_month: 1, start_year: 2026, horizon: 1 }, ACTOR);

        await expect(updateManual({ fg_slug: mb.slug, month: 1, year: 2026, final_forecast: 500 }, ACTOR))
            .rejects.toHaveProperty("statusCode", 409);
        await expect(updateManual({ fg_slug: mb.slug, month: 1, year: 2026, additional_ratio: 5 }, ACTOR))
            .rejects.toHaveProperty("statusCode", 409);
        await expect(upsertSafetyRatio({ fg_slug: mb.slug, month: 1, year: 2026, add_ss_ratio: 5 }, ACTOR))
            .rejects.toHaveProperty("statusCode", 409);
    });

    test("missing M1 growth writes nothing and explains why", async () => {
        const group = await prisma.forecastGroup.create({ data: { name: "Pct", name_key: "TEST-PCT-NOGROW" } });
        const mb = await createFg("MB-NOGROW", 100, 0);
        await prisma.finishGoodForecastParam.update({
            where: { fg_id: mb.id },
            data: { forecast_group_id: group.id, forecast_role: "MAIN_BOTTLE" },
        });
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL}6`, name: "Pct", created_by: ACTOR } });
        await prisma.fGIssuance.createMany({ data: [10, 11, 12].map((month) => ({ fg_id: mb.id, channel_id: channel.id, year: 2025, month, qty: 1000, created_by: ACTOR })) });
        await setMethod("PERCENTAGE", true);

        const result = await run({ fg_slug: mb.slug, start_month: 1, start_year: 2026, horizon: 1 }, ACTOR);
        expect(result.processed_record_count).toBe(0);
        expect(result.skipped_details?.some((d) => d.reason === "GROWTH_NOT_CONFIGURED")).toBe(true);
        expect(await prisma.forecast.count({ where: { fg_id: mb.id } })).toBe(0);
    });
});
