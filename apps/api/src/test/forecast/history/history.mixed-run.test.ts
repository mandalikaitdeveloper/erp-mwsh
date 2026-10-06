import { afterEach, beforeEach, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { finalizeHistory } from "../../../modules/application/forecast/history/history.capture.shared.js";
import { processRunChunk } from "../../../modules/application/forecast/internal/forecast.run.shared.js";
import { processRmRunChunk } from "../../../modules/application/forecast/rm/internal/rm-forecast.run.shared.js";
import { cleanupHistoryFixtures, ensureForecastSetting, seedGeneralFg, seedRegularRm, HIST_ACTOR, HIST_MONTH, HIST_YEAR } from "./history.fixtures.js";

beforeEach(async () => { await cleanupHistoryFixtures(); await ensureForecastSetting(); });
afterEach(cleanupHistoryFixtures);

for (const scope of ["FG_GENERAL", "RM"] as const) test(`mixed delayed ${scope} run skips archived month without shifting projection indices`, async () => {
    const entity = scope === "RM" ? await seedRegularRm("MIXED") : await seedGeneralFg("MIXED");
    await finalizeHistory(prisma, { scope, month: HIST_MONTH, year: HIST_YEAR, horizon: 2 }, HIST_ACTOR);
    const monthsRange = [{ month: HIST_MONTH, year: HIST_YEAR }, { month: HIST_MONTH + 1, year: HIST_YEAR }];
    const common = { isTargetedRun: false, existingAdditionalRatios: new Map(), monthsRange, startMonth: HIST_MONTH, startYear: HIST_YEAR, generatedIn: "2098-09-01", actorEmail: HIST_ACTOR };
    const seed = { mae: 1, ss_qty: 1, ss_ratio: 0, z_value: 1.65, lead_time_used: 7, total_forecast: 700, avg_forecast: 500 };
    const rows = monthsRange.map((period, index) => ({ ...period, base_forecast: [500, 200][index]!, trend: "STABLE" as const, model_used: "LINEAR_REGRESSION" as const, system_ratio: 0, is_actionable: index === 0, absolute_error: 1, mape: null, current_stock: 0 }));
    const result = scope === "RM"
        ? await prisma.$transaction(tx => processRmRunChunk({ ...common, tx, chunkRmIds: [entity.id], rowsByRm: new Map([[entity.id, rows.map(row => ({ ...row, rm_id: entity.id }))]]), safetyStockSeeds: new Map([[entity.id, { ...seed, rm_id: entity.id }]]), fgForecastActive: false }))
        : await prisma.$transaction(tx => processRunChunk({ ...common, tx, chunkFgIds: [entity.id], rowsByFg: new Map([[entity.id, rows.map(row => ({ ...row, fg_id: entity.id }))]]), safetyStockSeeds: new Map([[entity.id, { ...seed, fg_id: entity.id }]]) }));
    expect(result.recordCount).toBe(1);
    const persisted = scope === "RM" ? await prisma.rMForecast.findMany({ where: { rm_id: entity.id } }) : await prisma.forecast.findMany({ where: { fg_id: entity.id } });
    expect(persisted).toHaveLength(1);
    expect(persisted[0]?.month).toBe(HIST_MONTH + 1);
    expect(Number(persisted[0]?.base_forecast)).toBe(200);
    const safety = scope === "RM" ? await prisma.rMSafetyStock.findMany({ where: { rm_id: entity.id } }) : await prisma.fGSafetyStock.findMany({ where: { fg_id: entity.id } });
    expect(safety.map(row => row.month)).toEqual([HIST_MONTH + 1]);
});

test("locked example allocates FG stock once and preserves BOM recommendation", async () => {
    const { allocateStock } = await import("../../../modules/application/forecast/internal/forecast.stock-allocation.utils.js");
    const { convertFgAllocation } = await import("../../../modules/application/forecast/recipe/recipe-bom.utils.js");
    const { calculatePlanning } = await import("../../../modules/application/forecast/rm/internal/rm-planning.utils.js");
    const allocated = allocateStock([500, 200, 300, 500, 1500], 2500, []);
    expect(allocated.final).toEqual([0, 0, 0, 0, 500]);
    const converted = convertFgAllocation([{ quantity: "2", use_size_calc: false }], { history: [], forecast: allocated.final.map((value, index) => ({ month: index + 1, year: 2098, amount: { available: true, value } })), safety_stock: { available: true, value: 9 } }, null);
    expect(converted.monthly.map(period => period.known.toNumber())).toEqual([0, 0, 0, 0, 1000]);
    expect(converted.safety_stock.known.toNumber()).toBe(18);
    const planning = calculatePlanning(converted.monthly.map(period => period.known.toNumber()), [null, null, null, null, null], 5, 18, 30, 0);
    expect(planning.totalNeed).toBe(1000);
    expect(planning.recommendation).toBe(988);
});
