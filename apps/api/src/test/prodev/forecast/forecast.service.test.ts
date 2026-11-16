import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as forecastService from "../../../modules/application/prodev/forecast/forecast.service.js";
import * as projectionService from "../../../modules/application/prodev/projection/projection.service.js";
import { ResponseProdevForecastSchema, ResponseProdevRunSchema } from "../../../modules/application/prodev/forecast/forecast.schema.js";
import { runForecastEngine, type ForecastModelKey } from "../../../lib/planning/forecast.engine.js";
import { leadTimeFactor, normalizeEngineForecast, resolveMae, safetyStockQty } from "../../../lib/planning/forecast.formula.utils.js";
import { lockWaiters, waitUntil } from "../../forecast/discontinue/discontinue.fixtures.js";
import { ACTOR, PRDV, addIssuance, cleanupProdev, createChannel, createFg, createGroup, createRm, fgCode, pinForecastSetting } from "../prodev.fixtures.js";

let restoreSetting: () => Promise<void>;
beforeAll(async () => {
  restoreSetting = await pinForecastSetting({ sales_history_months: 6, use_lead_time: false });
});
afterAll(async () => {
  await cleanupProdev();
  await restoreSetting();
});
beforeEach(cleanupProdev);
afterEach(cleanupProdev);

const MAIN_SERIES = [10, 20, 30, 40, 50, 60];
const VIAL_SERIES = [5, 5, 5, 5, 5, 5];
// Six history months before a June 2031 launch: December 2030 to May 2031.
const HISTORY = [{ year: 2030, month: 12 }, ...[1, 2, 3, 4, 5].map((month) => ({ year: 2031, month }))];
const HORIZON = 3;
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

async function seedProjection(options: { leadTime?: number } = {}) {
  const channel = await createChannel();
  const referenceGroup = await createGroup("PRDV Fc Ref");
  const refMain = await createFg({ code: fgCode("FCREFMAIN"), name: "PRDV FC REF 100", status: "ACTIVE", group_id: referenceGroup.id, role: "MAIN_BOTTLE" });
  const refVial = await createFg({ code: fgCode("FCREFVIAL"), name: "PRDV FC REF 2", status: "ACTIVE", group_id: referenceGroup.id, role: "VIAL" });
  for (const [index, period] of HISTORY.entries()) {
    await addIssuance(refMain.id, channel.id, period, MAIN_SERIES[index]!);
    await addIssuance(refVial.id, channel.id, period, VIAL_SERIES[index]!);
  }
  const rm = await createRm("fc1");
  // The new FG sit in a NEW_LAUNCHING group that the Projection adopts (plan N7).
  const adoptedGroup = await createGroup("PRDV Fc");
  const newMain = await createFg({
    code: `PP100E-${PRDV}`, name: "PRDV FC 100", size: 100, category_slug: "edp", group_id: adoptedGroup.id, role: "MAIN_BOTTLE",
    ...(options.leadTime ? { lead_time: options.leadTime } : {}),
  });
  const newVial = await createFg({ code: `V2E-${PRDV}`, name: "PRDV FC 2", size: 2, category_slug: "edp", group_id: adoptedGroup.id, role: "VIAL" });
  const request = {
    group: { mode: "ADOPT" as const, group_id: adoptedGroup.id, gender: "UNISEX" as const },
    reference_group_id: referenceGroup.id,
    launch_month: 6,
    launch_year: 2031,
    horizon: HORIZON,
    members: [
      { fg_slug: newMain.slug, reference_fg_slug: refMain.slug, bom: [{ rm_slug: rm.slug, quantity: 1 }] },
      { fg_slug: newVial.slug, reference_fg_slug: refVial.slug, bom: [{ rm_slug: rm.slug, quantity: 1 }] },
    ],
  };
  const projection = await projectionService.create(request, ACTOR);
  return { projection, newMain, newVial, request };
}

/** What the engine gives for a series, with the General MODEL run rules (N5). */
const expectedRun = (series: number[], model: ForecastModelKey, options: { useLeadTime?: boolean; leadTime?: number; z?: number } = {}) => {
  const result = runForecastEngine(model, series, HORIZON, { selectionMetric: "MAE", mapeThreshold: null, metricMode: "ROLLING" });
  const forecasted = result.forecasted.map(normalizeEngineForecast);
  const mae = resolveMae(result.mae, forecasted[0] ?? 0, series[series.length - 1] ?? 0);
  const factor = leadTimeFactor(options.useLeadTime ?? false, options.leadTime ?? 30);
  return { forecasted, safety: safetyStockQty(options.z ?? 1.65, mae, factor), model: result.modelActuallyUsed };
};

const rowsOf = (fgId: string) => prisma.prodevForecast.findMany({ where: { fg_id: fgId }, orderBy: [{ year: "asc" }, { month: "asc" }] });

describe("run", () => {
  test("stores the engine forecast and the safety per member and month, and leaves `forecasts` alone (AC3, BR4, N5)", async () => {
    const { projection, newMain, newVial } = await seedProjection();

    const result = await forecastService.run(projection.id, { model_used: "LINEAR_REGRESSION" });

    expect(ResponseProdevRunSchema.safeParse(result).success).toBe(true);
    expect(result).toEqual({ member_count: 2, row_count: 6 });
    const mainRows = await rowsOf(newMain.id);
    expect(mainRows.map((row) => [row.year, row.month])).toEqual([[2031, 6], [2031, 7], [2031, 8]]);
    expect(mainRows.map((row) => Number(row.base_forecast))).toEqual([70, 80, 90]);
    expect(mainRows.map((row) => Number(row.final_forecast))).toEqual([70, 80, 90]);
    const expectedMain = expectedRun(MAIN_SERIES, "LINEAR_REGRESSION");
    expect(expectedMain.safety).toBeGreaterThan(0);
    for (const row of mainRows) {
      expect(Number(row.safety_quantity)).toBeCloseTo(expectedMain.safety, 2);
      expect(row.model_used).toBe("LINEAR_REGRESSION");
      expect(row.version).toBe(1);
      expect(row.adjusted_at).toBeNull();
    }
    const vialRows = await rowsOf(newVial.id);
    expect(vialRows.map((row) => Number(row.final_forecast))).toEqual([5, 5, 5]);
    expect(await prisma.forecast.count({ where: { fg_id: { in: [newMain.id, newVial.id] } } })).toBe(0);
  });

  test("defaults to AUTO and stores the concrete model the engine chose", async () => {
    const { projection, newMain } = await seedProjection();

    await forecastService.run(projection.id, {});

    const expected = expectedRun(MAIN_SERIES, "AUTO");
    const rows = await rowsOf(newMain.id);
    expect(rows.map((row) => row.model_used)).toEqual([expected.model, expected.model, expected.model]);
    expect(expected.model).not.toBe("AUTO");
    expect(rows.map((row) => Number(row.base_forecast))).toEqual(expected.forecasted.map((value) => Number(value.toFixed(2))));
  });

  test("scales the safety with the lead-time factor when the setting is on (BR4)", async () => {
    const { projection, newMain } = await seedProjection({ leadTime: 120 });
    const restore = await pinForecastSetting({ use_lead_time: true });
    try {
      await forecastService.run(projection.id, { model_used: "LINEAR_REGRESSION" });
    } finally {
      await restore();
    }

    const expected = expectedRun(MAIN_SERIES, "LINEAR_REGRESSION", { useLeadTime: true, leadTime: 120 });
    const withoutLeadTime = expectedRun(MAIN_SERIES, "LINEAR_REGRESSION");
    expect(expected.safety).toBeCloseTo(withoutLeadTime.safety * 2, 6);
    expect(Number((await rowsOf(newMain.id))[0]!.safety_quantity)).toBeCloseTo(expected.safety, 2);
  });

  test("a new run replaces the rows, drops the adjustments, and raises the row version", async () => {
    const { projection, newMain } = await seedProjection();
    await forecastService.run(projection.id, { model_used: "LINEAR_REGRESSION" });
    await forecastService.adjust(projection.id, { fg_slug: newMain.slug, year: 2031, month: 7, final_forecast: 999, version: 1 }, ACTOR);

    await forecastService.run(projection.id, { model_used: "LINEAR_REGRESSION" });

    const rows = await rowsOf(newMain.id);
    expect(rows).toHaveLength(3);
    expect(rows.map((row) => Number(row.final_forecast))).toEqual([70, 80, 90]);
    expect(rows.map((row) => row.version)).toEqual([2, 3, 2]);
    expect(rows.every((row) => row.adjusted_at === null && row.adjusted_by === null)).toBe(true);
    expect(await prisma.prodevForecast.count()).toBe(6);
  });

  test("two runs in parallel finish one after the other and leave one row per member and month", async () => {
    const { projection } = await seedProjection();

    const results = await Promise.allSettled([
      forecastService.run(projection.id, { model_used: "LINEAR_REGRESSION" }),
      forecastService.run(projection.id, { model_used: "LINEAR_REGRESSION" }),
    ]);

    expect(results.map((result) => result.status)).toEqual(["fulfilled", "fulfilled"]);
    expect(await prisma.prodevForecast.count()).toBe(6);
  });

  test("never repeats a row version after an edit deletes the rows, so a stale PATCH gets 409 (D12, BR22, T07)", async () => {
    const { projection, newMain, request } = await seedProjection();
    await forecastService.run(projection.id, { model_used: "LINEAR_REGRESSION" });
    const staleVersion = (await rowsOf(newMain.id))[1]!.version;
    await projectionService.update(projection.id, { ...request, version: projection.version, horizon: 4 }, ACTOR);

    await forecastService.run(projection.id, { model_used: "LINEAR_REGRESSION" });

    const rows = await rowsOf(newMain.id);
    expect(rows).toHaveLength(4);
    expect(rows.every((row) => row.version > staleVersion)).toBe(true);
    await expect(forecastService.adjust(projection.id, { fg_slug: newMain.slug, year: 2031, month: 7, final_forecast: 5, version: staleVersion }, ACTOR))
      .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
    const current = rows[1]!.version;
    await forecastService.adjust(projection.id, { fg_slug: newMain.slug, year: 2031, month: 7, final_forecast: 5, version: current }, ACTOR);
    expect(Number((await rowsOf(newMain.id))[1]!.final_forecast)).toBe(5);
  });

  test("refuses a FINISHED Projection with 409 and an unknown id with 404 (BR16, BR18)", async () => {
    const { projection } = await seedProjection();
    await prisma.prodevProjection.update({ where: { id: projection.id }, data: { status: "FINISHED" } });

    await expect(forecastService.run(projection.id, {})).rejects.toMatchObject({ statusCode: 409 });
    await expect(forecastService.run(UNKNOWN_ID, {})).rejects.toMatchObject({ statusCode: 404 });
    expect(await prisma.prodevForecast.count()).toBe(0);
  });
});

describe("adjust", () => {
  const adjustMain = (projectionId: string, slug: string, overrides: Partial<Parameters<typeof forecastService.adjust>[1]> = {}) =>
    forecastService.adjust(projectionId, { fg_slug: slug, year: 2031, month: 7, final_forecast: 123.45, version: 1, ...overrides }, ACTOR);

  test("replaces final_forecast, keeps base and safety, and records who adjusted (BR4, BR22)", async () => {
    const { projection, newMain } = await seedProjection();
    await forecastService.run(projection.id, { model_used: "LINEAR_REGRESSION" });
    const before = (await rowsOf(newMain.id))[1]!;

    const result = await adjustMain(projection.id, newMain.slug);

    expect(ResponseProdevForecastSchema.safeParse(result).success).toBe(true);
    const month = result.members.find((member) => member.fg_slug === newMain.slug)!.months.find((entry) => entry.month === 7)!;
    expect(month).toMatchObject({ final_forecast: 123.45, base_forecast: 80, version: 2, is_adjusted: true, adjusted_by: ACTOR });
    expect(month.adjusted_at).not.toBeNull();
    expect(month.safety_quantity).toBeCloseTo(Number(before.safety_quantity), 6);
    const rows = await rowsOf(newMain.id);
    expect(rows.map((row) => Number(row.final_forecast))).toEqual([70, 123.45, 90]);
    expect(rows.map((row) => row.version)).toEqual([1, 2, 1]);
  });

  test("refuses a stale version with 409 and writes nothing (BR22, AB6)", async () => {
    const { projection, newMain } = await seedProjection();
    await forecastService.run(projection.id, { model_used: "LINEAR_REGRESSION" });
    await adjustMain(projection.id, newMain.slug);

    await expect(adjustMain(projection.id, newMain.slug, { final_forecast: 5, version: 1 })).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

    expect(Number((await rowsOf(newMain.id))[1]!.final_forecast)).toBe(123.45);
  });

  test("two adjustments with the same version give one success and one 409 (T07)", async () => {
    const { projection, newMain } = await seedProjection();
    await forecastService.run(projection.id, { model_used: "LINEAR_REGRESSION" });

    const results = await Promise.allSettled([
      adjustMain(projection.id, newMain.slug, { final_forecast: 11 }),
      adjustMain(projection.id, newMain.slug, { final_forecast: 22 }),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
    expect(rejected?.reason).toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
    expect((await rowsOf(newMain.id))[1]!.version).toBe(2);
  });

  test("returns 404 for a member or month without a forecast row, and before any run", async () => {
    const { projection, newMain } = await seedProjection();
    await expect(adjustMain(projection.id, newMain.slug)).rejects.toMatchObject({ statusCode: 404 });
    await forecastService.run(projection.id, { model_used: "LINEAR_REGRESSION" });

    await expect(adjustMain(projection.id, "prdv-unknown-fg")).rejects.toMatchObject({ statusCode: 404 });
    await expect(adjustMain(projection.id, newMain.slug, { month: 12 })).rejects.toMatchObject({ statusCode: 404 });
    await expect(adjustMain(UNKNOWN_ID, newMain.slug)).rejects.toMatchObject({ statusCode: 404 });
  });

  test("refuses a FINISHED Projection with 409", async () => {
    const { projection, newMain } = await seedProjection();
    await forecastService.run(projection.id, { model_used: "LINEAR_REGRESSION" });
    await prisma.prodevProjection.update({ where: { id: projection.id }, data: { status: "FINISHED" } });

    await expect(adjustMain(projection.id, newMain.slug)).rejects.toMatchObject({ statusCode: 409 });

    expect(Number((await rowsOf(newMain.id))[1]!.final_forecast)).toBe(80);
  });
});

describe("read", () => {
  test("returns members without a run with no model and no months", async () => {
    const { projection, newMain, newVial } = await seedProjection();

    const result = await forecastService.read(projection.id);

    expect(ResponseProdevForecastSchema.safeParse(result).success).toBe(true);
    expect(result.members.map((member) => [member.fg_code, member.role, member.model_used, member.months])).toEqual([
      [newMain.code, "MAIN_BOTTLE", null, []],
      [newVial.code, "VIAL", null, []],
    ]);
  });

  test("returns the months in order with model, base, final, and safety", async () => {
    const { projection, newMain } = await seedProjection();
    await forecastService.run(projection.id, { model_used: "LINEAR_REGRESSION" });

    const result = await forecastService.read(projection.id);

    const main = result.members.find((member) => member.fg_slug === newMain.slug)!;
    expect(main.model_used).toBe("LINEAR_REGRESSION");
    expect(main.months.map((month) => [month.year, month.month, month.final_forecast, month.is_adjusted])).toEqual([
      [2031, 6, 70, false], [2031, 7, 80, false], [2031, 8, 90, false],
    ]);
    await expect(forecastService.read(UNKNOWN_ID)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("N3, IM4: the member forecast parameters are read after the item lock", () => {
  test("a run that waits for the item lock uses the z value committed while it waited", async () => {
    const { projection, newMain } = await seedProjection();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const holder = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM items WHERE id = ${newMain.id} FOR UPDATE`;
      taken();
      await gate;
      await tx.finishGoodForecastParam.update({ where: { fg_id: newMain.id }, data: { z_value: 3.3 } });
    }, { timeout: 20_000 });
    await lockTaken;

    const running = forecastService.run(projection.id, { model_used: "LINEAR_REGRESSION" });
    await waitUntil(async () => (await lockWaiters()) >= 1);
    release();
    await holder;
    await running;

    const expected = expectedRun(MAIN_SERIES, "LINEAR_REGRESSION", { z: 3.3 });
    expect(Number((await rowsOf(newMain.id))[0]!.safety_quantity)).toBeCloseTo(expected.safety, 2);
  });
});
