import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { finalizeHistory } from "../../../modules/application/forecast/history/history.capture.shared.js";
import { getForecast, getForecastDetail } from "../../../modules/application/forecast/internal/forecast.read.shared.js";
import {
  cleanupHistoryFixtures,
  ensureForecastSetting,
  HIST_ACTOR,
  HIST_MONTH,
  HIST_YEAR,
  seedForecastRow,
  seedGeneralFg,
} from "./history.fixtures.js";

const readList = (month: number, year: number) =>
  getForecast(prisma, {
    start_month: month,
    start_year: year,
    horizon: 4,
    is_others: false,
  });

beforeAll(async () => {
  await ensureForecastSetting();
});
beforeEach(cleanupHistoryFixtures);
afterEach(cleanupHistoryFixtures);
afterAll(cleanupHistoryFixtures);

describe("history read routing", () => {
  test("archived anchor ignores later name/status/forecast edits", async () => {
    const first = await seedGeneralFg("READ-A");
    const second = await seedGeneralFg("READ-B");
    await seedForecastRow(first.id, HIST_YEAR, HIST_MONTH, 250);
    await seedForecastRow(second.id, HIST_YEAR, HIST_MONTH, 400);

    await finalizeHistory(
      prisma,
      { scope: "FG_GENERAL", month: HIST_MONTH, year: HIST_YEAR, horizon: 4 },
      HIST_ACTOR,
    );

    const before = await readList(HIST_MONTH, HIST_YEAR);
    expect(before.history?.state).toBe("COMPLETE");
    const beforeFirst = before.items.find((item) => item.fg_slug === first.slug);
    expect(beforeFirst?.fg_name).toBe("History FG READ-A");

    // Mutate live master + engine + soft-delete the second FG.
    await prisma.finishGood.update({
      where: { id: first.id },
      data: { name: "Renamed", code: "RENAMED-CODE" },
    });
    await prisma.forecast.updateMany({
      where: { fg_id: first.id, month: HIST_MONTH, year: HIST_YEAR },
      data: { need_produce: 9999, status: "DRAFT" },
    });
    await prisma.finishGood.update({
      where: { id: second.id },
      data: { deleted_at: new Date() },
    });

    const after = await readList(HIST_MONTH, HIST_YEAR);
    const afterFirst = after.items.find((item) => item.fg_slug === first.slug);
    const afterSecond = after.items.find((item) => item.fg_slug === second.slug);
    // Captured membership + values survive rename, edit and soft-delete.
    expect(afterFirst?.fg_name).toBe("History FG READ-A");
    expect(afterFirst?.need_produce).toBe(250);
    expect(afterSecond).toBeDefined();
  });

  test("captured slug detail resolves before live status checks", async () => {
    const fg = await seedGeneralFg("READ-SLUG");
    await seedForecastRow(fg.id, HIST_YEAR, HIST_MONTH, 120);
    await finalizeHistory(
      prisma,
      { scope: "FG_GENERAL", month: HIST_MONTH, year: HIST_YEAR, horizon: 4 },
      HIST_ACTOR,
    );

    await prisma.finishGood.update({
      where: { id: fg.id },
      data: { slug: `${fg.slug}-renamed`, name: "Renamed After Capture", status: "DISCONTINUE" },
    });

    const detail = await getForecastDetail(prisma, fg.slug, HIST_MONTH, HIST_YEAR);
    expect(detail.fg_name).toBe("History FG READ-SLUG");
    expect(detail.history?.state).toBe("COMPLETE");
  });

  test("a later anchor period stays live and reflects edits", async () => {
    const fg = await seedGeneralFg("READ-NEXT");
    await seedForecastRow(fg.id, HIST_YEAR, HIST_MONTH, 100);
    await finalizeHistory(
      prisma,
      { scope: "FG_GENERAL", month: HIST_MONTH, year: HIST_YEAR, horizon: 4 },
      HIST_ACTOR,
    );

    await seedForecastRow(fg.id, HIST_YEAR, HIST_MONTH + 1, 777);
    const next = await readList(HIST_MONTH + 1, HIST_YEAR);
    expect(next.history?.state).toBe("LIVE");
    const nextFg = next.items.find((item) => item.fg_slug === fg.slug);
    expect(nextFg?.need_produce).toBe(777);
  });

  test("legacy archives report incomplete history and list empty", async () => {
    const fg = await seedGeneralFg("READ-LEGACY");
    await seedForecastRow(fg.id, HIST_YEAR, HIST_MONTH, 50);
    await prisma.forecastArchive.create({
      data: {
        scope: "FG_GENERAL",
        year: HIST_YEAR,
        month: HIST_MONTH,
        completeness: "LEGACY_INCOMPLETE",
        schema_version: 0,
        context: { state: "LEGACY_INCOMPLETE", classification_basis: "CURRENT_MASTER_AT_MIGRATION" },
      },
    });

    const list = await readList(HIST_MONTH, HIST_YEAR);
    expect(list.history?.state).toBe("LEGACY_INCOMPLETE");
    expect(list.items).toHaveLength(0);
    await expect(getForecastDetail(prisma, fg.slug, HIST_MONTH, HIST_YEAR)).rejects.toMatchObject({
      code: "FORECAST_HISTORY_INCOMPLETE",
    });
  });
});
