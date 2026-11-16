import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { fx } from "./rm-item.fixture.js";
import { loadRmPlanningSource } from "../../../modules/application/forecast/rm/internal/rm-planning.source.shared.js";
import { fetchBomSalesMap } from "../../../modules/application/forecast/rm/internal/rm-forecast.bom.shared.js";

const ACTOR = "rm-planning-source@test.local";
const RM_PREFIX = "RMPS-";
const FG_PREFIX = "RMPSFG-";
const CH_PREFIX = "RMPSCH-";
const ANCHOR = { month: 10, year: 2026, horizon: 2 };
const monthDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

async function cleanup(): Promise<void> {
    await prisma.fGRecipeItem.deleteMany({ where: { recipe: { fg: { item: { sku: { startsWith: FG_PREFIX } } } } } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { item: { sku: { startsWith: FG_PREFIX } } } } });
    await prisma.forecast.deleteMany({ where: { fg: { item: { sku: { startsWith: FG_PREFIX } } } } });
    await prisma.fGSafetyStock.deleteMany({ where: { fg: { item: { sku: { startsWith: FG_PREFIX } } } } });
    await fx.fGStock.deleteMany({ where: { fg: { item: { sku: { startsWith: FG_PREFIX } } } } });
    await fx.fGIssuance.deleteMany({ where: { fg: { item: { sku: { startsWith: FG_PREFIX } } } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { item: { sku: { startsWith: FG_PREFIX } } } } });
    await prisma.rMNeedOverride.deleteMany({ where: { rm: { item: { sku: { startsWith: RM_PREFIX } } } } });
    await prisma.fGRecipeItem.deleteMany({ where: { rm: { item: { sku: { startsWith: RM_PREFIX } } } } });
    await fx.rawMaterial.deleteMany({ where: { barcode: { startsWith: RM_PREFIX } } });
    await fx.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: CH_PREFIX } } });
}
beforeEach(cleanup);
afterEach(cleanup);

let fgCounter = 0;
async function createFg(options: { status?: "ACTIVE" | "NEW_LAUNCHING" | "DISCONTINUE"; deleted?: boolean; size?: number; safety?: number } = {}) {
    fgCounter += 1;
    let sizeId: number | undefined;
    if (options.size !== undefined) {
        const size = await prisma.finishGoodSize.upsert({ where: { size: options.size }, create: { size: options.size }, update: {} });
        sizeId = size.id;
    }
    const fg = await fx.finishGood.create({
        data: {
            code: `${FG_PREFIX}${fgCounter}`,
            slug: `${FG_PREFIX}${fgCounter}`.toLowerCase(),
            name: `RM planning FG ${fgCounter}`,
            is_others: false,
            status: options.status ?? "ACTIVE",
            size_id: sizeId,
            deleted_at: options.deleted ? new Date() : null,
            updated_by: ACTOR,
        },
    });
    if (options.safety !== undefined) {
        await prisma.finishGoodForecastParam.create({
            data: { fg_id: fg.id, z_value: 1.65, lead_time: 30, safety_percentage: options.safety },
        });
    }
    return fg;
}

async function createRm(suffix: string) {
    return fx.rawMaterial.create({
        data: { barcode: `${RM_PREFIX}${suffix}`, slug: `${RM_PREFIX}${suffix}`.toLowerCase(), name: `RM ${suffix}`, is_others: false },
    });
}

async function createRecipe(fgId: string, items: Array<{ rm_id: string; quantity: number; use_size_calc?: boolean }>) {
    await prisma.fGRecipe.create({ data: { fg_id: fgId, updated_by: ACTOR } });
    for (const item of items) {
        await prisma.fGRecipeItem.create({
            data: { fg_id: fgId, rm_id: item.rm_id, quantity: new Prisma.Decimal(item.quantity), use_size_calc: item.use_size_calc ?? false },
        });
    }
}

async function createForecast(fgId: string, month: number, year: number, base: number) {
    await prisma.forecast.create({
        data: {
            fg_id: fgId, month, year,
            base_forecast: new Prisma.Decimal(base),
            final_forecast: new Prisma.Decimal(base),
            model_used: "LINEAR_REGRESSION",
            status: "DRAFT",
            forecast_for: monthDate(month, year),
            generated_in: monthDate(month, year),
        },
    });
}

async function createIssuance(fgId: string, month: number, year: number, qty: number) {
    let channel = await prisma.issuanceChannel.findFirst({ where: { code: `${CH_PREFIX}ACTUAL` } });
    if (!channel) {
        channel = await prisma.issuanceChannel.create({ data: { code: `${CH_PREFIX}ACTUAL`, name: "RM planning actual", created_by: ACTOR } });
    }
    await fx.fGIssuance.create({
        data: { fg_id: fgId, channel_id: channel.id, year, month, qty, created_by: ACTOR },
    });
}

describe("loadRmPlanningSource", () => {
    test("derives material demand and safety from the FG projection", async () => {
        const rm = await createRm("CORE");
        const fg = await createFg({ safety: 10 });
        await createRecipe(fg.id, [{ rm_id: rm.id, quantity: 2 }]);
        await createForecast(fg.id, 10, 2026, 100);
        await createForecast(fg.id, 11, 2026, 100);
        await fx.fGStock.create({ data: { fg_id: fg.id, location_id: "RMPS-LOC", period_month: monthDate(10, 2026), qty: 150 } });
        await createIssuance(fg.id, 7, 2026, 60);
        await createIssuance(fg.id, 8, 2026, 90);
        await createIssuance(fg.id, 9, 2026, 120);
        // FG Forecast active (default): the safety line is the FC Safety of the M1 row, not the issuance mean.
        await prisma.forecast.updateMany({ where: { fg_id: fg.id }, data: { model_used: "PERCENTAGE" } });
        await prisma.fGSafetyStock.create({
            data: { fg_id: fg.id, month: 10, year: 2026, mean_absolute_error: 0, safety_stock_quantity: 9, safety_stock_ratio: 0, z_value_used: 1.65 },
        });

        const source = await loadRmPlanningSource(prisma, [rm.id], ANCHOR);
        const entry = source.get(rm.id);
        expect(entry).toBeDefined();
        expect(entry!.monthly.map((value) => value.toNumber())).toEqual([0, 100]);
        expect(entry!.safety.toNumber()).toBe(18);

        // A MODEL forecast holds FC Safety inside Forecast M1, so the safety line adds nothing.
        await prisma.forecast.updateMany({ where: { fg_id: fg.id }, data: { model_used: "LINEAR_REGRESSION" } });
        expect((await loadRmPlanningSource(prisma, [rm.id], ANCHOR)).get(rm.id)!.safety.toNumber()).toBe(0);
    });

    test("multiplies by FG size when use_size_calc is enabled", async () => {
        const rm = await createRm("SIZE");
        const fg = await createFg({ size: 3 });
        await createRecipe(fg.id, [{ rm_id: rm.id, quantity: 2, use_size_calc: true }]);
        await createForecast(fg.id, 10, 2026, 100);
        await createForecast(fg.id, 11, 2026, 100);

        const source = await loadRmPlanningSource(prisma, [rm.id], ANCHOR);
        expect(source.get(rm.id)!.monthly.map((value) => value.toNumber())).toEqual([600, 600]);
    });

    test("ignores size when use_size_calc is disabled", async () => {
        const rm = await createRm("NOSIZE");
        const fg = await createFg({ size: 5 });
        await createRecipe(fg.id, [{ rm_id: rm.id, quantity: 2, use_size_calc: false }]);
        await createForecast(fg.id, 10, 2026, 100);
        await createForecast(fg.id, 11, 2026, 100);

        const source = await loadRmPlanningSource(prisma, [rm.id], ANCHOR);
        expect(source.get(rm.id)!.monthly.map((value) => value.toNumber())).toEqual([200, 200]);
    });

    test("floors each recipe line before aggregating repeated RM lines", async () => {
        const rm = await createRm("FLOOR");
        const fg = await createFg();
        await createRecipe(fg.id, [
            { rm_id: rm.id, quantity: 0.5 },
            { rm_id: rm.id, quantity: 0.5 },
        ]);
        await createForecast(fg.id, 10, 2026, 3);
        await createForecast(fg.id, 11, 2026, 3);

        const source = await loadRmPlanningSource(prisma, [rm.id], ANCHOR);
        // floor(3*0.5)=1 per line → 2, not floor(3*1)=3.
        expect(source.get(rm.id)!.monthly.map((value) => value.toNumber())).toEqual([2, 2]);
    });

    test("aggregates shared RM demand across multiple FGs", async () => {
        const rm = await createRm("SHARED");
        const fgA = await createFg();
        const fgB = await createFg();
        await createRecipe(fgA.id, [{ rm_id: rm.id, quantity: 1 }]);
        await createRecipe(fgB.id, [{ rm_id: rm.id, quantity: 3 }]);
        await createForecast(fgA.id, 10, 2026, 10);
        await createForecast(fgA.id, 11, 2026, 10);
        await createForecast(fgB.id, 10, 2026, 20);
        await createForecast(fgB.id, 11, 2026, 20);

        const source = await loadRmPlanningSource(prisma, [rm.id], ANCHOR);
        expect(source.get(rm.id)!.monthly.map((value) => value.toNumber())).toEqual([70, 70]);
    });

    test("excludes deleted and ineligible FG", async () => {
        const rm = await createRm("EXCL");
        const deleted = await createFg({ deleted: true });
        const roleRemoved = await createFg();
        await prisma.finishGoodDetail.update({ where: { item_id: roleRemoved.id }, data: { removed_at: new Date() } });
        await createRecipe(deleted.id, [{ rm_id: rm.id, quantity: 2 }]);
        await createRecipe(roleRemoved.id, [{ rm_id: rm.id, quantity: 2 }]);
        await createForecast(deleted.id, 10, 2026, 100);
        await createForecast(roleRemoved.id, 10, 2026, 100);
        for (const status of ["NEW_LAUNCHING", "DISCONTINUE"] as const) {
            const fg = await createFg({ status, safety: 20 });
            await createRecipe(fg.id, [{ rm_id: rm.id, quantity: 2 }]);
            await createForecast(fg.id, 10, 2026, 100);
            await createIssuance(fg.id, 9, 2026, 100);
        }

        const source = await loadRmPlanningSource(prisma, [rm.id], ANCHOR);
        expect(source.has(rm.id)).toBe(false);
        const history = await fetchBomSalesMap(prisma, [rm.id], [{ month: 9, year: 2026 }]);
        expect(history.has(`${rm.id}|2026|9`)).toBe(false);
    });

    test("counts an ACTIVE FG recipe (the only status that plans, IM3)", async () => {
        const rm = await createRm("ACT");
        const active = await createFg({ status: "ACTIVE" });
        await createRecipe(active.id, [{ rm_id: rm.id, quantity: 2 }]);
        await createForecast(active.id, 10, 2026, 100);

        const source = await loadRmPlanningSource(prisma, [rm.id], ANCHOR);

        expect(source.get(rm.id)?.monthly.map((value) => value.toNumber())).toEqual([200, 0]);
    });

    test.each(["DISCONTINUE", "NEW_LAUNCHING"] as const)("excludes a %s FG recipe from the source", async (status) => {
        const rm = await createRm(`EX-${status}`);
        const fg = await createFg({ status });
        await createRecipe(fg.id, [{ rm_id: rm.id, quantity: 2 }]);
        await createForecast(fg.id, 10, 2026, 100);

        const source = await loadRmPlanningSource(prisma, [rm.id], ANCHOR);

        expect(source.has(rm.id)).toBe(false);
    });

    test("empty input performs no database calls", async () => {
        let calls = 0;
        const db = new Proxy(prisma, {
            get(target, property, receiver) {
                const value: unknown = Reflect.get(target, property, receiver);
                if (typeof value === "object" && value !== null) {
                    return new Proxy(value, {
                        get(inner, innerProperty, innerReceiver) {
                            const innerValue: unknown = Reflect.get(inner, innerProperty, innerReceiver);
                            if (typeof innerValue === "function") {
                                return (...args: unknown[]) => { calls += 1; return Reflect.apply(innerValue, inner, args); };
                            }
                            return innerValue;
                        },
                    });
                }
                return value;
            },
        }) as typeof prisma;
        const source = await loadRmPlanningSource(db, [], ANCHOR);
        expect(source.size).toBe(0);
        expect(calls).toBe(0);
    });
});
