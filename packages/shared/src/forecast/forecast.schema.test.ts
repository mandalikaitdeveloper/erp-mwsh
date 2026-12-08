import { describe, test, expect } from "bun:test";
import { readFileSync } from "node:fs";
import {
  RequestForecastSchema,
  QueryForecastSchema,
  ParamForecastSchema,
  ResponseForecastSchema,
  ResponseForecastRunSchema,
  ResponseForecastRunEnqueueSchema,
  ResponseForecastRunStatusSchema,
  ResponseForecastMutationSchema,
  ResponseForecastCountSchema,
  ResponseForecastResetSchema,
  RequestForecastReportSchema,
  RequestForecastPrintReportSchema,
  RequestForecastOthersReportSchema,
} from "./forecast.schema.ts";

const ITEM_ID = "3f2c8a14-7b6d-4e0a-9c55-1d2e3f4a5b6c";

describe("Forecast report column query", () => {
  test("preserves ordered report columns", () => {
    expect(QueryForecastSchema.parse({ export_columns: "need_produce,fg_code,forecast-values" }).export_columns)
      .toBe("need_produce,fg_code,forecast-values");
  });
  test.each(["", "actions", "select", "fg_code,fg_code", "fg_code,unknown", "fg_code,", "x".repeat(501)])("rejects invalid selection %s", (export_columns) => {
    expect(QueryForecastSchema.safeParse({ export_columns }).success).toBe(false);
  });
});

describe("Forecast response percentage parameters", () => {
  const schema = ResponseForecastSchema.pick({
    distribution_percentage: true,
    reference_distribution_percentage: true,
  });

  test.each([
    [60.25, 50.5], [0, 0], [999.99, null],
  ] as const)("preserves numeric EDAR %s and nullable Acuan %s", (edar, acuan) => {
    const fields = { distribution_percentage: edar, reference_distribution_percentage: acuan };
    expect(schema.parse(fields)).toEqual(fields);
  });

  test("requires both fields, with null allowed only for Acuan", () => {
    expect(schema.safeParse({}).success).toBe(false);
    expect(schema.safeParse({ distribution_percentage: 0 }).success).toBe(false);
    expect(schema.safeParse({ distribution_percentage: null, reference_distribution_percentage: null }).success).toBe(false);
  });

  test.each(["25", -0.01, 1000, NaN, Infinity, -Infinity])("rejects invalid percentage %s", (value) => {
    expect(schema.safeParse({ distribution_percentage: value, reference_distribution_percentage: null }).success).toBe(false);
    expect(schema.safeParse({ distribution_percentage: 0, reference_distribution_percentage: value }).success).toBe(false);
  });
});

describe("Forecast response stock allocation fields", () => {
  const baseResponse = {
    item_id: ITEM_ID,
    sku: "FG-001",
    name: "FG",
    category_name: null,
    size: null,
    unit_name: null,
    forecast_group: null,
    z_value: 1.65,
    lead_time: 30,
    current_stock: 0,
    need_produce: 0,
    total_forecast: 0,
    safety_stock: 0,
    total_demand: 0,
    add_ss_ratio: 0,
    safety_percentage: 0,
    distribution_percentage: 0,
    reference_distribution_percentage: null,
    mape: null,
    sales_history: [{ month: 1, year: 2026, actual_sales: 0 }],
    monthly_data: [{
      month: 1, year: 2026, base_forecast: 0, gross_forecast: 500, final_forecast: 0,
      trend: "STABLE" as const, status: null, is_actionable: false, additional_ratio: 0,
      safety_stock_ratio: 0, add_ss_ratio: 0, system_ratio: 0, model_used: null,
      mape: null, actual_sales: null,
    }],
    stock_surplus: 1000,
    stock_covered_until: { month: 3, year: 2026 },
    safety_stock_summary: null,
  };

  test("preserves gross, surplus and covered-until", () => {
    const parsed = ResponseForecastSchema.parse(baseResponse);
    expect(parsed.monthly_data[0]?.gross_forecast).toBe(500);
    expect(parsed.stock_surplus).toBe(1000);
    expect(parsed.stock_covered_until).toEqual({ month: 3, year: 2026 });
  });

  test("requires the new fields; gross and covered-until may be null", () => {
    expect(ResponseForecastSchema.safeParse({ ...baseResponse, stock_surplus: undefined }).success).toBe(false);
    expect(ResponseForecastSchema.safeParse({ ...baseResponse, stock_covered_until: undefined }).success).toBe(false);
    expect(ResponseForecastSchema.safeParse({ ...baseResponse, stock_covered_until: null }).success).toBe(true);
    expect(ResponseForecastSchema.safeParse({ ...baseResponse, monthly_data: [{ ...baseResponse.monthly_data[0], gross_forecast: undefined }] }).success).toBe(false);
    expect(ResponseForecastSchema.safeParse({ ...baseResponse, monthly_data: [{ ...baseResponse.monthly_data[0], gross_forecast: null }] }).success).toBe(true);
  });

  test.each(["1", NaN, Infinity, -Infinity])("rejects non-finite values %s", (value) => {
    expect(ResponseForecastSchema.safeParse({ ...baseResponse, stock_surplus: value }).success).toBe(false);
    expect(ResponseForecastSchema.safeParse({ ...baseResponse, monthly_data: [{ ...baseResponse.monthly_data[0], gross_forecast: value }] }).success).toBe(false);
  });

  test("rejects negative surplus and out-of-range covered month", () => {
    expect(ResponseForecastSchema.safeParse({ ...baseResponse, stock_surplus: -1 }).success).toBe(false);
    expect(ResponseForecastSchema.safeParse({ ...baseResponse, stock_covered_until: { month: 13, year: 2026 } }).success).toBe(false);
    expect(ResponseForecastSchema.safeParse({ ...baseResponse, stock_covered_until: { month: 0, year: 2026 } }).success).toBe(false);
  });
});

describe("ResponseForecastSchema — forecast group rank", () => {
  const row = {
    item_id: ITEM_ID, sku: "FG-001", name: "FG", category_name: null, size: null, unit_name: null,
    forecast_group: null, z_value: 1.65, lead_time: 30, current_stock: 0, need_produce: 0,
    total_forecast: 0, safety_stock: 0, total_demand: 0, stock_surplus: 0, stock_covered_until: null,
    add_ss_ratio: 0, safety_percentage: 0, distribution_percentage: 0,
    reference_distribution_percentage: null, mape: null,
    sales_history: [{ month: 1, year: 2026, actual_sales: 0 }],
    monthly_data: [], safety_stock_summary: null,
  };

  test.each([1, 6, 7, null] as const)("preserves rank %s", (forecast_group_rank) => {
    expect(ResponseForecastSchema.parse({ ...row, forecast_group_rank }).forecast_group_rank).toBe(forecast_group_rank);
  });

  test("accepts a row without the rank field", () => {
    expect(ResponseForecastSchema.safeParse(row).success).toBe(true);
  });

  test.each([0, -1, 1.5, "1"])("rejects invalid rank %s", (forecast_group_rank) => {
    expect(ResponseForecastSchema.safeParse({ ...row, forecast_group_rank }).success).toBe(false);
  });
});

describe("RequestForecastSchema — base contract", () => {
  test("accepts base fields", () => {
    const parsed = RequestForecastSchema.parse({
      item_id: ITEM_ID,
      start_month: 1,
      start_year: 2026,
      horizon: 6,
      model_used: "LINEAR_REGRESSION",
      month: 3,
      year: 2026,
      final_forecast: 10,
      additional_ratio: 5,
      add_ss_ratio: -2,
    });
    expect(parsed.model_used).toBe("LINEAR_REGRESSION");
    expect(parsed.additional_ratio).toBe(5);
  });

  test("does not materialize defaults when omitted", () => {
    const parsed = RequestForecastSchema.parse({});
    expect(parsed.horizon).toBeUndefined();
    expect(parsed.model_used).toBeUndefined();
    expect(parsed.start_month).toBeUndefined();
  });

  test("rejects invalid model_used", () => {
    expect(() => RequestForecastSchema.parse({ model_used: "NOPE" })).toThrow();
  });

  test("rejects PERCENTAGE as a run model (it is a result marker, not runnable)", () => {
    const result = RequestForecastSchema.safeParse({ model_used: "PERCENTAGE" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path[0] === "model_used")).toBe(true);
    }
  });

  test("rejects numeric strings in JSON request fields while query numbers stay convertible", () => {
    for (const field of [
      "start_month",
      "start_year",
      "horizon",
      "month",
      "year",
      "final_forecast",
      "additional_ratio",
      "add_ss_ratio",
    ] as const) {
      expect(RequestForecastSchema.safeParse({ [field]: "1" }).success).toBe(false);
    }
    expect(QueryForecastSchema.parse({ month: "1", year: "2026" })).toMatchObject({
      month: 1,
      year: 2026,
    });
  });
});

describe("RequestForecastSchema — ETS/THETA", () => {
  test("accepts model_used MA3", () => {
    const parsed = RequestForecastSchema.parse({
      start_month: 1,
      start_year: 2026,
      model_used: "MA3",
    });
    expect(parsed.model_used).toBe("MA3");
  });

  test("accepts model_used ETS", () => {
    const parsed = RequestForecastSchema.parse({
      start_month: 1,
      start_year: 2026,
      model_used: "ETS",
    });
    expect(parsed.model_used).toBe("ETS");
  });

  test("accepts model_used THETA", () => {
    const parsed = RequestForecastSchema.parse({
      start_month: 1,
      start_year: 2026,
      model_used: "THETA",
    });
    expect(parsed.model_used).toBe("THETA");
  });
});

describe("RequestForecastSchema — ratio bounds", () => {
  test("rejects additional_ratio below -100", () => {
    expect(() =>
      RequestForecastSchema.parse({ item_id: ITEM_ID, month: 1, year: 2026, additional_ratio: -101 }),
    ).toThrow();
  });
  test("rejects additional_ratio above 999.99", () => {
    expect(() =>
      RequestForecastSchema.parse({ item_id: ITEM_ID, month: 1, year: 2026, additional_ratio: 1000 }),
    ).toThrow();
  });
  test("accepts additional_ratio boundary values", () => {
    const r1 = RequestForecastSchema.parse({ item_id: ITEM_ID, month: 1, year: 2026, additional_ratio: -100 });
    expect(r1.additional_ratio).toBe(-100);
    const r2 = RequestForecastSchema.parse({ item_id: ITEM_ID, month: 1, year: 2026, additional_ratio: 999.99 });
    expect(r2.additional_ratio).toBe(999.99);
  });
});

describe("RequestForecastSchema — decimal quantity bounds", () => {
  test("rejects values that cannot be represented safely as Decimal(18,2)", () => {
    expect(() => RequestForecastSchema.parse({ final_forecast: 1e30 })).toThrow();
    expect(() => RequestForecastSchema.parse({ final_forecast: 10.001 })).toThrow();
    expect(RequestForecastSchema.parse({ final_forecast: 10.01 }).final_forecast).toBe(10.01);
  });
});

describe("RequestForecastSchema — add_ss_ratio bounds", () => {
  test("rejects add_ss_ratio below -100", () => {
    expect(() =>
      RequestForecastSchema.parse({ item_id: ITEM_ID, month: 1, year: 2026, add_ss_ratio: -101 }),
    ).toThrow();
  });
  test("rejects add_ss_ratio above 999.99", () => {
    expect(() =>
      RequestForecastSchema.parse({ item_id: ITEM_ID, month: 1, year: 2026, add_ss_ratio: 1000 }),
    ).toThrow();
  });
  test("accepts add_ss_ratio boundary values", () => {
    const r1 = RequestForecastSchema.parse({ item_id: ITEM_ID, month: 1, year: 2026, add_ss_ratio: -100 });
    expect(r1.add_ss_ratio).toBe(-100);
    const r2 = RequestForecastSchema.parse({ item_id: ITEM_ID, month: 1, year: 2026, add_ss_ratio: 999.99 });
    expect(r2.add_ss_ratio).toBe(999.99);
  });
});

describe("RequestForecastSchema — safety percentage", () => {
  test("accepts safety_percentage within the persisted decimal bounds", () => {
    expect(RequestForecastSchema.parse({ safety_percentage: 0 }).safety_percentage).toBe(0);
    expect(RequestForecastSchema.parse({ safety_percentage: 999.99 }).safety_percentage).toBe(999.99);
  });

  test("rejects negative, excessive, and string safety percentages", () => {
    expect(RequestForecastSchema.safeParse({ safety_percentage: -0.01 }).success).toBe(false);
    expect(RequestForecastSchema.safeParse({ safety_percentage: 1000 }).success).toBe(false);
    expect(RequestForecastSchema.safeParse({ safety_percentage: "25" }).success).toBe(false);
  });
});

describe("QueryForecastSchema — search normalization", () => {
  test("parses the optional is_others boolean query filter strictly", () => {
    expect(QueryForecastSchema.parse({ is_others: "true" }).is_others).toBe(true);
    expect(QueryForecastSchema.parse({ is_others: "false" }).is_others).toBe(false);
    expect(QueryForecastSchema.parse({}).is_others).toBeUndefined();
    expect(QueryForecastSchema.safeParse({ is_others: "yes" }).success).toBe(false);
  });

  test("trims search and normalizes whitespace-only values to undefined", () => {
    expect(QueryForecastSchema.parse({ search: "  parfum a  " }).search).toBe("parfum a");
    expect(QueryForecastSchema.parse({ search: "   " }).search).toBeUndefined();
    expect(QueryForecastSchema.parse({}).search).toBeUndefined();
  });

  test("rejects search longer than 100 characters", () => {
    expect(() => QueryForecastSchema.parse({ search: "a".repeat(101) })).toThrow();
    expect(QueryForecastSchema.parse({ search: "a".repeat(100) }).search).toHaveLength(100);
  });
});

describe("ResponseForecastSchema — nested contracts", () => {
  test("requires and preserves FG category, size, and UOM metadata", () => {
    const response = {
      item_id: ITEM_ID,
      sku: "FG-001",
      name: "Rose 100",
      category_name: "PARFUM",
      size: 100,
      unit_name: "ML",
      forecast_group: null,
      z_value: 1.65,
      lead_time: 30,
      current_stock: 0,
      need_produce: 0,
      total_forecast: 0,
      safety_stock: 0,
      total_demand: 0,
      stock_surplus: 0,
      stock_covered_until: null,
      add_ss_ratio: 0,
      safety_percentage: 25,
      distribution_percentage: 0,
      reference_distribution_percentage: null,
      mape: null,
      sales_history: [{ month: 1, year: 2026, actual_sales: 0 }],
      monthly_data: [],
      safety_stock_summary: null,
    };

    expect(ResponseForecastSchema.parse(response)).toEqual({ ...response, safety_stock_outlet: 0, safety_stock_warehouse: 0, safety_stock_warehouse_percentage: 0 });
    expect(ResponseForecastSchema.safeParse({ ...response, safety_percentage: undefined }).success).toBe(false);
    expect(ResponseForecastSchema.safeParse({ ...response, safety_percentage: -1 }).success).toBe(false);
    expect(ResponseForecastSchema.safeParse({ ...response, category_name: undefined }).success).toBe(false);
    expect(ResponseForecastSchema.safeParse({ ...response, size: undefined }).success).toBe(false);
    expect(ResponseForecastSchema.safeParse({ ...response, unit_name: undefined }).success).toBe(false);
    expect(ResponseForecastSchema.safeParse({ ...response, item_id: "parfum-a" }).success).toBe(false);
    expect(ResponseForecastSchema.safeParse({ ...response, sku: undefined }).success).toBe(false);
  });

  test("requires nullable forecast group membership", () => {
    const base = {
      item_id: ITEM_ID,
      sku: "FG-001",
      name: "Rose 100",
      category_name: "PARFUM",
      size: 100,
      unit_name: "ML",
      z_value: 1.65,
      lead_time: 30,
      current_stock: 0,
      need_produce: 0,
      total_forecast: 0,
      safety_stock: 0,
      total_demand: 0,
      stock_surplus: 0,
      stock_covered_until: null,
      add_ss_ratio: 0,
      safety_percentage: 0,
      distribution_percentage: 0,
      reference_distribution_percentage: null,
      mape: null,
      sales_history: [{ month: 1, year: 2026, actual_sales: 0 }],
      monthly_data: [],
      safety_stock_summary: null,
    };

    expect(ResponseForecastSchema.safeParse({ ...base, forecast_group: null }).success).toBe(true);
    expect(ResponseForecastSchema.safeParse({
      ...base,
      forecast_group: {
        id: "a1b2c3d4-0000-4000-8000-000000000000",
        name: "ROSE",
        role: "MAIN_BOTTLE",
      },
    }).success).toBe(true);
    expect(ResponseForecastSchema.safeParse(base).success).toBe(false);
  });

  test("sales_history accepts 1-13 entries, rejects 0 or 14", () => {
    const base = {
      item_id: ITEM_ID,
      sku: "FG-001",
      name: "FG",
      category_name: null,
      size: null,
      unit_name: null,
      forecast_group: null,
      z_value: 1.65,
      lead_time: 30,
      current_stock: 0,
      need_produce: 0,
      total_forecast: 0,
      safety_stock: 0,
      total_demand: 0,
      stock_surplus: 0,
      stock_covered_until: null,
      add_ss_ratio: 0,
      safety_percentage: 0,
      distribution_percentage: 0,
      reference_distribution_percentage: null,
      mape: null,
      monthly_data: [],
      safety_stock_summary: null,
    };
    expect(() =>
      ResponseForecastSchema.parse({ ...base, sales_history: [] }),
    ).toThrow();
    // The screen read returns 13 months (M−13 to M−1): 12 shown at most, plus one for the first MoM.
    const thirteen = Array.from({ length: 13 }, (_, i) => ({ month: (i % 12) + 1, year: 2025 + Math.floor(i / 12), actual_sales: 1 }));
    expect(ResponseForecastSchema.parse({ ...base, sales_history: thirteen }).sales_history).toHaveLength(13);
    expect(() =>
      ResponseForecastSchema.parse({ ...base, sales_history: [...thirteen, { month: 2, year: 2026, actual_sales: 1 }] }),
    ).toThrow();
    const two = ResponseForecastSchema.parse({ ...base, sales_history: [{ month: 1, year: 2025, actual_sales: 1 }, { month: 2, year: 2025, actual_sales: 2 }] });
    expect(two.sales_history).toHaveLength(2);
    const ok = ResponseForecastSchema.parse({
      ...base,
      sales_history: [
        { month: 10, year: 2025, actual_sales: 1 },
        { month: 11, year: 2025, actual_sales: 2 },
        { month: 12, year: 2025, actual_sales: 3 },
      ],
    });
    expect(ok.sales_history).toHaveLength(3);
  });

  test("monthly_data.model_used accepts canonical values including AUTO and rejects invalid", () => {
    const monthly = {
      month: 1,
      year: 2026,
      base_forecast: 10,
      gross_forecast: 10,
      final_forecast: 12,
      trend: "STABLE",
      status: "DRAFT",
      is_actionable: false,
      additional_ratio: 0,
      safety_stock_ratio: 0,
      add_ss_ratio: 0,
      system_ratio: 0,
      model_used: "AUTO",
      actual_sales: null,
      mape: null,
    };
    expect(() => ResponseForecastSchema.parse({ item_id: ITEM_ID, sku: "FG-001", name: "FG", category_name: null, size: null, unit_name: null, forecast_group: null, z_value: 1.65, lead_time: 30, current_stock: 0, need_produce: 0, total_forecast: 0, safety_stock: 0, total_demand: 0, stock_surplus: 0, stock_covered_until: null, add_ss_ratio: 0, safety_percentage: 0, distribution_percentage: 0, reference_distribution_percentage: null, mape: null, sales_history: [{ month: 10, year: 2025, actual_sales: 1 }, { month: 11, year: 2025, actual_sales: 2 }, { month: 12, year: 2025, actual_sales: 3 }], monthly_data: [monthly], safety_stock_summary: null })).not.toThrow();
    const invalidModel = ResponseForecastSchema.safeParse({
      item_id: ITEM_ID,
      sku: "FG-001",
      name: "FG",
      category_name: null,
      size: null,
      unit_name: null,
      forecast_group: null,
      z_value: 1.65,
      lead_time: 30,
      current_stock: 0,
      need_produce: 0,
      total_forecast: 0,
      safety_stock: 0,
      total_demand: 0,
      stock_surplus: 0,
      stock_covered_until: null,
      add_ss_ratio: 0,
      safety_percentage: 0,
      distribution_percentage: 0,
      reference_distribution_percentage: null,
      mape: null,
      sales_history: [
        { month: 10, year: 2025, actual_sales: 1 },
        { month: 11, year: 2025, actual_sales: 2 },
        { month: 12, year: 2025, actual_sales: 3 },
      ],
      monthly_data: [{ ...monthly, model_used: "BOGUS" }],
      safety_stock_summary: null,
    });
    expect(invalidModel.success).toBe(false);
    if (invalidModel.success) throw new Error("Expected invalid model_used to fail validation");
    expect(invalidModel.error.issues.some((issue) =>
      issue.path[0] === "monthly_data" && issue.path[1] === 0 && issue.path[2] === "model_used"
    )).toBe(true);
  });

  test("monthly_data.model_used accepts the PERCENTAGE result marker", () => {
    const parsed = ResponseForecastSchema.safeParse({
      item_id: ITEM_ID, sku: "FG-001", name: "FG", category_name: null, size: null,
      unit_name: null, forecast_group: null, z_value: 1.65, lead_time: 30, current_stock: 0,
      need_produce: 0, total_forecast: 0, safety_stock: 0, total_demand: 0, stock_surplus: 0, stock_covered_until: null, add_ss_ratio: 0,
      safety_percentage: 0, distribution_percentage: 0, reference_distribution_percentage: null, mape: null,
      sales_history: [
        { month: 10, year: 2025, actual_sales: 1 },
        { month: 11, year: 2025, actual_sales: 2 },
        { month: 12, year: 2025, actual_sales: 3 },
      ],
      monthly_data: [{
        month: 1, year: 2026, base_forecast: 10, gross_forecast: 10, final_forecast: 12, trend: "STABLE",
        status: "DRAFT", is_actionable: false, additional_ratio: 0, safety_stock_ratio: 0,
        add_ss_ratio: 0, system_ratio: 0, model_used: "PERCENTAGE", actual_sales: null, mape: null,
      }],
      safety_stock_summary: null,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.monthly_data[0]?.model_used).toBe("PERCENTAGE");
    }
  });

});

describe("Response mutation/run/count/reset contracts", () => {
  test("ResponseForecastMutationSchema validates message", () => {
    expect(ResponseForecastMutationSchema.parse({ message: "ok" }).message).toBe("ok");
    expect(() => ResponseForecastMutationSchema.parse({})).toThrow();
  });
  test("ResponseForecastCountSchema validates count", () => {
    expect(ResponseForecastCountSchema.parse({ count: 3 }).count).toBe(3);
    expect(() => ResponseForecastCountSchema.parse({})).toThrow();
  });
  test("ResponseForecastResetSchema validates counts + skipped_count", () => {
    const parsed = ResponseForecastResetSchema.parse({ forecast: 1, safety_stock: 2, skipped_count: 0 });
    expect(parsed.safety_stock).toBe(2);
    expect(parsed.skipped_count).toBe(0);
    expect(() => ResponseForecastResetSchema.parse({ forecast: 1, safety_stock: 2 })).toThrow();
  });
  test("ResponseForecastRunSchema requires all fields", () => {
    const full = {
      message: "done",
      processed_fg_count: 1,
      processed_record_count: 2,
      skipped_fg_count: 0,
      skipped_items: [],
    };
    expect(ResponseForecastRunSchema.parse(full).skipped_items).toEqual([]);
    expect(() => ResponseForecastRunSchema.parse({ message: "x" })).toThrow();
  });
  test("ResponseForecastRunSchema keeps skipped_details additive and typed", () => {
    expect(ResponseForecastRunSchema.parse({
      message: "done", processed_fg_count: 0, processed_record_count: 0,
      skipped_fg_count: 0, skipped_items: [],
    }).skipped_details).toBeUndefined();
    const parsed = ResponseForecastRunSchema.parse({
      message: "done", processed_fg_count: 0, processed_record_count: 0,
      skipped_fg_count: 1, skipped_items: ["FG-A"],
      skipped_details: [{ sku: "FG-A", reason: "GROWTH_NOT_CONFIGURED" }],
    });
    expect(parsed.skipped_details?.[0]).toEqual({ sku: "FG-A", reason: "GROWTH_NOT_CONFIGURED" });
    expect(ResponseForecastRunSchema.safeParse({
      message: "done", processed_fg_count: 0, processed_record_count: 0,
      skipped_fg_count: 1, skipped_items: ["FG-A"],
      skipped_details: [{ sku: "FG-A", reason: "NOT_A_REASON" }],
    }).success).toBe(false);
    expect(ResponseForecastRunSchema.safeParse({
      message: "done", processed_fg_count: 0, processed_record_count: 0,
      skipped_fg_count: 1, skipped_fgs: ["FG-A"],
    }).success).toBe(false);
  });
});

describe("Forecast async run contracts", () => {
  const result = {
    message: "done",
    processed_fg_count: 1,
    processed_record_count: 2,
    skipped_fg_count: 0,
    skipped_items: [],
  };

  test("validates enqueue response", () => {
    expect(
      ResponseForecastRunEnqueueSchema.parse({ jobId: "forecast-run-1", state: "queued" }),
    ).toEqual({ jobId: "forecast-run-1", state: "queued" });
    expect(() =>
      ResponseForecastRunEnqueueSchema.parse({ jobId: "forecast-run-1", state: "active" }),
    ).toThrow();
  });

  test("validates queued, active, completed, and failed status responses", () => {
    const progress = { processed_fg_count: 0, processed_record_count: 0 };
    for (const state of ["queued", "active"] as const) {
      expect(
        ResponseForecastRunStatusSchema.parse({ jobId: "forecast-run-1", state, progress }).state,
      ).toBe(state);
    }
    const completed = ResponseForecastRunStatusSchema.parse({
        jobId: "forecast-run-1",
        state: "completed",
        progress: { processed_fg_count: 1, processed_record_count: 2 },
        result,
      });
    expect(completed.state === "completed" && completed.result).toEqual(result);
    const failed = ResponseForecastRunStatusSchema.parse({
        jobId: "forecast-run-1",
        state: "failed",
        progress,
        error: "engine failed",
      });
    expect(failed.state === "failed" && failed.error).toBe("engine failed");
  });

  test("requires a result for completed jobs and an error for failed jobs", () => {
    const progress = { processed_fg_count: 0, processed_record_count: 0 };
    expect(() => ResponseForecastRunStatusSchema.parse({
      jobId: "forecast-run-1",
      state: "completed",
      progress,
    })).toThrow();
    expect(() => ResponseForecastRunStatusSchema.parse({
      jobId: "forecast-run-1",
      state: "failed",
      progress,
    })).toThrow();
  });

  test("rejects unsupported public job states", () => {
    expect(() =>
      ResponseForecastRunStatusSchema.parse({
        jobId: "forecast-run-1",
        state: "waiting",
        progress: { processed_fg_count: 0, processed_record_count: 0 },
      }),
    ).toThrow();
  });

});

describe("RequestForecastSchema — route derivative (bulk reset)", () => {
  const bulkResetSchema = RequestForecastSchema.pick({
    item_ids: true,
    month: true,
    year: true,
  }).required({ item_ids: true, month: true, year: true });

  test("accepts a valid item_ids array with month/year", () => {
    const parsed = bulkResetSchema.parse({
      item_ids: [ITEM_ID, "5a1b9c2d-0e3f-4a6b-8c7d-9e0f1a2b3c4d"],
      month: 1,
      year: 2026,
    });
    expect(parsed.item_ids.length).toBe(2);
    expect(parsed.month).toBe(1);
  });

  test("rejects an empty item_ids array", () => {
    expect(() => bulkResetSchema.parse({ item_ids: [], month: 1, year: 2026 })).toThrow();
  });

  test("accepts 500 item_ids and rejects 501", () => {
    const item_ids = Array.from({ length: 500 }, () => ITEM_ID);
    expect(bulkResetSchema.parse({ item_ids, month: 1, year: 2026 }).item_ids).toHaveLength(500);
    expect(() => bulkResetSchema.parse({ item_ids: [...item_ids, ITEM_ID], month: 1, year: 2026 })).toThrow();
  });

  test("rejects a non-uuid entry and the old fg_slugs key", () => {
    expect(() => bulkResetSchema.parse({ item_ids: [""], month: 1, year: 2026 })).toThrow();
    expect(() => bulkResetSchema.parse({ item_ids: ["parfum-a"], month: 1, year: 2026 })).toThrow();
    expect(() => bulkResetSchema.parse({ fg_slugs: ["parfum-a"], month: 1, year: 2026 })).toThrow();
  });

  test("rejects month out of range", () => {
    expect(() => bulkResetSchema.parse({ item_ids: [ITEM_ID], month: 13, year: 2026 })).toThrow();
  });
});

describe("RequestForecastSchema — route derivative (manual)", () => {
  const manualForecastSchema = RequestForecastSchema.pick({
    item_id: true,
    month: true,
    year: true,
    final_forecast: true,
    additional_ratio: true,
  })
    .required({ item_id: true, month: true, year: true })
    .refine((body) => (body.final_forecast === undefined) !== (body.additional_ratio === undefined), {
      message: "Isi tepat satu dari final_forecast atau additional_ratio",
    });

  test("accepts valid final_forecast only", () => {
    expect(manualForecastSchema.parse({ item_id: ITEM_ID, month: 1, year: 2026, final_forecast: 10 }).final_forecast).toBe(10);
  });
  test("accepts valid additional_ratio only", () => {
    expect(manualForecastSchema.parse({ item_id: ITEM_ID, month: 1, year: 2026, additional_ratio: 5 }).additional_ratio).toBe(5);
  });
  test("rejects empty payload", () => {
    expect(() => manualForecastSchema.parse({})).toThrow();
  });
  test("rejects both fields", () => {
    expect(() => manualForecastSchema.parse({ item_id: ITEM_ID, month: 1, year: 2026, final_forecast: 10, additional_ratio: 5 })).toThrow();
  });
  test("enforces additional_ratio inclusive bounds", () => {
    expect(manualForecastSchema.parse({ item_id: ITEM_ID, month: 1, year: 2026, additional_ratio: -100 }).additional_ratio).toBe(-100);
    expect(() => manualForecastSchema.parse({ item_id: ITEM_ID, month: 1, year: 2026, additional_ratio: 1000 })).toThrow();
  });
});

describe("RequestForecastSchema — route derivative (safety)", () => {
  const safetySchema = RequestForecastSchema.pick({
    item_id: true,
    month: true,
    year: true,
    add_ss_ratio: true,
  })
    .required({ item_id: true, month: true, year: true, add_ss_ratio: true });

  test("accepts valid add_ss_ratio", () => {
    expect(safetySchema.parse({ item_id: ITEM_ID, month: 1, year: 2026, add_ss_ratio: 2 }).add_ss_ratio).toBe(2);
  });
  test("enforces add_ss_ratio inclusive bounds", () => {
    expect(safetySchema.parse({ item_id: ITEM_ID, month: 1, year: 2026, add_ss_ratio: 999.99 }).add_ss_ratio).toBe(999.99);
    expect(() => safetySchema.parse({ item_id: ITEM_ID, month: 1, year: 2026, add_ss_ratio: -101 })).toThrow();
  });
});

describe("R005 export-pair audit", () => {
  test("every exported XSchema has a matching exported XDTO", () => {
    const src = readFileSync(import.meta.dir + "/forecast.schema.ts", "utf8");
    const schemaNames = [...src.matchAll(/export const (\w+Schema) =/g)].map((m) => m[1]!);
    const dtoNames = new Set([...src.matchAll(/export type (\w+DTO) =/g)].map((m) => m[1]!));
    for (const s of schemaNames) {
      const dto = s.replace(/Schema$/, "DTO");
      expect(dtoNames.has(dto), `missing Export DTO for ${s}`).toBe(true);
    }
  });
});

test("forecast list query accepts product filters and rejects malformed ones", () => {
  const parsed = QueryForecastSchema.parse({ category_slug: " edp ", size: "100", gender: "WOMEN" });
  expect(parsed).toMatchObject({ category_slug: "edp", size: 100, gender: "WOMEN" });
  expect(QueryForecastSchema.safeParse({ size: "0" }).success).toBe(false);
  expect(QueryForecastSchema.safeParse({ size: "12.5" }).success).toBe(false);
  expect(QueryForecastSchema.safeParse({ gender: "KIDS" }).success).toBe(false);
  expect(QueryForecastSchema.safeParse({ category_slug: "" }).success).toBe(false);
});

describe("Forecast item key contract (BR18)", () => {
  test("ParamForecastSchema names the FG item by item_id", () => {
    expect(ParamForecastSchema.parse({ item_id: ITEM_ID })).toEqual({ item_id: ITEM_ID });
    expect(ParamForecastSchema.safeParse({ item_id: "parfum-a" }).success).toBe(false);
    expect(ParamForecastSchema.safeParse({ fg_slug: "parfum-a" }).success).toBe(false);
  });

  test("single-item requests use item_id and a run may target one item", () => {
    expect(RequestForecastSchema.parse({ item_id: ITEM_ID }).item_id).toBe(ITEM_ID);
    expect(RequestForecastSchema.safeParse({ item_id: "parfum-a" }).success).toBe(false);
    expect(RequestForecastSchema.parse({ fg_slug: "parfum-a", month: 1 })).not.toHaveProperty("fg_slug");
  });

  test("sortBy accepts sku and rejects the old code value", () => {
    expect(QueryForecastSchema.parse({ sortBy: "sku" }).sortBy).toBe("sku");
    expect(QueryForecastSchema.parse({ sortBy: "need_produce" }).sortBy).toBe("need_produce");
    expect(QueryForecastSchema.safeParse({ sortBy: "code" }).success).toBe(false);
  });

  test("table reports select FG items by uuid", () => {
    for (const schema of [RequestForecastReportSchema, RequestForecastPrintReportSchema, RequestForecastOthersReportSchema]) {
      expect(schema.safeParse({ scope: "SELECTED", selected_ids: [ITEM_ID] }).success).toBe(true);
      expect(schema.safeParse({ scope: "SELECTED", selected_ids: ["parfum-a"] }).success).toBe(false);
    }
  });
});
