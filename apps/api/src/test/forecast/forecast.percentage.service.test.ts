import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { itemForecastFixture } from "./fixtures/item-forecast.fixture.js";
import { run, get, detail, finalize, exportCsv, updateManual, upsertSafetyRatio } from "../../modules/application/forecast/forecast.service.js";

const ACTOR = "forecast.percentage@test.local";
const PREFIX = "FP-SVC-";
const CHANNEL = "FP_SVC_";

const fixture = itemForecastFixture({ prefix: PREFIX });
let warehouseId: string | undefined;

async function cleanup() {
    warehouseId = undefined;
    await fixture.cleanup();
    await prisma.forecastGroup.deleteMany({ where: { name_key: { startsWith: "TEST-PCT-" } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: CHANNEL } } });
}

async function createFg(suffix: string, edar: number, safety: number) {
    const item = await fixture.createFgItem({ suffix, withParam: false });
    await prisma.finishGoodForecastParam.create({
        data: { item_id: item.id, item_type: "FG", z_value: 1.65, lead_time: 30, distribution_percentage: edar, safety_percentage: safety },
    });
    return item;
}

// Live GOOD stock at one live Warehouse (S8 BR3, ADR 0023); the old tests wrote one month row.
async function setStock(itemId: string, qty: number) {
    warehouseId ??= (await fixture.createWarehouse("main")).id;
    await fixture.setWarehouseStock(itemId, warehouseId, qty);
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
    test("writes gross base and final, result marker and per-period safety", async () => {
        const group = await prisma.forecastGroup.create({ data: { name: "Pct", name_key: "TEST-PCT-MAIN" } });
        const ext = await createFg("MB-EXT", 60, 25);
        const parfum = await createFg("MB-PARFUM", 40, 25);
        const atom = await createFg("ATOM", 0, 0);
        for (const [fg, role] of [[ext, "MAIN_BOTTLE"], [parfum, "MAIN_BOTTLE"], [atom, "ATOMIZER"]] as const) {
            await prisma.finishGoodForecastParam.update({
                where: { item_id: fg.id, item_type: "FG" },
                data: { forecast_group_id: group.id, forecast_role: role },
            });
        }
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL}1`, name: "Pct", created_by: ACTOR } });
        // avg_ext = 4500, avg_parfum = 3000 over 3 months ending 2025-12.
        await prisma.itemIssuance.createMany({ data: [
            { item_id: ext.id, item_type: "FG", channel_id: channel.id, year: 2025, month: 10, qty: 4500, created_by: ACTOR },
            { item_id: ext.id, item_type: "FG", channel_id: channel.id, year: 2025, month: 11, qty: 4500, created_by: ACTOR },
            { item_id: ext.id, item_type: "FG", channel_id: channel.id, year: 2025, month: 12, qty: 4500, created_by: ACTOR },
            { item_id: parfum.id, item_type: "FG", channel_id: channel.id, year: 2025, month: 10, qty: 3000, created_by: ACTOR },
            { item_id: parfum.id, item_type: "FG", channel_id: channel.id, year: 2025, month: 11, qty: 3000, created_by: ACTOR },
            { item_id: parfum.id, item_type: "FG", channel_id: channel.id, year: 2025, month: 12, qty: 3000, created_by: ACTOR },
            { item_id: atom.id, item_type: "FG", channel_id: channel.id, year: 2025, month: 12, qty: 9999, created_by: ACTOR },
        ] });
        await setStock(ext.id, 5000);
        await setPercentages([{ year: 2026, month: 1, value: -5 }, { year: 2026, month: 2, value: 3 }]);
        await setMethod("PERCENTAGE", true);

        const result = await run({ item_id: ext.id, start_month: 1, start_year: 2026, horizon: 2 }, ACTOR);
        expect(result.processed_record_count).toBe(6);
        expect(result.processed_fg_count).toBe(3);

        const rows = await prisma.forecast.findMany({
            where: { item: { sku: { startsWith: PREFIX } } },
            orderBy: [{ item_id: "asc" }, { month: "asc" }],
        });
        const byFg = (id: string) => rows.filter((r) => r.item_id === id).map((r) => r);
        const extRows = byFg(ext.id);
        expect(extRows.map((r) => Number(r.base_forecast))).toEqual([4275, 4403.25]);
        expect(extRows.map((r) => Number(r.final_forecast))).toEqual([4275, 4403.25]);
        expect(extRows.map((r) => r.model_used)).toEqual(["PERCENTAGE", "PERCENTAGE"]);
        expect(extRows.map((r) => r.mape)).toEqual([null, null]);
        expect(extRows.map((r) => r.absolute_error)).toEqual([null, null]);
        expect(extRows[0]!.need_produce.toNumber()).toBe(0);
        expect(extRows[1]!.need_produce.toNumber()).toBe(0);
        const atomRows = byFg(atom.id);
        expect(atomRows.map((r) => Number(r.base_forecast))).toEqual([7125, 7338.75]);

        const safety = await prisma.fGSafetyStock.findMany({ where: { item_id: ext.id, item_type: "FG" } });
        expect(safety).toHaveLength(2);
        expect(safety.every((s) => Number(s.safety_stock_ratio) === 0)).toBe(true);
        expect(safety.every((s) => Number(s.mean_absolute_error) === 0)).toBe(true);
        expect(Number(safety[0]!.safety_stock_quantity)).toBeGreaterThan(0);
    });

    test("persists gross final and legacy M1 Need Produce when stock does not cover it", async () => {
        const group = await prisma.forecastGroup.create({ data: { name: "Pct", name_key: "TEST-PCT-NEED" } });
        const mb = await createFg("MB-NEED", 100, 0);
        await prisma.finishGoodForecastParam.update({
            where: { item_id: mb.id, item_type: "FG" },
            data: { forecast_group_id: group.id, forecast_role: "MAIN_BOTTLE" },
        });
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL}2`, name: "Pct", created_by: ACTOR } });
        await prisma.itemIssuance.createMany({ data: [10, 11, 12].map((month) => ({ item_id: mb.id, item_type: "FG", channel_id: channel.id, year: 2025, month, qty: 1000, created_by: ACTOR })) });
        await setStock(mb.id, 300);
        await setPercentages([{ year: 2026, month: 1, value: 0 }]);
        await setMethod("PERCENTAGE", true);

        await run({ item_id: mb.id, start_month: 1, start_year: 2026, horizon: 1 }, ACTOR);
        const row = await prisma.forecast.findFirstOrThrow({ where: { item_id: mb.id, item_type: "FG" } });
        expect(Number(row.base_forecast)).toBe(1000);
        expect(Number(row.final_forecast)).toBe(1000);
        expect(row.need_produce.toNumber()).toBe(700);
        const csv = (await exportCsv({ search: mb.sku, start_month: 1, start_year: 2026, horizon: 1 })).toString("utf8");
        const [header, values] = csv.trim().split("\r\n");
        const columns = header!.replace(/^\uFEFF/, "").split(",");
        const cells = values!.split(",");
        expect(cells[columns.indexOf("NEED_PRODUCE")]).toBe("700");
        expect(cells[columns.indexOf("RECOMMENDATION_QUANTITY")]).toBe("700");
    });

    test("captures percentage parameters per period and preserves finalized results across both engine modes", async () => {
        const group = await prisma.forecastGroup.create({ data: { name: "History", name_key: "TEST-PCT-HISTORY" } });
        const first = await createFg("HISTORY-A", 60, 25);
        const second = await createFg("HISTORY-B", 40, 10);
        for (const [fg, reference] of [[first, 50], [second, 50]] as const) {
            await prisma.finishGoodForecastParam.update({ where: { item_id: fg.id, item_type: "FG" }, data: { forecast_group_id: group.id, forecast_role: "MAIN_BOTTLE", reference_distribution_percentage: reference } });
        }
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL}HISTORY`, name: "History", created_by: ACTOR } });
        await prisma.itemIssuance.createMany({ data: [first, second].flatMap((fg) => [10, 11, 12].map((month) => ({ item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month, qty: 1000, created_by: ACTOR }))) });
        await setPercentages([{ year: 2026, month: 1, value: 0 }, { year: 2026, month: 2, value: 0 }]);
        await setMethod("PERCENTAGE", true);
        await run({ item_id: first.id, start_month: 1, start_year: 2026, horizon: 2 }, ACTOR);
        await finalize({ month: 1, year: 2026 }, ACTOR);
        const locked = await prisma.forecast.findFirstOrThrow({ where: { item_id: first.id, item_type: "FG", month: 1 } });
        const lockedSafety = await prisma.fGSafetyStock.findFirstOrThrow({ where: { item_id: first.id, item_type: "FG", month: 1 } });
        await prisma.finishGoodForecastParam.update({ where: { item_id: first.id, item_type: "FG" }, data: { distribution_percentage: 70, reference_distribution_percentage: 55, safety_percentage: 15 } });
        await prisma.finishGoodForecastParam.update({ where: { item_id: second.id, item_type: "FG" }, data: { distribution_percentage: 30, reference_distribution_percentage: 45 } });
        const unlocked = await detail(first.id, 2, 2026, 1);
        expect(unlocked).toMatchObject({ distribution_percentage: 70, reference_distribution_percentage: 55, safety_percentage: 15 });
        expect(unlocked.percentage_snapshot_available).toBeUndefined();
        for (const forecast_method of ["PERCENTAGE", "MODEL"] as const) {
            await setMethod(forecast_method, true);
            await run({ item_id: first.id, start_month: 1, start_year: 2026, horizon: 2 }, ACTOR);
            const historical = await detail(first.id, 1, 2026, 2);
            expect(historical.distribution_percentage).toBe(60);
            expect(historical.reference_distribution_percentage).toBe(50);
            expect(historical.safety_percentage).toBe(25);
            expect(historical.percentage_snapshot_available).toBe(true);
            expect(await prisma.forecast.findFirstOrThrow({ where: { item_id: first.id, item_type: "FG", month: 1 } })).toEqual(locked);
            expect(await prisma.fGSafetyStock.findFirstOrThrow({ where: { item_id: first.id, item_type: "FG", month: 1 } })).toEqual(lockedSafety);
            if (forecast_method === "PERCENTAGE") {
                const next = await detail(first.id, 2, 2026, 1);
                expect(next.distribution_percentage).toBe(70);
                expect(next.reference_distribution_percentage).toBe(55);
                expect(next.safety_percentage).toBe(15);
                const list = await get({ search: first.sku, start_month: 1, start_year: 2026, horizon: 2 });
                expect(list.items[0]?.distribution_percentage).toBe(60);
                const csv = (await exportCsv({ search: first.sku, start_month: 1, start_year: 2026, horizon: 2, export_columns: "distribution_percentage,reference_distribution_percentage,safety_percentage", export_mode: "PURE" })).toString("utf8");
                expect(csv).toContain("60,50,25");
            }
        }
    });

    test("finalize captures displayed Master percentages for old drafts and remains idempotent", async () => {
        const fg = await createFg("FINALIZE-SNAPSHOT", 60, 25);
        await prisma.finishGoodForecastParam.update({ where: { item_id: fg.id, item_type: "FG" }, data: { reference_distribution_percentage: 50 } });
        await prisma.forecast.create({ data: {
            item_id: fg.id, item_type: "FG", month: 1, year: 2026, base_forecast: 111, final_forecast: 111,
            status: "DRAFT", model_used: "PERCENTAGE", need_produce: 111,
            forecast_for: new Date("2026-01-01T00:00:00.000Z"), generated_in: new Date("2025-12-01T00:00:00.000Z"),
        } });
        expect((await get({ start_month: 1, start_year: 2026, search: "not-found", take: 1 })).period_finalized).toBe(false);
        expect((await finalize({ month: 1, year: 2026 }, ACTOR)).count).toBeGreaterThan(0);
        const locked = await prisma.forecast.findFirstOrThrow({ where: { item_id: fg.id, item_type: "FG", month: 1 } });
        expect(Number(locked.distribution_percentage_snapshot)).toBe(60);
        expect(Number(locked.reference_distribution_percentage_snapshot)).toBe(50);
        expect(Number(locked.safety_percentage_snapshot)).toBe(25);
        await prisma.finishGoodForecastParam.update({ where: { item_id: fg.id, item_type: "FG" }, data: { distribution_percentage: 70, reference_distribution_percentage: 55, safety_percentage: 15 } });
        expect((await finalize({ month: 1, year: 2026 }, ACTOR)).count).toBe(0);
        expect((await get({ start_month: 1, start_year: 2026, search: "not-found", take: 1 })).period_finalized).toBe(true);
        expect(await prisma.forecast.findFirstOrThrow({ where: { item_id: fg.id, item_type: "FG", month: 1 } })).toEqual(locked);
        expect(await detail(fg.id, 1, 2026, 1)).toMatchObject({ distribution_percentage: 60,
            reference_distribution_percentage: 50, safety_percentage: 25, percentage_snapshot_available: true });
    });

    test("does not overwrite a FINALIZED month", async () => {
        const group = await prisma.forecastGroup.create({ data: { name: "Pct", name_key: "TEST-PCT-FIN" } });
        const mb = await createFg("MB-FIN", 100, 0);
        await prisma.finishGoodForecastParam.update({
            where: { item_id: mb.id, item_type: "FG" },
            data: { forecast_group_id: group.id, forecast_role: "MAIN_BOTTLE" },
        });
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL}3`, name: "Pct", created_by: ACTOR } });
        await prisma.itemIssuance.createMany({ data: [10, 11, 12].map((month) => ({ item_id: mb.id, item_type: "FG", channel_id: channel.id, year: 2025, month, qty: 1000, created_by: ACTOR })) });
        await prisma.forecast.create({ data: {
            item_id: mb.id, item_type: "FG", month: 1, year: 2026, base_forecast: 111, final_forecast: 111,
            status: "FINALIZED", model_used: "LINEAR_REGRESSION", need_produce: 111,
            forecast_for: new Date("2026-01-01T00:00:00.000Z"), generated_in: new Date("2025-12-01T00:00:00.000Z"),
        } });
        await setPercentages([{ year: 2026, month: 1, value: 0 }]);
        await setMethod("PERCENTAGE", true);

        const before = await prisma.forecast.findFirstOrThrow({ where: { item_id: mb.id, item_type: "FG", month: 1 } });
        for (const method of ["PERCENTAGE", "MODEL"] as const) {
            await setMethod(method, true);
            await run({ item_id: mb.id, start_month: 1, start_year: 2026, horizon: 1 }, ACTOR);
            const row = await prisma.forecast.findFirstOrThrow({ where: { item_id: mb.id, item_type: "FG", month: 1 } });
            expect(row).toEqual(before);
            expect(await prisma.fGSafetyStock.count({ where: { item_id: mb.id, item_type: "FG", month: 1, year: 2026 } })).toBe(0);
        }
    });

    test("a targeted FG run recalculates its whole group", async () => {
        const group = await prisma.forecastGroup.create({ data: { name: "Pct", name_key: "TEST-PCT-TARGET" } });
        const ext = await createFg("T-EXT", 60, 0);
        const parfum = await createFg("T-PARFUM", 40, 0);
        for (const [fg, role] of [[ext, "MAIN_BOTTLE"], [parfum, "MAIN_BOTTLE"]] as const) {
            await prisma.finishGoodForecastParam.update({
                where: { item_id: fg.id, item_type: "FG" },
                data: { forecast_group_id: group.id, forecast_role: role },
            });
        }
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL}4`, name: "Pct", created_by: ACTOR } });
        await prisma.itemIssuance.createMany({ data: [10, 11, 12].flatMap((month) => [
            { item_id: ext.id, item_type: "FG", channel_id: channel.id, year: 2025, month, qty: 600, created_by: ACTOR },
            { item_id: parfum.id, item_type: "FG", channel_id: channel.id, year: 2025, month, qty: 400, created_by: ACTOR },
        ]) });
        await setPercentages([{ year: 2026, month: 1, value: 0 }]);
        await setMethod("PERCENTAGE", true);

        await run({ item_id: ext.id, start_month: 1, start_year: 2026, horizon: 1 }, ACTOR);
        const written = await prisma.forecast.findMany({ where: { item: { sku: { startsWith: PREFIX } } } });
        expect(written).toHaveLength(2);
        expect(written.map((r) => Number(r.base_forecast)).sort((a, b) => a - b)).toEqual([400, 600]);
    });

    test("PERCENTAGE with inactive FG forecast falls back to MODEL", async () => {
        const fg = await createFg("FALLBACK", 100, 0);
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL}5`, name: "Pct", created_by: ACTOR } });
        await prisma.itemIssuance.createMany({ data: [10, 11, 12].map((month) => ({ item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month, qty: 100, created_by: ACTOR })) });
        await setMethod("PERCENTAGE", false);

        const result = await run({ item_id: fg.id, start_month: 1, start_year: 2026, horizon: 1 }, ACTOR);
        const row = await prisma.forecast.findFirstOrThrow({ where: { item_id: fg.id, item_type: "FG" } });
        expect(row.model_used).not.toBe("PERCENTAGE");
        expect(result.message).toContain("MODEL");
        expect(result.message).toContain("FG forecast tidak aktif");
    });

    test("rejects manual final/ratio and safety-ratio edits on a PERCENTAGE row", async () => {
        const group = await prisma.forecastGroup.create({ data: { name: "Pct", name_key: "TEST-PCT-GUARD" } });
        const mb = await createFg("MB-GUARD", 100, 10);
        await prisma.finishGoodForecastParam.update({
            where: { item_id: mb.id, item_type: "FG" },
            data: { forecast_group_id: group.id, forecast_role: "MAIN_BOTTLE" },
        });
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL}7`, name: "Pct", created_by: ACTOR } });
        await prisma.itemIssuance.createMany({ data: [10, 11, 12].map((month) => ({ item_id: mb.id, item_type: "FG", channel_id: channel.id, year: 2025, month, qty: 1000, created_by: ACTOR })) });
        await setPercentages([{ year: 2026, month: 1, value: 0 }]);
        await setMethod("PERCENTAGE", true);
        await run({ item_id: mb.id, start_month: 1, start_year: 2026, horizon: 1 }, ACTOR);

        await expect(updateManual({ item_id: mb.id, month: 1, year: 2026, final_forecast: 500 }, ACTOR))
            .rejects.toHaveProperty("statusCode", 409);
        await expect(updateManual({ item_id: mb.id, month: 1, year: 2026, additional_ratio: 5 }, ACTOR))
            .rejects.toHaveProperty("statusCode", 409);
        await expect(upsertSafetyRatio({ item_id: mb.id, month: 1, year: 2026, add_ss_ratio: 5 }, ACTOR))
            .rejects.toHaveProperty("statusCode", 409);
    });

    test("inactive Percentage fallback explains an empty MODEL result", async () => {
        await createFg("FALLBACK-EMPTY", 100, 0);
        await setMethod("PERCENTAGE", false);
        const result = await run({ start_month: 1, start_year: 2026, horizon: 1 }, ACTOR);
        expect(result.processed_record_count).toBe(0);
        expect(result.message).toContain("MODEL");
        expect(result.message).toContain("FG forecast tidak aktif");
    });

    test("a failure after the first 500 FG SQL chunk rolls back the complete Percentage run", async () => {
        const group = await prisma.forecastGroup.create({ data: { name: "Chunks", name_key: "TEST-PCT-CHUNKS" } });
        const base = await fixture.createFgItem({ suffix: "CHUNK-BASE", withParam: false });
        const { category_id, unit_id, size_id } = await prisma.item.findUniqueOrThrow({ where: { id: base.id }, select: { category_id: true, unit_id: true, size_id: true } });
        const fgs = Array.from({ length: 501 }, (_, index) => ({
            id: `f0000000-0000-0000-0000-${String(index + 1).padStart(12, "0")}`,
            sku: `${PREFIX}CHUNK-${index}`, type: "FG" as const, category_id, unit_id, size_id, gender: "WOMEN" as const,
            name: `Chunk ${index}`, updated_by: ACTOR,
        }));
        await prisma.item.createMany({ data: fgs });
        await prisma.finishGoodForecastParam.createMany({ data: fgs.map((fg) => ({ item_id: fg.id, item_type: "FG", forecast_group_id: group.id, forecast_role: "SINGLE" as const, distribution_percentage: 100, safety_percentage: 0 })) });
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL}CHUNKS`, name: "Chunks", created_by: ACTOR } });
        await prisma.itemIssuance.createMany({ data: [10, 11, 12].flatMap((month) => fgs.map((fg, index) => ({ item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month, qty: index === 500 ? 2_000_000_000 : 1, created_by: ACTOR }))) });
        const growth = Array.from({ length: 8 }, (_, index) => ({ year: 2026, month: index + 1, value: 999.99 }));
        await setPercentages(growth);
        await setMethod("PERCENTAGE", true);
        try {
            // Last FG's compounded demand exceeds Decimal(18,2), while every
            // row in the first 500-FG chunk is valid. No artificial DB mocks.
            await expect(run({ start_month: 1, start_year: 2026, horizon: 8 }, ACTOR)).rejects.toThrow();
            expect(await prisma.forecast.count({ where: { item_id: { in: fgs.map((fg) => fg.id) } } })).toBe(0);
            expect(await prisma.fGSafetyStock.count({ where: { item_id: { in: fgs.map((fg) => fg.id) } } })).toBe(0);
        } finally {
            await prisma.forecastPercentage.deleteMany({ where: { year: 2026, month: { in: growth.map((row) => row.month) } } });
        }
    });

    test("eligibility change while the pooled run waits never persists stale demand", async () => {
        const group = await prisma.forecastGroup.create({ data: { name: "Race", name_key: "TEST-PCT-RACE" } });
        const a = await createFg("RACE-A", 50, 0);
        const b = await createFg("RACE-B", 50, 0);
        await prisma.finishGoodForecastParam.updateMany({ where: { item_id: { in: [a.id, b.id] } }, data: { forecast_group_id: group.id, forecast_role: "MAIN_BOTTLE" } });
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL}RACE`, name: "Race", created_by: ACTOR } });
        await prisma.itemIssuance.createMany({ data: [10, 11, 12].flatMap((month) => [a, b].map((fg) => ({ item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month, qty: 100, created_by: ACTOR }))) });
        await setPercentages([{ year: 2026, month: 1, value: 0 }]);
        await setMethod("PERCENTAGE", true);

        const locked = Promise.withResolvers<void>();
        const release = Promise.withResolvers<void>();
        const blocker = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM "items" WHERE id = ${b.id} FOR UPDATE`;
            locked.resolve();
            await release.promise;
            await tx.item.update({ where: { id: b.id }, data: { status: "DISCONTINUE" } });
        }, { timeout: 15000 });
        await locked.promise;
        const running = run({ start_month: 1, start_year: 2026, horizon: 1 }, ACTOR)
            .then((result) => ({ result, error: null }), (error: unknown) => ({ result: null, error }));
        try {
            const deadline = Date.now() + 5000;
            let waiting = false;
            while (Date.now() < deadline) {
                const rows = await prisma.$queryRaw<Array<{ waiting: boolean }>>`
                    SELECT EXISTS(SELECT 1 FROM pg_stat_activity
                        WHERE datname = current_database()
                        AND cardinality(pg_blocking_pids(pid)) > 0
                        AND query LIKE '%"items"%') AS waiting`;
                if (rows[0]?.waiting) { waiting = true; break; }
                await new Promise((resolve) => setTimeout(resolve, 20));
            }
            expect(waiting).toBe(true);
        } finally {
            release.resolve();
            await blocker;
        }
        const outcome = await running;
        const rows = await prisma.forecast.findMany({ where: { item_id: { in: [a.id, b.id] } } });
        if (outcome.error) {
            expect(outcome.error).toBeInstanceOf(Error);
            expect(outcome.error instanceof Error ? outcome.error.message : "").toContain("ulang");
            expect(rows).toHaveLength(0);
        } else {
            expect(rows).toHaveLength(1);
            expect(rows[0]!.item_id).toBe(a.id);
            expect(Number(rows[0]!.base_forecast)).toBe(50);
        }
    });

    test("missing M1 growth writes nothing and explains why", async () => {
        const group = await prisma.forecastGroup.create({ data: { name: "Pct", name_key: "TEST-PCT-NOGROW" } });
        const mb = await createFg("MB-NOGROW", 100, 0);
        await prisma.finishGoodForecastParam.update({
            where: { item_id: mb.id, item_type: "FG" },
            data: { forecast_group_id: group.id, forecast_role: "MAIN_BOTTLE" },
        });
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL}6`, name: "Pct", created_by: ACTOR } });
        await prisma.itemIssuance.createMany({ data: [10, 11, 12].map((month) => ({ item_id: mb.id, item_type: "FG", channel_id: channel.id, year: 2025, month, qty: 1000, created_by: ACTOR })) });
        await setMethod("PERCENTAGE", true);

        const result = await run({ item_id: mb.id, start_month: 1, start_year: 2026, horizon: 1 }, ACTOR);
        expect(result.processed_record_count).toBe(0);
        expect(result.skipped_details?.some((d) => d.reason === "GROWTH_NOT_CONFIGURED")).toBe(true);
        expect(await prisma.forecast.count({ where: { item_id: mb.id, item_type: "FG" } })).toBe(0);
    });
});
