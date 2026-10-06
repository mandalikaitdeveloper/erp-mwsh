import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { finalizeHistory } from "../../../modules/application/forecast/history/history.capture.shared.js";
import { updateManualForecast } from "../../../modules/application/forecast/internal/forecast.mutation.shared.js";
import { savePlanningOverride, resetPlanningOverride } from "../../../modules/application/forecast/rm/internal/rm-planning.mutation.shared.js";
import {
  cleanupHistoryFixtures,
  ensureForecastSetting,
  HIST_ACTOR,
  HIST_MONTH,
  HIST_YEAR,
  seedOthersFg,
  seedRegularRm,
} from "./history.fixtures.js";

beforeAll(async () => {
  await ensureForecastSetting();
});
beforeEach(cleanupHistoryFixtures);
afterEach(cleanupHistoryFixtures);
afterAll(cleanupHistoryFixtures);

describe("finalized period write guards", () => {
  test("RM planning override and reset are rejected after finalize", async () => {
    const rm = await seedRegularRm("GUARD");
    await finalizeHistory(
      prisma,
      { scope: "RM", month: HIST_MONTH, year: HIST_YEAR, horizon: 4, poMonths: 3 },
      HIST_ACTOR,
    );

    await expect(
      savePlanningOverride(
        prisma,
        { rm_slug: rm.slug, month: HIST_MONTH, year: HIST_YEAR, quantity: 5 },
        HIST_ACTOR,
      ),
    ).rejects.toMatchObject({ code: "FORECAST_PERIOD_FINALIZED" });
    await expect(
      resetPlanningOverride(
        prisma,
        { rm_slug: rm.slug, month: HIST_MONTH, year: HIST_YEAR },
        HIST_ACTOR,
      ),
    ).rejects.toMatchObject({ code: "FORECAST_PERIOD_FINALIZED" });

    expect(
      await prisma.rMNeedOverride.count({ where: { rm_id: rm.id } }),
    ).toBe(0);
  });

  test("manual adjust is rejected for a finalized anchor with no engine row", async () => {
    // Others FG deliberately has no Forecast row.
    const others = await seedOthersFg("GUARD");
    await finalizeHistory(
      prisma,
      { scope: "FG_OTHERS", month: HIST_MONTH, year: HIST_YEAR, horizon: 4 },
      HIST_ACTOR,
    );

    await expect(
      updateManualForecast(
        prisma,
        { fg_slug: others.slug, month: HIST_MONTH, year: HIST_YEAR, final_forecast: 50 },
        HIST_ACTOR,
      ),
    ).rejects.toMatchObject({ code: "FORECAST_PERIOD_FINALIZED" });

    expect(
      await prisma.forecast.count({
        where: { fg_id: others.id, month: HIST_MONTH, year: HIST_YEAR },
      }),
    ).toBe(0);
  });
});
