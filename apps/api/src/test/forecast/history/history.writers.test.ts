import { beforeEach, afterEach, test, expect } from "bun:test";
import prisma from "../../../config/prisma.js";
import { finalizeHistory } from "../../../modules/application/forecast/history/history.capture.shared.js";
import * as rm from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import { deleteForecastByPeriod } from "../../../modules/application/forecast/internal/forecast.reset.shared.js";
import { deleteForecastRmByPeriod, resetForecastRmByRm } from "../../../modules/application/forecast/rm/internal/rm-forecast.reset.shared.js";
import { cleanupHistoryFixtures, ensureForecastSetting, seedGeneralFg, seedRegularRm, seedForecastRow, HIST_ACTOR, HIST_YEAR, HIST_MONTH } from "./history.fixtures.js";
const cleanup = async () => { await prisma.rMWorkOrder.deleteMany({ where: { rm: { slug: { startsWith: "hist-rm-" } } } }); await cleanupHistoryFixtures(); };
beforeEach(async () => { await cleanup(); await ensureForecastSetting(); });
afterEach(cleanup);
test("RM archive without engine rejects WO save and direct reset/delete; next anchor stays writable", async () => {
  const material = await seedRegularRm("WRITER");
  await finalizeHistory(prisma, { scope: "RM", year: HIST_YEAR, month: HIST_MONTH, horizon: 4, poMonths: 3 }, HIST_ACTOR);
  await expect(rm.saveWorkOrder({ rm_slug: material.slug, year: HIST_YEAR, month: HIST_MONTH, work_order_quantity: 10 }, HIST_ACTOR)).rejects.toMatchObject({ code: "FORECAST_PERIOD_FINALIZED" });
  await expect(deleteForecastRmByPeriod(prisma, { year: HIST_YEAR, month: HIST_MONTH }, HIST_ACTOR)).rejects.toMatchObject({ code: "FORECAST_PERIOD_FINALIZED" });
  await expect(resetForecastRmByRm(prisma, material.slug, HIST_MONTH, HIST_YEAR, HIST_ACTOR)).rejects.toMatchObject({ code: "FORECAST_PERIOD_FINALIZED" });
  const draft = await prisma.rMWorkOrder.create({ data: { rm_id: material.id, month: HIST_MONTH, year: HIST_YEAR, quantity: 10, status: "DRAFT", created_by: HIST_ACTOR } });
  await expect(rm.approveWorkOrder({ rm_slug: material.slug, year: HIST_YEAR, month: HIST_MONTH }, HIST_ACTOR)).rejects.toMatchObject({ code: "FORECAST_PERIOD_FINALIZED" });
  await expect(rm.resetWorkOrder(material.slug, HIST_MONTH, HIST_YEAR, HIST_ACTOR)).rejects.toMatchObject({ code: "FORECAST_PERIOD_FINALIZED" });
  expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: draft.id } })).toMatchObject({ status: "DRAFT" });
  expect(await rm.saveWorkOrder({ rm_slug: material.slug, year: HIST_YEAR, month: HIST_MONTH + 1, work_order_quantity: 20 }, HIST_ACTOR)).toMatchObject({ quantity: 20 });
});
test("FG archive rejects delete even when engine status alone would only skip", async () => {
  const fg = await seedGeneralFg("WRITER"); await seedForecastRow(fg.id, HIST_YEAR, HIST_MONTH, 100);
  await finalizeHistory(prisma, { scope: "FG_GENERAL", year: HIST_YEAR, month: HIST_MONTH, horizon: 4 }, HIST_ACTOR);
  await expect(deleteForecastByPeriod(prisma, { year: HIST_YEAR, month: HIST_MONTH }, HIST_ACTOR)).rejects.toMatchObject({ code: "FORECAST_PERIOD_FINALIZED" });
});

test("delayed FG/RM run publication rejects archived periods even without engine rows", async () => {
  const { processRunChunk } = await import("../../../modules/application/forecast/internal/forecast.run.shared.js");
  const { processRmRunChunk } = await import("../../../modules/application/forecast/rm/internal/rm-forecast.run.shared.js");
  const fg = await seedGeneralFg("DELAYED"); await seedForecastRow(fg.id, HIST_YEAR, HIST_MONTH, 100);
  await seedRegularRm("DELAYED");
  await finalizeHistory(prisma, { scope: "FG_GENERAL", year: HIST_YEAR, month: HIST_MONTH, horizon: 4 }, HIST_ACTOR);
  await finalizeHistory(prisma, { scope: "RM", year: HIST_YEAR, month: HIST_MONTH, horizon: 4 }, HIST_ACTOR);
  const common = { isTargetedRun: false, safetyStockSeeds: new Map(), existingAdditionalRatios: new Map(), monthsRange: [{ month: HIST_MONTH, year: HIST_YEAR }], startMonth: HIST_MONTH, startYear: HIST_YEAR, generatedIn: "2098-09-01", actorEmail: HIST_ACTOR };
  await expect(prisma.$transaction(tx => processRunChunk({ ...common, tx, chunkFgIds: [fg.id], rowsByFg: new Map() }))).rejects.toMatchObject({ code: "FORECAST_PERIOD_FINALIZED" });
  await expect(prisma.$transaction(tx => processRmRunChunk({ ...common, tx, chunkRmIds: [], rowsByRm: new Map(), fgForecastActive: true }))).rejects.toMatchObject({ code: "FORECAST_PERIOD_FINALIZED" });
});

test("Others forward propagation cannot create engine rows inside a future archive", async () => {
  const { seedOthersFg } = await import("./history.fixtures.js");
  const { updateManualForecast } = await import("../../../modules/application/forecast/internal/forecast.mutation.shared.js");
  const fg = await seedOthersFg("PROPAGATE");
  await finalizeHistory(prisma, { scope: "FG_OTHERS", year: HIST_YEAR, month: HIST_MONTH + 1, horizon: 4 }, HIST_ACTOR);
  await expect(updateManualForecast(prisma, { fg_slug: fg.slug, year: HIST_YEAR, month: HIST_MONTH, final_forecast: 100 }, HIST_ACTOR)).rejects.toMatchObject({ code: "FORECAST_PERIOD_FINALIZED" });
  expect(await prisma.forecast.count({ where: { fg_id: fg.id } })).toBe(0);
});
