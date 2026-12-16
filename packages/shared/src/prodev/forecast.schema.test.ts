import { describe, expect, test } from "bun:test";
import {
  RequestProdevForecastAdjustSchema,
  RequestProdevRunSchema,
  ResponseProdevForecastSchema,
  ResponseProdevRunSchema,
} from "./forecast.schema.ts";

describe("Prodev run request", () => {
  test("an empty body runs with the AUTO model by default (BR4)", () => {
    expect(RequestProdevRunSchema.parse({}).model_used).toBe("AUTO");
  });

  test("accepts a runnable model, rejects PERCENTAGE (Prodev uses the MODEL engine), unknown models, and extra keys", () => {
    expect(RequestProdevRunSchema.parse({ model_used: "ETS" }).model_used).toBe("ETS");
    expect(RequestProdevRunSchema.safeParse({ model_used: "PERCENTAGE" }).success).toBe(false);
    expect(RequestProdevRunSchema.safeParse({ model_used: "MAGIC" }).success).toBe(false);
    expect(RequestProdevRunSchema.safeParse({ horizon: 3 }).success).toBe(false);
    expect(RequestProdevRunSchema.safeParse({ final_forecast: 3 }).success).toBe(false);
  });
});

describe("Prodev forecast adjust request (BR22)", () => {
  const body = { item_id: "00000000-0000-4000-8000-000000000001", month: 3, year: 2027, final_forecast: 120, version: 1 };
  const ok = (value: unknown) => RequestProdevForecastAdjustSchema.safeParse(value).success;

  test("accepts one member and month with the row version", () => {
    expect(RequestProdevForecastAdjustSchema.parse(body).final_forecast).toBe(120);
    expect(ok({ ...body, final_forecast: 0 })).toBe(true);
    expect(ok({ ...body, final_forecast: 12.25 })).toBe(true);
  });

  test("needs the version, and the version must be a positive integer", () => {
    expect(ok({ ...body, version: undefined })).toBe(false);
    expect(ok({ ...body, version: 0 })).toBe(false);
    expect(ok({ ...body, version: 1.5 })).toBe(false);
  });

  test("rejects a negative, a 3-decimal, a string, or a huge forecast", () => {
    for (const final_forecast of [-1, 1.005, "10", Number.NaN, Number.MAX_SAFE_INTEGER]) {
      expect(ok({ ...body, final_forecast })).toBe(false);
    }
  });

  test("bounds month and year, caps the slug, and is strict", () => {
    for (const patch of [{ month: 0 }, { month: 13 }, { year: 1999 }, { year: 2101 }, { item_id: "" }, { item_id: "aurora-100" }, { safety_quantity: 1 }, { base_forecast: 1 }]) {
      expect(ok({ ...body, ...patch })).toBe(false);
    }
  });
});

describe("Prodev run and forecast responses", () => {
  test("run response counts members and rows", () => {
    expect(ResponseProdevRunSchema.parse({ member_count: 3, row_count: 18 }).row_count).toBe(18);
    expect(ResponseProdevRunSchema.safeParse({ member_count: "3", row_count: 18 }).success).toBe(false);
  });

  const month = {
    year: 2027, month: 3, base_forecast: 100.5, final_forecast: 120, safety_quantity: 8.25, version: 2,
    is_adjusted: true, adjusted_by: "a@b.c", adjusted_at: "2026-11-05T00:00:00.000Z",
  };
  const forecast = {
    members: [{
      item_id: "00000000-0000-4000-8000-000000000001", sku: "PP100E-AURORA", name: "AURORA 100", role: "MAIN_BOTTLE", model_used: "ETS",
      months: [month, { ...month, month: 4, is_adjusted: false, adjusted_by: null, adjusted_at: null }],
    }],
  };

  test("lists the forecast per member and month with numbers as numbers", () => {
    const parsed = ResponseProdevForecastSchema.parse(forecast);
    expect(parsed.members[0]?.months).toHaveLength(2);
    expect(parsed.members[0]?.months[0]?.adjusted_at).toBeInstanceOf(Date);
  });

  test("a member without a run has no model and no months", () => {
    expect(ResponseProdevForecastSchema.safeParse({ members: [{ ...forecast.members[0], model_used: null, months: [] }] }).success).toBe(true);
  });

  test("rejects a string quantity and more than 12 months", () => {
    expect(ResponseProdevForecastSchema.safeParse({ members: [{ ...forecast.members[0], months: [{ ...month, final_forecast: "120" }] }] }).success).toBe(false);
    expect(ResponseProdevForecastSchema.safeParse({ members: [{ ...forecast.members[0], months: Array.from({ length: 13 }, () => month) }] }).success).toBe(false);
  });
});

describe("S9a forecast contract on items (ID4)", () => {
  test("the adjustment names the member by item id", () => {
    const body = { item_id: "00000000-0000-4000-8000-000000000001", month: 1, year: 2027, final_forecast: 10, version: 1 };
    expect(RequestProdevForecastAdjustSchema.safeParse(body).success).toBe(true);
    expect(RequestProdevForecastAdjustSchema.safeParse({ ...body, item_id: undefined, fg_slug: "x" }).success).toBe(false);
  });
});
