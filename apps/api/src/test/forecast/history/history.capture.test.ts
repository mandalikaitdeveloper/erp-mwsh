import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { ForecastArchivePayloadSchema } from "@erp/shared/forecast/history/history.schema";
import { finalizeHistory } from "../../../modules/application/forecast/history/history.capture.shared.js";
import {
  cleanupHistoryFixtures,
  ensureForecastSetting,
  HIST_ACTOR,
  HIST_MONTH,
  HIST_YEAR,
  seedForecastRow,
  seedGeneralFg,
  seedOthersFg,
  seedOthersRm,
  seedRegularRm,
} from "./history.fixtures.js";

const GENERAL_FG_COUNT = 30;

const previewKind = (payload: unknown): unknown =>
  typeof payload === "object" && payload !== null
    ? (payload as { kind?: unknown }).kind
    : undefined;

beforeAll(async () => {
  await ensureForecastSetting();
});

beforeEach(cleanupHistoryFixtures);
afterEach(cleanupHistoryFixtures);
afterAll(cleanupHistoryFixtures);

describe("captureForecastArchive", () => {
  test("captures every FG in scope, excludes Others and stores validated payloads", async () => {
    const generals = [];
    for (let index = 0; index < GENERAL_FG_COUNT; index += 1) {
      generals.push(await seedGeneralFg(String(index).padStart(2, "0")));
    }
    const others = await seedOthersFg("A");
    await seedForecastRow(generals[0]!.id, HIST_YEAR, HIST_MONTH, 250);
    await seedForecastRow(others.id, HIST_YEAR, HIST_MONTH, 90);

    const result = await finalizeHistory(
      prisma,
      { scope: "FG_GENERAL", month: HIST_MONTH, year: HIST_YEAR, horizon: 4 },
      HIST_ACTOR,
    );

    expect(result.reused).toBe(false);
    // Capture is scope-global across the shared test DB, so assert containment
    // (all 30 fixture FGs) rather than an exact total.
    expect(result.count).toBeGreaterThanOrEqual(GENERAL_FG_COUNT);
    expect(result.context.state).toBe("COMPLETE");
    expect(result.context.source).toBe("FG_MODEL");
    expect(result.context.horizon).toBe(4);

    const header = await prisma.forecastArchive.findUniqueOrThrow({
      where: { id: result.context.archive_id },
    });
    expect(header.completeness).toBe("COMPLETE");
    expect(header.schema_version).toBe(1);
    expect(header.po_months).toBeNull();

    const rows = await prisma.forecastArchiveRow.findMany({
      where: { archive_id: result.context.archive_id },
    });
    const capturedKeys = new Set(rows.map((row) => row.entity_key));
    for (const fg of generals) expect(capturedKeys.has(fg.id)).toBe(true);
    for (const row of rows) {
      expect(ForecastArchivePayloadSchema.safeParse(row.payload).success).toBe(true);
      expect(previewKind(row.payload)).toBe("FG");
    }
    // The Others FG is never captured by the General scope.
    expect(capturedKeys.has(others.id)).toBe(false);

    // General finalize finalizes its own engine rows only.
    const othersForecast = await prisma.forecast.findFirstOrThrow({
      where: { fg_id: others.id, month: HIST_MONTH, year: HIST_YEAR },
    });
    expect(othersForecast.status).toBe("DRAFT");
  });

  test("duplicate finalize with the same horizon is idempotent", async () => {
    await seedGeneralFg("DUP");
    const request = { scope: "FG_GENERAL", month: HIST_MONTH, year: HIST_YEAR, horizon: 4 } as const;
    const first = await finalizeHistory(prisma, request, HIST_ACTOR);
    const second = await finalizeHistory(prisma, request, HIST_ACTOR);
    expect(second.reused).toBe(true);
    expect(second.context.archive_id).toBe(first.context.archive_id);
    expect(
      await prisma.forecastArchive.count({
        where: { scope: "FG_GENERAL", year: HIST_YEAR, month: HIST_MONTH },
      }),
    ).toBe(1);
  });

  test("incompatible horizon after finalize is rejected", async () => {
    await seedGeneralFg("CONFLICT");
    await finalizeHistory(
      prisma,
      { scope: "FG_GENERAL", month: HIST_MONTH, year: HIST_YEAR, horizon: 4 },
      HIST_ACTOR,
    );
    await expect(
      finalizeHistory(
        prisma,
        { scope: "FG_GENERAL", month: HIST_MONTH, year: HIST_YEAR, horizon: 6 },
        HIST_ACTOR,
      ),
    ).rejects.toMatchObject({ code: "FORECAST_PERIOD_FINALIZED" });
  });

  test("Others scope captures only Others FGs", async () => {
    await seedGeneralFg("GEN");
    const others = await seedOthersFg("B");
    const result = await finalizeHistory(
      prisma,
      { scope: "FG_OTHERS", month: HIST_MONTH, year: HIST_YEAR, horizon: 4 },
      HIST_ACTOR,
    );
    const rows = await prisma.forecastArchiveRow.findMany({
      where: { archive_id: result.context.archive_id },
    });
    const capturedKeys = new Set(rows.map((row) => row.entity_key));
    expect(capturedKeys.has(others.id)).toBe(true);
    for (const row of rows) {
      expect(previewKind(row.payload)).toBe("FG");
    }
  });
});

describe("captureRmArchive", () => {
  test("captures regular RMs and excludes Others RMs", async () => {
    const first = await seedRegularRm("A");
    const second = await seedRegularRm("B");
    const others = await seedOthersRm("A");

    const result = await finalizeHistory(
      prisma,
      { scope: "RM", month: HIST_MONTH, year: HIST_YEAR, horizon: 4, poMonths: 3 },
      HIST_ACTOR,
    );

    expect(result.context.scope).toBe("RM");
    expect(result.count).toBeGreaterThanOrEqual(2);
    const rows = await prisma.forecastArchiveRow.findMany({
      where: { archive_id: result.context.archive_id },
    });
    const entityKeys = new Set(rows.map((row) => row.entity_key));
    expect(entityKeys.has(first.id)).toBe(true);
    expect(entityKeys.has(second.id)).toBe(true);
    expect(entityKeys.has(others.id)).toBe(false);
    for (const row of rows) {
      expect(previewKind(row.payload)).toBe("RM");
    }
  });
});
