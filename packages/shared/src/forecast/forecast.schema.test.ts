import { describe, test, expect } from "bun:test";
import {
  RunForecastRequestSchema,
  QueryForecastSchema,
  UpdateManualForecastRequestSchema,
  UpsertSafetyRatioRequestSchema,
  ForecastSettingRequestSchema,
} from "./forecast.schema.ts";

describe("RunForecastRequestSchema", () => {
  test("defaults horizon to 12 and model_used to AUTO", () => {
    const parsed = RunForecastRequestSchema.parse({ start_month: 1, start_year: 2026 });
    expect(parsed.horizon).toBe(12);
    expect(parsed.model_used).toBe("AUTO");
  });

  test("rejects horizon above 12", () => {
    expect(() =>
      RunForecastRequestSchema.parse({ start_month: 1, start_year: 2026, horizon: 13 }),
    ).toThrow();
  });
});

describe("QueryForecastSchema", () => {
  test("defaults sortBy to code and take to 25", () => {
    const parsed = QueryForecastSchema.parse({});
    expect(parsed.sortBy).toBe("code");
    expect(parsed.take).toBe(25);
  });

  test("caps take at 500", () => {
    expect(() => QueryForecastSchema.parse({ take: 501 })).toThrow();
  });
});

describe("UpdateManualForecastRequestSchema", () => {
  test("requires a valid uuid fg_id", () => {
    expect(() =>
      UpdateManualForecastRequestSchema.parse({ fg_id: "not-a-uuid", month: 1, year: 2026 }),
    ).toThrow();
  });
});

describe("UpsertSafetyRatioRequestSchema", () => {
  test("accepts a negative add_ss_ratio", () => {
    const parsed = UpsertSafetyRatioRequestSchema.parse({
      fg_id: "a0000000-0000-4000-8000-000000000000",
      month: 1,
      year: 2026,
      add_ss_ratio: -5,
    });
    expect(parsed.add_ss_ratio).toBe(-5);
  });
});

describe("ForecastSettingRequestSchema", () => {
  test("requires a boolean use_lead_time", () => {
    expect(() => ForecastSettingRequestSchema.parse({})).toThrow();
    expect(ForecastSettingRequestSchema.parse({ use_lead_time: true }).use_lead_time).toBe(true);
  });
});
