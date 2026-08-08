import { describe, test, expect } from "bun:test";
import {
  RequestForecastRmSchema,
  QueryForecastRmSchema,
  ParamForecastRmSchema,
  ResponseForecastRmSchema,
  ResponseForecastRmRunSchema,
} from "./index.ts";

describe("Forecast RM contracts", () => {
  test("RequestForecastRmSchema accepts a full run payload", () => {
    const parsed = RequestForecastRmSchema.safeParse({
      rm_slug: "kain-katun",
      start_month: 1,
      start_year: 2026,
      horizon: 4,
      model_used: "AUTO",
    });
    expect(parsed.success).toBe(true);
  });

  test("RequestForecastRmSchema rejects an out-of-range month", () => {
    const parsed = RequestForecastRmSchema.safeParse({ month: 13, year: 2026 });
    expect(parsed.success).toBe(false);
  });

  test("ParamForecastRmSchema requires a non-empty rm_slug", () => {
    expect(ParamForecastRmSchema.safeParse({ rm_slug: "" }).success).toBe(false);
    expect(ParamForecastRmSchema.safeParse({ rm_slug: "kain-katun" }).success).toBe(true);
  });

  test("ResponseForecastRmSchema requires exactly 3 sales_history entries", () => {
    const base = {
      rm_slug: "kain-katun",
      rm_code: null,
      rm_name: "Kain Katun",
      z_value: 1.65,
      lead_time: 14,
      current_stock: 100,
      need_produce: 0,
      total_forecast: 0,
      safety_stock: 0,
      total_demand: 0,
      add_ss_ratio: 0,
      monthly_data: [],
      safety_stock_summary: null,
      recipe_forecast_needed: 0,
      recipe_recommendation_qty: 0,
      recipe_safety_stock_avg: 0,
      recipe_source_fg_count: 0,
    };
    expect(
      ResponseForecastRmSchema.safeParse({
        ...base,
        sales_history: [
          { month: 1, year: 2026, actual_sales: 0 },
          { month: 2, year: 2026, actual_sales: 0 },
        ],
      }).success,
    ).toBe(false);
    expect(
      ResponseForecastRmSchema.safeParse({
        ...base,
        sales_history: [
          { month: 11, year: 2025, actual_sales: 0 },
          { month: 12, year: 2025, actual_sales: 0 },
          { month: 1, year: 2026, actual_sales: 0 },
        ],
      }).success,
    ).toBe(true);
  });

  test("ResponseForecastRmRunSchema carries skip_reasons alongside skipped_rms", () => {
    const parsed = ResponseForecastRmRunSchema.safeParse({
      message: "Forecast RM berhasil disimpan: 3 record.",
      processed_rm_count: 1,
      processed_record_count: 3,
      skipped_rm_count: 1,
      skipped_rms: ["kain-linen"],
    });
    expect(parsed.success).toBe(true);
  });

  test("QueryForecastRmSchema mirrors QueryForecastSchema's shape", () => {
    expect(QueryForecastRmSchema.safeParse({ page: 1, take: 25, sortBy: "code" }).success).toBe(true);
  });

  test("ResponseForecastRmSchema requires the recipe-recommendation fields", () => {
    const base = {
      rm_slug: "kain-katun",
      rm_code: null,
      rm_name: "Kain Katun",
      z_value: 1.65,
      lead_time: 14,
      current_stock: 100,
      need_produce: 0,
      total_forecast: 0,
      safety_stock: 0,
      total_demand: 0,
      add_ss_ratio: 0,
      sales_history: [
        { month: 11, year: 2025, actual_sales: 0 },
        { month: 12, year: 2025, actual_sales: 0 },
        { month: 1, year: 2026, actual_sales: 0 },
      ],
      monthly_data: [],
      safety_stock_summary: null,
    };
    expect(ResponseForecastRmSchema.safeParse(base).success).toBe(false);
    expect(
      ResponseForecastRmSchema.safeParse({
        ...base,
        recipe_forecast_needed: 120,
        recipe_recommendation_qty: 20,
        recipe_safety_stock_avg: 55.5,
        recipe_source_fg_count: 2,
      }).success,
    ).toBe(true);
  });

  test("QueryForecastRmSchema accepts recipe_sales_months and recipe_horizon_months in range 1-12", () => {
    expect(QueryForecastRmSchema.safeParse({ recipe_sales_months: 3, recipe_horizon_months: 1 }).success).toBe(true);
    expect(QueryForecastRmSchema.safeParse({ recipe_sales_months: 0 }).success).toBe(false);
    expect(QueryForecastRmSchema.safeParse({ recipe_horizon_months: 13 }).success).toBe(false);
  });
});
