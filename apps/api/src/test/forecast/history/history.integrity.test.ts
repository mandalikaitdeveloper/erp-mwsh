import { afterEach, beforeAll, beforeEach, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { finalizeHistory } from "../../../modules/application/forecast/history/history.capture.shared.js";
import * as history from "../../../modules/application/forecast/history/history.service.js";
import { cleanupHistoryFixtures, ensureForecastSetting, HIST_ACTOR, HIST_MONTH, HIST_YEAR, seedForecastRow, seedGeneralFg } from "./history.fixtures.js";
const request = { scope: "FG_GENERAL" as const, month: HIST_MONTH, year: HIST_YEAR, horizon: 4 };
beforeAll(ensureForecastSetting);
beforeEach(cleanupHistoryFixtures);
afterEach(cleanupHistoryFixtures);
async function capture() {
  const fg = await seedGeneralFg("INTEGRITY");
  await seedForecastRow(fg.id, HIST_YEAR, HIST_MONTH, 123);
  return finalizeHistory(prisma, request, HIST_ACTOR);
}
for (const field of ["payload", "provenance"] as const) test(`invalid stored ${field} returns unavailable history instead of raw validation error`, async () => {
  const archive = await capture();
  await prisma.forecastArchiveRow.updateMany({ where: { archive_id: archive.context.archive_id }, data: { [field]: field === "provenance" ? { source: "INVALID_SOURCE" } : { invalid: true } } });
  await expect(history.rows(archive.context.archive_id, {})).rejects.toMatchObject({ statusCode: 409, code: "FORECAST_HISTORY_UNAVAILABLE" });
  await expect(history.exportCsv(archive.context.archive_id, {})).rejects.toMatchObject({ statusCode: 409, code: "FORECAST_HISTORY_UNAVAILABLE" });
});
for (const mutation of [{ archive_id: crypto.randomUUID() }, { schema_version: 999 }, { month: HIST_MONTH - 1 }, { horizon: 3 }, { calculation_version: "unsupported-v999" }, { finalized_by: "forged@test.local" }, { finalized_at: "2000-01-01T00:00:00Z" }] as const) test(`idempotent finalize rejects inconsistent saved context ${Object.keys(mutation).join(",")}`, async () => {
  const archive = await capture();
  await prisma.forecastArchive.update({ where: { id: archive.context.archive_id }, data: { context: JSON.parse(JSON.stringify({ ...archive.context, ...mutation })) } });
  await expect(finalizeHistory(prisma, request, HIST_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "FORECAST_HISTORY_UNAVAILABLE" });
});
