import { afterEach, beforeAll, beforeEach, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { finalizeHistory } from "../../../modules/application/forecast/history/history.capture.shared.js";
import * as history from "../../../modules/application/forecast/history/history.service.js";
import { ResponseForecastHistorySchema } from "@erp/shared/forecast/history/history.schema";
import { cleanupHistoryFixtures, ensureForecastSetting, HIST_ACTOR, HIST_MONTH, HIST_YEAR, seedForecastRow, seedGeneralFg, seedRegularRm } from "./history.fixtures.js";

beforeAll(ensureForecastSetting);
beforeEach(cleanupHistoryFixtures);
afterEach(cleanupHistoryFixtures);

const capture = async () => {
  const a = await seedGeneralFg("EXPORT-A");
  const b = await seedGeneralFg("EXPORT-B");
  await seedForecastRow(a.id, HIST_YEAR, HIST_MONTH, 123);
  await seedForecastRow(b.id, HIST_YEAR, HIST_MONTH, 456);
  await prisma.finishGood.update({ where: { id: a.id }, data: { name: " =HYPERLINK(\"unsafe\")" } });
  await finalizeHistory(prisma, { scope: "FG_GENERAL", month: HIST_MONTH, year: HIST_YEAR, horizon: 4 }, HIST_ACTOR);
  const context = await history.period("FG_GENERAL", HIST_MONTH, HIST_YEAR);
  if (context.state !== "COMPLETE") throw new Error("Expected complete fixture");
  return { context, a, b };
};

test("detail returns canonical captured context consumed by FE", async () => {
  const { context } = await capture();
  expect(ResponseForecastHistorySchema.parse(await history.detail(context.archive_id))).toEqual(context);
});

test("CSV applies captured search, selected columns, and spreadsheet injection escaping", async () => {
  const { context, a } = await capture();
  const csv = (await history.exportCsv(context.archive_id, { search: a.code ?? undefined, export_columns: "fg_name,need_produce" })).toString("utf8");
  expect(csv).toStartWith("\uFEFFNAMA FG,NEED PRODUCE\r\n");
  expect(csv).toContain("' =HYPERLINK");
  expect(csv).not.toContain("456");
  expect(csv.trim().split("\r\n")).toHaveLength(2);
});

test("CSV rejects duplicate or unknown columns instead of silently dropping them", async () => {
  const { context } = await capture();
  await expect(history.exportCsv(context.archive_id, { export_columns: "fg_name,unknown" })).rejects.toThrow("Kolom export tidak valid");
  await expect(history.exportCsv(context.archive_id, { export_columns: "fg_name,fg_name" })).rejects.toThrow("Kolom export tidak valid");
});

test("PURE report exports saved gross values rather than stock allocation", async () => {
  const { context } = await capture();
  const display = (await history.exportCsv(context.archive_id, { export_columns: "fg_code,total_forecast", export_mode: "DISPLAY" })).toString();
  const pure = (await history.exportCsv(context.archive_id, { export_columns: "fg_code,total_forecast", export_mode: "PURE" })).toString();
  expect(display).toStartWith("\uFEFFKODE,TOTAL FORECAST\r\n");
  expect(pure).toStartWith("\uFEFFKODE,TOTAL FORECAST\r\n");
  expect(pure).toContain("123");
});


test("RM CSV uses saved BOM planning recommendation without requiring supplier group filter", async () => {
  const rm = await seedRegularRm("EXPORT-RM");
  const result = await finalizeHistory(prisma, { scope: "RM", month: HIST_MONTH, year: HIST_YEAR, horizon: 4, poMonths: 3 }, HIST_ACTOR);
  const archiveId = result.context.archive_id;
  const page = await history.rows(archiveId, { search: rm.name });
  const stored = page.items[0];
  if (!stored || stored.payload.kind !== "RM") throw new Error("Expected RM payload");
  const forecast = stored.payload.forecast;
  if (!forecast.planning) throw new Error("Expected captured planning");
  const payload = { ...stored.payload, forecast: { ...forecast, recommendation_quantity: 99,
    planning: { ...forecast.planning, source: "FG_BOM", recommendation_quantity: 12.7,
      monthly: [{ month: HIST_MONTH, year: HIST_YEAR, source_need: 7, override_need: null, effective_need: 7, locked: true }] } } };
  const context = { ...result.context, source: "FG_BOM" };
  await prisma.forecastArchive.update({ where: { id: archiveId }, data: { context: JSON.parse(JSON.stringify(context)) } });
  await prisma.forecastArchiveRow.updateMany({ where: { archive_id: archiveId, entity_key: stored.entity_key }, data: { payload: JSON.parse(JSON.stringify(payload)) } });
  const csv = (await history.exportCsv(archiveId, { search: rm.name, export_columns: "forecast-values,recommendation" })).toString();
  expect(csv).toBe(`\uFEFFNEED_${HIST_MONTH}/${HIST_YEAR},RECOMMENDATION\r\n7,13\r\n`);
});

test("ordinary FG export uses same immutable archive projection for conflicting request horizon", async () => {
  const settings = await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 } });
  await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: true } });
  try {
    const { context } = await capture();
    const forecast = await import("../../../modules/application/forecast/forecast.service.js");
    const query = { start_month: HIST_MONTH, start_year: HIST_YEAR, horizon: 1, search: "HIST-FG-EXPORT", export_columns: "fg_code,forecast-values,total_forecast" };
    await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: false, sales_history_months: 9, safety_window_months: 10 } });
    for (const mode of ["DISPLAY", "PURE"] as const) {
      const expected = await history.exportCsv(context.archive_id, { search: query.search, export_columns: query.export_columns, export_mode: mode });
      expect(expected.toString()).toContain("FC Jan 2099");
      expect((await forecast.exportCsv({ ...query, export_mode: mode })).toString()).toBe(expected.toString());
    }
  } finally {
    await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: settings.fg_forecast_active, sales_history_months: settings.sales_history_months, safety_window_months: settings.safety_window_months } });
  }
});

test("ordinary RM export preserves captured forecast and PO periods despite new query windows", async () => {
  const rm = await seedRegularRm("EXPORT-NORMAL");
  await prisma.rawMaterial.update({ where: { id: rm.id }, data: { barcode: "HIST-RM-EXPORT-NORMAL" } });
  const result = await finalizeHistory(prisma, { scope: "RM", month: HIST_MONTH, year: HIST_YEAR, horizon: 4, poMonths: 3 }, HIST_ACTOR);
  const forecast = await import("../../../modules/application/forecast/rm/rm-forecast.service.js");
  const query = { start_month: HIST_MONTH, start_year: HIST_YEAR, horizon: 1, po_months: 8, search: "HIST-RM-EXPORT", export_columns: "rm_name,forecast-values,open_po_monthly,recommendation" };
  const expected = await history.exportCsv(result.context.archive_id, { search: query.search, export_columns: query.export_columns });
  expect(expected.toString()).toContain(rm.name);
  const settings = await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 } });
  await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: !settings.fg_forecast_active, sales_history_months: 9, safety_window_months: 10 } });
  try { expect((await forecast.exportCsv({ ...query, export_mode: "table" })).toString()).toBe(expected.toString()); }
  finally { await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: settings.fg_forecast_active, sales_history_months: settings.sales_history_months, safety_window_months: settings.safety_window_months } }); }
});

test("ordinary archived RM export validates selection against captured filtered membership", async () => {
  const first = await seedRegularRm("EXPORT-SELECT-A");
  const second = await seedRegularRm("EXPORT-SELECT-B");
  await prisma.rawMaterial.update({ where: { id: first.id }, data: { barcode: "HIST-RM-EXPORT-SELECT-A" } });
  await prisma.rawMaterial.update({ where: { id: second.id }, data: { barcode: "HIST-RM-EXPORT-SELECT-B" } });
  const result = await finalizeHistory(prisma, { scope: "RM", month: HIST_MONTH, year: HIST_YEAR, horizon: 4, poMonths: 3 }, HIST_ACTOR);
  const forecast = await import("../../../modules/application/forecast/rm/rm-forecast.service.js");
  const query = { start_month: HIST_MONTH, start_year: HIST_YEAR, search: "HIST-RM-EXPORT", export_mode: "table" as const, export_columns: "rm_name", selected_rm_slugs: first.slug };
  const captured = await history.rows(result.context.archive_id, { search: query.search });
  expect(captured.items.map(row => row.slug)).toEqual(expect.arrayContaining([first.slug, second.slug]));
  const csv = (await forecast.exportCsv(query)).toString();
  expect(csv).toContain(first.name);
  expect(csv).not.toContain(second.name);
  await expect(forecast.exportCsv({ ...query, search: first.name, selected_rm_slugs: second.slug })).rejects.toThrow("Pilihan RM tidak sesuai dengan filter saat ini");
  expect((await history.rows(result.context.archive_id, {})).items.length).toBeGreaterThanOrEqual(2);
});
