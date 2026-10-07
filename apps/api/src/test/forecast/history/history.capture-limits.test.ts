import { afterEach, beforeAll, beforeEach, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { assertHistoryCaptureSize } from "../../../modules/application/forecast/history/history.capture-limits.shared.js";
import { finalizeHistory } from "../../../modules/application/forecast/history/history.capture.shared.js";
import { cleanupHistoryFixtures, ensureForecastSetting, HIST_ACTOR, HIST_MONTH, HIST_YEAR, seedForecastRow, seedGeneralFg } from "./history.fixtures.js";
beforeAll(ensureForecastSetting);
beforeEach(cleanupHistoryFixtures);
afterEach(cleanupHistoryFixtures);

test("capture caps count FG monthly cells and RM entities with inclusive limit", () => {
  expect(() => assertHistoryCaptureSize("FG_GENERAL", 25_000, 2)).not.toThrow();
  expect(() => assertHistoryCaptureSize("FG_OTHERS", 25_001, 2)).toThrow("50.000");
  expect(() => assertHistoryCaptureSize("RM", 50_000, 12)).not.toThrow();
  expect(() => assertHistoryCaptureSize("RM", 50_001, 1)).toThrow("50.000");
});

test("over-limit Finalize rolls back gate/archive and preserves draft engine status", async () => {
  const first = await seedGeneralFg("CAP-FIRST");
  await seedForecastRow(first.id, HIST_YEAR, HIST_MONTH, 100);
  await prisma.finishGood.createMany({ data: Array.from({ length: 4_167 }, (_, index) => ({ code: `HIST-FG-CAP-${index}`, slug: `hist-fg-cap-${index}`, name: `Capture cap ${index}`, status: "ACTIVE" as const })) });
  await expect(finalizeHistory(prisma, { scope: "FG_GENERAL", month: HIST_MONTH, year: HIST_YEAR, horizon: 12 }, HIST_ACTOR)).rejects.toMatchObject({ statusCode: 400 });
  expect(await prisma.forecastArchive.count({ where: { scope: "FG_GENERAL", month: HIST_MONTH, year: HIST_YEAR } })).toBe(0);
  expect(await prisma.forecastPeriodGate.count({ where: { scope: "FG_GENERAL", month: HIST_MONTH, year: HIST_YEAR } })).toBe(0);
  expect((await prisma.forecast.findFirstOrThrow({ where: { fg_id: first.id, month: HIST_MONTH, year: HIST_YEAR } })).status).toBe("DRAFT");
});
