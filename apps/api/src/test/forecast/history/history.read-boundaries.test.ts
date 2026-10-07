import { beforeEach, afterEach, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { finalizeHistory, toInputJson } from "../../../modules/application/forecast/history/history.capture.shared.js";
import { getForecastDetail, getForecast } from "../../../modules/application/forecast/internal/forecast.read.shared.js";
import { cleanupHistoryFixtures, ensureForecastSetting, seedGeneralFg, seedOthersFg, seedForecastRow, HIST_ACTOR, HIST_YEAR, HIST_MONTH } from "./history.fixtures.js";
beforeEach(async () => { await cleanupHistoryFixtures(); await ensureForecastSetting(); });
afterEach(cleanupHistoryFixtures);
test("finalized Others cannot block live General detail for the same anchor", async () => {
    const fg = await seedGeneralFg("SCOPE"); const others = await seedOthersFg("SCOPE");
    await seedForecastRow(fg.id, HIST_YEAR, HIST_MONTH, 100); await seedForecastRow(others.id, HIST_YEAR, HIST_MONTH, 250);
    await finalizeHistory(prisma, { scope: "FG_OTHERS", month: HIST_MONTH, year: HIST_YEAR, horizon: 4 }, HIST_ACTOR);
    expect(await getForecastDetail(prisma, fg.slug, HIST_MONTH, HIST_YEAR)).toMatchObject({ fg_slug: fg.slug, history: { state: "LIVE", scope: "FG_GENERAL" } });
});
test.each(["version", "identity"])("corrupt archive %s fails closed instead of live fallback", async (fault) => {
    await seedGeneralFg("CORRUPT");
    const archive = await finalizeHistory(prisma, { scope: "FG_GENERAL", month: HIST_MONTH, year: HIST_YEAR, horizon: 4 }, HIST_ACTOR);
    const context = { ...archive.context, ...(fault === "version" ? { schema_version: 999 } : { month: 1 }) };
    await prisma.forecastArchive.update({ where: { id: archive.context.archive_id }, data: { context: toInputJson(context) } });
    await expect(getForecast(prisma, { start_month: HIST_MONTH, start_year: HIST_YEAR })).rejects.toMatchObject({ code: "FORECAST_HISTORY_UNAVAILABLE" });
});
