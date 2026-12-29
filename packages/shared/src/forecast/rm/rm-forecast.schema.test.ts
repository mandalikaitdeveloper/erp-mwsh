import { describe, test, expect } from "bun:test";
import {
  RequestForecastRmSchema,
  QueryForecastRmSchema,
  ParamForecastRmSchema,
  ResponseForecastRmSchema,
  ResponseForecastRmRunSchema,
  ResponseForecastRmRunStatusSchema,
  ResponseForecastRmWorkOrderSchema,
  ResponseForecastRmWorkOrderListItemSchema,
  ForecastRmWorkOrderQuerySchema,
  QueryForecastRmOpenPoSchema,
  ResponseForecastRmOpenPoSchema,
} from "./index.ts";
const ITEM_ID = "0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e6f";

describe("Forecast RM prodev_reservation (BR8, H06)", () => {
  // Parse the schema through its own shape: the row needs many fields, so reuse the field schema.
  const field = ResponseForecastRmSchema.shape.prodev_reservation;

  test("the field exists and is optional", () => {
    expect(field).toBeDefined();
    expect(field.safeParse(undefined).success).toBe(true);
  });

  test("accepts a nonnegative number, rejects negative, string, and null", () => {
    expect(field.parse(0)).toBe(0);
    expect(field.parse(12.5)).toBe(12.5);
    for (const bad of [-1, "5", null, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(field.safeParse(bad).success).toBe(false);
    }
  });

  test("the row schema is not strict, so an old client keeps parsing new rows", () => {
    expect(ResponseForecastRmSchema.def.catchall).toBeUndefined();
    expect(ResponseForecastRmSchema.shape.item_id).toBeDefined();
  });
});

describe("Forecast RM is_others (issuance-mode BR15, H06)", () => {
  const field = ResponseForecastRmSchema.shape.is_others;

  test("the field is optional, so old responses still parse", () => {
    expect(field).toBeDefined();
    expect(field.safeParse(undefined).success).toBe(true);
  });

  test("accepts a boolean, rejects null and a string", () => {
    expect(field.parse(true)).toBe(true);
    expect(field.parse(false)).toBe(false);
    for (const bad of [null, "true", 1]) {
      expect(field.safeParse(bad).success).toBe(false);
    }
  });
});

describe("Forecast RM note (rm-notes BR1, H06)", () => {
  const field = ResponseForecastRmSchema.shape.note;
  const note = { text: "Order maju", version: 1, updated_by: "a@b.c", updated_at: "2026-11-11T07:00:00.000Z" };

  test("the field is optional and nullable, so old responses still parse", () => {
    expect(field).toBeDefined();
    expect(field.safeParse(undefined).success).toBe(true);
    expect(field.parse(null)).toBeNull();
  });

  test("parses the note object and refuses a bare string", () => {
    expect(field.parse(note)?.text).toBe("Order maju");
    expect(field.safeParse("Order maju").success).toBe(false);
  });
});

describe("Forecast RM item identity and removed fields (BR8, BR19, ID5, H06)", () => {
  const row = {
    item_id: ITEM_ID, sku: "KEM-GIF", name: "Kemasan Gift", item_type: "RM", z_value: 1.65, lead_time: null, moq: 0,
    current_stock: 890, need_produce: 0, total_forecast: 0, safety_stock: 0, total_demand: 0, add_ss_ratio: 0,
    safety_percentage: 0, mape: null, sales_history: [{ month: 1, year: 2026, actual_sales: 0 }],
    monthly_data: [], safety_stock_summary: null, recipe_safety_stock_avg: 0, effective_safety_stock: 0,
    total_need: 0, total_need_horizon_effective: 1, net_stock: 890, recommendation_quantity: 0,
    open_po_quantity: 0, open_po_monthly: [], available_stock: 890, total_need_horizon: null,
    work_order_status: null, work_order_quantity: null,
  };
  test("the row parses item identity: item_id, sku, name, item_type, uom (BR19)", () => {
    const parsed = ResponseForecastRmSchema.parse({ ...row, uom: "KG" });
    expect(parsed.item_id).toBe(ITEM_ID);
    expect(parsed.sku).toBe("KEM-GIF");
    expect(parsed.name).toBe("Kemasan Gift");
    expect(parsed.item_type).toBe("RM");
    expect(parsed.uom).toBe("KG");
    expect(ResponseForecastRmSchema.parse({ ...row, item_type: "FG" }).item_type).toBe("FG");
  });

  test.each(["item_id", "sku", "name", "item_type"] as const)("the row requires %s", (key) => {
    const { [key]: _omit, ...rest } = row;
    expect(ResponseForecastRmSchema.safeParse(rest).success).toBe(false);
  });

  test("the row refuses a non-UUID item_id and an unknown item_type", () => {
    expect(ResponseForecastRmSchema.safeParse({ ...row, item_id: "kemasan-gift" }).success).toBe(false);
    expect(ResponseForecastRmSchema.safeParse({ ...row, item_type: "SERVICE" }).success).toBe(false);
  });

  test("the row no longer holds the RM identity or the removed stock fields (BR8, ID5)", () => {
    for (const key of ["rm_slug", "rm_code", "rm_name", "in_qc_quantity", "stock_last_balance", "paired_fg_stock"]) {
      expect(ResponseForecastRmSchema.shape).not.toHaveProperty(key);
    }
    expect(ResponseForecastRmSchema.parse({ ...row, paired_fg_stock: { fg_code: "X", rm_stock: 1, fg_stock: 1 } }))
      .not.toHaveProperty("paired_fg_stock");
  });
});

describe("Forecast RM contracts", () => {
  test("RequestForecastRmSchema accepts a full run payload", () => {
    const parsed = RequestForecastRmSchema.safeParse({
      item_id: ITEM_ID,
      start_month: 1,
      start_year: 2026,
      horizon: 4,
      model_used: "AUTO",
    });
    expect(parsed.success).toBe(true);
  });

  test("RequestForecastRmSchema rejects PERCENTAGE as a run model", () => {
    expect(RequestForecastRmSchema.safeParse({ model_used: "PERCENTAGE" }).success).toBe(false);
    expect(RequestForecastRmSchema.safeParse({ model_used: "AUTO" }).success).toBe(true);
  });

  test("RequestForecastRmSchema accepts model_used MA3", () => {
    const parsed = RequestForecastRmSchema.parse({
      item_id: ITEM_ID,
      start_month: 1,
      start_year: 2026,
      model_used: "MA3",
    });
    expect(parsed.model_used).toBe("MA3");
  });

  test("RequestForecastRmSchema rejects an out-of-range month", () => {
    const parsed = RequestForecastRmSchema.safeParse({ month: 13, year: 2026 });
    expect(parsed.success).toBe(false);
  });

  test("rejects numeric strings in JSON request fields while query numbers stay convertible", () => {
    for (const field of [
      "start_month",
      "start_year",
      "horizon",
      "month",
      "year",
      "total_need_horizon",
      "final_forecast",
      "additional_ratio",
      "add_ss_ratio",
      "work_order_quantity",
      "safety_percentage",
    ] as const) {
      expect(RequestForecastRmSchema.safeParse({ [field]: "1" }).success).toBe(false);
    }
    expect(RequestForecastRmSchema.safeParse({ safety_percentage: 25 }).success).toBe(true);
    expect(RequestForecastRmSchema.safeParse({ safety_percentage: -1 }).success).toBe(false);
    expect(RequestForecastRmSchema.safeParse({ safety_percentage: 1000 }).success).toBe(false);
    expect(QueryForecastRmSchema.parse({ month: "1", year: "2026" })).toMatchObject({
      month: 1,
      year: 2026,
    });
  });

  test("ParamForecastRmSchema requires an item_id UUID (BR19)", () => {
    expect(ParamForecastRmSchema.safeParse({ item_id: "" }).success).toBe(false);
    expect(ParamForecastRmSchema.safeParse({ item_id: "kain-katun" }).success).toBe(false);
    expect(ParamForecastRmSchema.safeParse({ rm_slug: "kain-katun" }).success).toBe(false);
    expect(ParamForecastRmSchema.safeParse({ item_id: ITEM_ID }).success).toBe(true);
  });

  test("RequestForecastRmSchema names items by item_id and item_ids (max 500)", () => {
    expect(RequestForecastRmSchema.safeParse({ item_id: ITEM_ID, item_ids: [ITEM_ID] }).success).toBe(true);
    expect(RequestForecastRmSchema.safeParse({ item_id: "not-a-uuid" }).success).toBe(false);
    expect(RequestForecastRmSchema.safeParse({ item_ids: [] }).success).toBe(false);
    expect(RequestForecastRmSchema.safeParse({ item_ids: Array.from({ length: 501 }, () => ITEM_ID) }).success).toBe(false);
    expect(RequestForecastRmSchema.safeParse({ item_ids: Array.from({ length: 500 }, () => ITEM_ID) }).success).toBe(true);
    expect(RequestForecastRmSchema.shape).not.toHaveProperty("rm_slug");
    expect(RequestForecastRmSchema.shape).not.toHaveProperty("rm_slugs");
  });

  test("ResponseForecastRmSchema accepts 1-13 sales_history entries", () => {
    const base = {
      item_id: ITEM_ID,
      sku: "KAIN-KATUN",
      name: "Kain Katun",
      item_type: "RM",
      z_value: 1.65,
      lead_time: 14,
      moq: 0,
      current_stock: 100,
      need_produce: 0,
      total_forecast: 0,
      safety_stock: 0,
      total_demand: 0,
      add_ss_ratio: 0,
      safety_percentage: 0,
      mape: null,
      monthly_data: [],
      safety_stock_summary: null,
      recipe_safety_stock_avg: 0,
      effective_safety_stock: 0,
      total_need: 0,
      total_need_horizon_effective: 1,
      net_stock: 100,
      recommendation_quantity: 0,
      open_po_quantity: 0,
      open_po_monthly: [],
      available_stock: 100,
      total_need_horizon: null,
      work_order_status: null,
      work_order_quantity: null,
    };
    expect(
      ResponseForecastRmSchema.safeParse({
        ...base,
        sales_history: [],
      }).success,
    ).toBe(false);
    // The screen read returns 13 months (M−13 to M−1); 14 is refused.
    const months = (length: number) => Array.from({ length }, (_, i) => ({ month: (i % 12) + 1, year: 2025 + Math.floor(i / 12), actual_sales: 0 }));
    expect(ResponseForecastRmSchema.safeParse({ ...base, sales_history: months(13) }).success).toBe(true);
    expect(ResponseForecastRmSchema.safeParse({ ...base, sales_history: months(14) }).success).toBe(false);
    expect(
      ResponseForecastRmSchema.safeParse({
        ...base,
        sales_history: [
          { month: 1, year: 2026, actual_sales: 0 },
          { month: 2, year: 2026, actual_sales: 0 },
        ],
      }).success,
    ).toBe(true);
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

  test("ResponseForecastRmRunSchema carries skipped_items summary", () => {
    const parsed = ResponseForecastRmRunSchema.safeParse({
      message: "Forecast RM berhasil disimpan: 3 record.",
      processed_rm_count: 1,
      processed_record_count: 3,
      skipped_rm_count: 1,
      skipped_items: ["KAIN-LINEN"],
    });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.skipped_items).toEqual(["KAIN-LINEN"]);
    expect(parsed.success && "skipped_rms" in parsed.data).toBe(false);
  });

  test("ResponseForecastRmRunSchema rejects the old skipped_rms field alone", () => {
    const parsed = ResponseForecastRmRunSchema.safeParse({
      message: "Forecast RM berhasil disimpan: 3 record.",
      processed_rm_count: 1,
      processed_record_count: 3,
      skipped_rm_count: 1,
      skipped_rms: ["kain-linen"],
    });
    expect(parsed.success).toBe(false);
  });

  test("QueryForecastRmSchema mirrors QueryForecastSchema's shape", () => {
    expect(QueryForecastRmSchema.safeParse({ page: 1, take: 25, sortBy: "sku" }).success).toBe(true);
    expect(QueryForecastRmSchema.safeParse({ page: 1, take: 25, sortBy: "code" }).success).toBe(false);
  });

  test("QueryForecastRmSchema parses the optional Others filter", () => {
    expect(QueryForecastRmSchema.parse({ is_others: "true" }).is_others).toBe(true);
    expect(QueryForecastRmSchema.parse({ is_others: "false" }).is_others).toBe(false);
  });

  test("ResponseForecastRmSchema requires safety_percentage", () => {
    expect(ResponseForecastRmSchema.shape.safety_percentage.safeParse(25).success).toBe(true);
    expect(ResponseForecastRmSchema.shape.safety_percentage.safeParse("25").success).toBe(false);
  });

  test("ResponseForecastRmSchema requires the recipe_safety_stock_avg field", () => {
    const base = {
      item_id: ITEM_ID,
      sku: "KAIN-KATUN",
      name: "Kain Katun",
      item_type: "RM",
      z_value: 1.65,
      lead_time: 14,
      moq: 0,
      current_stock: 100,
      need_produce: 0,
      total_forecast: 0,
      safety_stock: 0,
      total_demand: 0,
      add_ss_ratio: 0,
      safety_percentage: 0,
      mape: null,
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
        recipe_safety_stock_avg: 55.5,
        effective_safety_stock: 55.5,
        total_need: 0,
        total_need_horizon_effective: 1,
        net_stock: 44.5,
        recommendation_quantity: 0,
        open_po_quantity: 0,
        open_po_monthly: [],
        available_stock: 44.5,
        total_need_horizon: null,
        work_order_status: null,
        work_order_quantity: null,
      }).success,
    ).toBe(true);
  });

  test("ResponseForecastRmSchema accepts finite and null row-level mape", () => {
    const base = {
      item_id: ITEM_ID,
      sku: "KAIN-KATUN",
      name: "Kain Katun",
      item_type: "RM",
      z_value: 1.65,
      lead_time: 14,
      moq: 0,
      current_stock: 100,
      need_produce: 0,
      total_forecast: 0,
      safety_stock: 0,
      total_demand: 0,
      add_ss_ratio: 0,
      safety_percentage: 0,
      sales_history: [{ month: 1, year: 2026, actual_sales: 0 }],
      monthly_data: [],
      safety_stock_summary: null,
      recipe_safety_stock_avg: 0,
      effective_safety_stock: 0,
      total_need: 0,
      total_need_horizon_effective: 1,
      net_stock: 100,
      recommendation_quantity: 0,
      open_po_quantity: 0,
      open_po_monthly: [],
      available_stock: 100,
      total_need_horizon: null,
      work_order_status: null,
      work_order_quantity: null,
    };

    expect(ResponseForecastRmSchema.parse({ ...base, mape: 0 }).mape).toBe(0);
    expect(ResponseForecastRmSchema.parse({ ...base, mape: 12.5 }).mape).toBe(12.5);
    expect(ResponseForecastRmSchema.parse({ ...base, mape: null }).mape).toBeNull();
  });

  test("buffer read fields are additive: old response parses, new fields parse, null forecast_buffer parses", () => {
    const base = {
      item_id: ITEM_ID, sku: "KAIN-KATUN", name: "Kain Katun", item_type: "RM", z_value: 1.65, lead_time: 14, moq: 0,
      current_stock: 100, need_produce: 0, total_forecast: 0, safety_stock: 0, total_demand: 0, add_ss_ratio: 0,
      safety_percentage: 0, mape: null, sales_history: [{ month: 1, year: 2026, actual_sales: 0 }],
      monthly_data: [], safety_stock_summary: null, recipe_safety_stock_avg: 0, effective_safety_stock: 0,
      total_need: 0, total_need_horizon_effective: 1, net_stock: 100, recommendation_quantity: 0,
      open_po_quantity: 0, open_po_monthly: [], available_stock: 100, total_need_horizon: null,
      work_order_status: null, work_order_quantity: null,
    };
    const month = {
      month: 1, year: 2026, base_forecast: 1000, final_forecast: 1300, trend: "STABLE", status: null,
      is_actionable: true, additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0, system_ratio: 0,
      model_used: null, actual_sales: null, need_buy: false,
    };
    expect(ResponseForecastRmSchema.safeParse({ ...base, monthly_data: [month] }).success).toBe(true);
    const withNew = ResponseForecastRmSchema.parse({
      ...base,
      forecast_buffer: { name: "Lebaran", percentage: 10 },
      monthly_data: [{ ...month, buffer_percentage: 10, buffer_quantity: 100 }],
    });
    expect(withNew.forecast_buffer).toEqual({ name: "Lebaran", percentage: 10 });
    expect(withNew.monthly_data[0]?.buffer_quantity).toBe(100);
    expect(ResponseForecastRmSchema.parse({ ...base, forecast_buffer: null }).forecast_buffer).toBeNull();
    expect(
      ResponseForecastRmSchema.parse({ ...base, monthly_data: [{ ...month, buffer_percentage: null }] })
        .monthly_data[0]?.buffer_percentage,
    ).toBeNull();
  });

  test("QueryForecastRmSchema strips recipe_sales_months/recipe_horizon_months (no longer valid params)", () => {
    const parsed = QueryForecastRmSchema.safeParse({ recipe_sales_months: 3, recipe_horizon_months: 1 });
    expect(parsed.success).toBe(true);
    expect(parsed.success && "recipe_sales_months" in parsed.data).toBe(false);
    expect(parsed.success && "recipe_horizon_months" in parsed.data).toBe(false);
  });

  test("RequestForecastRmSchema validates the Workorder quantity", () => {
    expect(RequestForecastRmSchema.safeParse({
      item_id: ITEM_ID,
      month: 1,
      year: 2026,
      work_order_quantity: 1250,
    }).success).toBe(true);
    expect(RequestForecastRmSchema.safeParse({
      item_id: ITEM_ID,
      month: 1,
      year: 2026,
      work_order_quantity: -1,
    }).success).toBe(false);
    expect(RequestForecastRmSchema.safeParse({ work_order_quantity: 1e30 }).success).toBe(false);
    expect(RequestForecastRmSchema.safeParse({ work_order_quantity: 10.001 }).success).toBe(false);
  });

  test("completed and failed RM run statuses require their state payload", () => {
    const progress = { processed_rm_count: 0, processed_record_count: 0 };
    expect(ResponseForecastRmRunStatusSchema.safeParse({
      jobId: "rm-run-1",
      state: "completed",
      progress,
    }).success).toBe(false);
    expect(ResponseForecastRmRunStatusSchema.safeParse({
      jobId: "rm-run-1",
      state: "failed",
      progress,
    }).success).toBe(false);
  });

  test("ResponseForecastRmWorkOrderSchema exposes the persisted status", () => {
    expect(ResponseForecastRmWorkOrderSchema.safeParse({
      status: "DRAFT",
      quantity: 1250,
    }).success).toBe(true);
    expect(ResponseForecastRmWorkOrderSchema.safeParse({
      status: "APPROVED",
      quantity: 1250,
    }).success).toBe(true);
  });

  test("Work Order list exposes reservation and coverage", () => {
    expect(ResponseForecastRmWorkOrderListItemSchema.safeParse({
      work_order_id: 42,
      item_id: ITEM_ID,
      sku: "RM00001",
      name: "Alcohol Denatured 96%",
      item_type: "RM",
      uom: "L",
      month: 8,
      year: 2026,
      status: "APPROVED",
      approved_qty: 100,
      draft_reserved_qty: 20,
      ordered_covered_qty: 50,
      reserved_qty: 70,
      remaining_qty: 30,
      coverage: "RESERVED",
      preferred_supplier: {
        slug: "supplier-idr", code: "SUP-010", name: "PT Borregaard Indonesia",
        currency: "IDR", unit_price: 45_000, min_buy: 100, lead_time: 7,
      },
    }).success).toBe(true);
  });

  test("Work Order query accepts status, period, RM, and coverage", () => {
    expect(ForecastRmWorkOrderQuerySchema.safeParse({
      page: 1, take: 25, search: "Alcohol", status: "APPROVED",
      month: 8, year: 2026, coverage: "OPEN",
    }).success).toBe(true);
    expect(ForecastRmWorkOrderQuerySchema.safeParse({ coverage: "INVALID" }).success).toBe(false);
  });

  test("Work Order query bounds the list window; a missing take counts 25 (F1, AB1)", () => {
    expect(ForecastRmWorkOrderQuerySchema.safeParse({ page: 400, take: 25 }).success).toBe(true);
    expect(ForecastRmWorkOrderQuerySchema.safeParse({ page: 400 }).success).toBe(true);
    for (const query of [{ page: 401 }, { page: "99999999", take: "100" }, { page: 101, take: 100 }]) {
      const result = ForecastRmWorkOrderQuerySchema.safeParse(query);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0]?.path).toEqual(["page"]);
        expect(result.error.issues[0]?.message).toBe("Halaman melebihi batas data");
      }
    }
  });

  test("QueryForecastRm menerima po_months 1..12 dan menolak di luar rentang", () => {
    expect(QueryForecastRmSchema.safeParse({ po_months: 3 }).success).toBe(true);
    expect(QueryForecastRmSchema.safeParse({ po_months: "3" }).success).toBe(true);
    expect(QueryForecastRmSchema.safeParse({ po_months: 0 }).success).toBe(false);
    expect(QueryForecastRmSchema.safeParse({ po_months: 13 }).success).toBe(false);
    expect(QueryForecastRmSchema.safeParse({ po_months: "abc" }).success).toBe(false);
  });

  test("open_po_monthly menolak kuantitas negatif, bulan invalid, dan array > 36", () => {
    const entry = { month: 7, year: 2026, quantity: 100 };
    const shape = ResponseForecastRmSchema.shape.open_po_monthly;
    expect(shape.safeParse([entry]).success).toBe(true);
    expect(shape.safeParse([]).success).toBe(true);
    expect(shape.safeParse([{ ...entry, quantity: -1 }]).success).toBe(false);
    expect(shape.safeParse([{ ...entry, month: 13 }]).success).toBe(false);
    expect(shape.safeParse(Array.from({ length: 37 }, () => entry)).success).toBe(false);
  });

  test("work_order_po_gaps is optional, kept when present, and bounded", () => {
    const row = {
      item_id: ITEM_ID, sku: "KAIN-KATUN", name: "Kain Katun", item_type: "RM", z_value: 1.65, lead_time: 14, moq: 0,
      current_stock: 100, need_produce: 0, total_forecast: 0, safety_stock: 0, total_demand: 0,
      add_ss_ratio: 0, safety_percentage: 0, mape: null,
      sales_history: [{ month: 1, year: 2026, actual_sales: 0 }],
      monthly_data: [], safety_stock_summary: null, recipe_safety_stock_avg: 0, effective_safety_stock: 0,
      total_need: 0, total_need_horizon_effective: 1, net_stock: 100, recommendation_quantity: 0,
      open_po_quantity: 0, open_po_monthly: [], available_stock: 100, total_need_horizon: null,
      work_order_status: null, work_order_quantity: null,
    };
    const gap = { month: 7, year: 2026, work_order_quantity: 100, po_quantity: 40 };

    const withGaps = ResponseForecastRmSchema.safeParse({ ...row, work_order_po_gaps: [gap] });
    expect(withGaps.success).toBe(true);
    expect(withGaps.data?.work_order_po_gaps).toEqual([gap]);
    expect(ResponseForecastRmSchema.safeParse(row).success).toBe(true);
    expect(ResponseForecastRmSchema.safeParse({ ...row, work_order_po_gaps: [{ ...gap, po_quantity: -1 }] }).success).toBe(false);
    expect(ResponseForecastRmSchema.safeParse({ ...row, work_order_po_gaps: [{ ...gap, work_order_quantity: -1 }] }).success).toBe(false);
    expect(ResponseForecastRmSchema.safeParse({ ...row, work_order_po_gaps: [{ ...gap, month: 13 }] }).success).toBe(false);
    expect(ResponseForecastRmSchema.safeParse({ ...row, work_order_po_gaps: [{ ...gap, po_quantity: Infinity }] }).success).toBe(false);
    expect(
      ResponseForecastRmSchema.safeParse({ ...row, work_order_po_gaps: Array.from({ length: 37 }, () => gap) }).success,
    ).toBe(false);
  });

  test("work_order_unbought is optional, kept when present, and bounded to 24 (PU2 BR25)", () => {
    const shape = ResponseForecastRmSchema.shape.work_order_unbought;
    const entry = { year: 2026, month: 7, work_order_quantity: 100, po_quantity: 40 };
    expect(shape.safeParse(undefined).success).toBe(true);
    expect(shape.safeParse([]).success).toBe(true);
    expect(shape.safeParse([entry]).success).toBe(true);
    expect(shape.safeParse([{ ...entry, po_quantity: -1 }]).success).toBe(false);
    expect(shape.safeParse([{ ...entry, month: 13 }]).success).toBe(false);
    expect(shape.safeParse([{ ...entry, work_order_quantity: Infinity }]).success).toBe(false);
    expect(shape.safeParse(Array.from({ length: 24 }, () => entry)).success).toBe(true);
    expect(shape.safeParse(Array.from({ length: 25 }, () => entry)).success).toBe(false);
  });

  test("QueryForecastRmOpenPo mewajibkan month dan year, take maksimal 100", () => {
    expect(QueryForecastRmOpenPoSchema.safeParse({ month: 7, year: 2026 }).success).toBe(true);
    expect(QueryForecastRmOpenPoSchema.safeParse({ month: "7", year: "2026", page: "2", take: "50" }).success).toBe(true);
    expect(QueryForecastRmOpenPoSchema.safeParse({ month: 7 }).success).toBe(false);
    expect(QueryForecastRmOpenPoSchema.safeParse({ month: 7, year: 2026, take: 101 }).success).toBe(false);
  });

  test("ResponseForecastRmOpenPo tidak mengizinkan status di luar Open PO", () => {
    const base = {
      po_slug: "po-2026-07-001",
      po_number: "PO-2607001",
      po_status: "ORDERED" as const,
      po_date: "2026-07-04",
      expected_delivery_date: null,
      supplier_name: "PT Contoh",
      ordered_qty: 100,
      received_qty: 20,
      open_qty: 80,
      uom: "KG",
    };
    const parsed = ResponseForecastRmOpenPoSchema.safeParse(base);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.po_date).toBeInstanceOf(Date);
    expect(ResponseForecastRmOpenPoSchema.safeParse({ ...base, po_status: "DRAFT" }).success).toBe(false);
    expect(ResponseForecastRmOpenPoSchema.safeParse({ ...base, po_number: null }).success).toBe(true);
  });

  test("QueryForecastRmSchema carries the planning group/visibility filters", () => {
    const parsed = QueryForecastRmSchema.parse({ group: "FP_LOCAL", visibility: "HIDDEN", month: "12", year: "2026" });
    expect(parsed.group).toBe("FP_LOCAL");
    expect(parsed.visibility).toBe("HIDDEN");
    expect(parsed.month).toBe(12);
    expect(parsed.year).toBe(2026);
    expect(QueryForecastRmSchema.safeParse({ group: "NOPE" }).success).toBe(false);
  });

  test("ResponseForecastRmSchema accepts an optional planning overlay", () => {
    const base = {
      item_id: ITEM_ID, sku: "KAIN-KATUN", name: "Kain Katun", item_type: "RM", z_value: 1.65, lead_time: null, moq: 0,
      current_stock: 0, need_produce: 0, total_forecast: 0, safety_stock: 0, total_demand: 0, add_ss_ratio: 0,
      safety_percentage: 0, mape: null, sales_history: [{ month: 1, year: 2026, actual_sales: 0 }],
      monthly_data: [], safety_stock_summary: null, recipe_safety_stock_avg: 0, effective_safety_stock: 0,
      total_need: 0, total_need_horizon_effective: 1, net_stock: 0, recommendation_quantity: 0,
      open_po_quantity: 0, open_po_monthly: [], available_stock: 0, total_need_horizon: null,
      work_order_status: null, work_order_quantity: null,
    };
    expect(ResponseForecastRmSchema.safeParse(base).success).toBe(true);
    const planning = {
      source: "RM_ENGINE", group: null, supplier_priority_valid: false, work_order_id: null, hidden_at: null,
      effective_horizon: 1,
      monthly: [{ month: 1, year: 2026, source_need: 0, override_need: null, effective_need: 0, locked: false }],
      safety_stock: 0, total_need: 0, total_need_two_months: 0, recommendation_quantity: 0,
    };
    expect(ResponseForecastRmSchema.safeParse({ ...base, planning }).success).toBe(true);
  });

});

describe("Forecast RM category filter (rm-category-filter BR4, AC3)", () => {
  test("the list query and the report body take the same comma-separated string", async () => {
    const { RequestForecastRmReportSchema } = await import("./rm-forecast.schema.ts");
    expect(QueryForecastRmSchema.parse({ category_slugs: "botol,kemasan" }).category_slugs).toBe("botol,kemasan");
    expect(RequestForecastRmReportSchema.parse({ scope: "ALL", query: { category_slugs: "botol,kemasan" } }).query?.category_slugs).toBe("botol,kemasan");
  });

  test("the report body rejects an array, a duplicate, and more than 50 slugs", async () => {
    const { RequestForecastRmReportSchema } = await import("./rm-forecast.schema.ts");
    const tooMany = Array.from({ length: 51 }, (_, i) => `cat-${i}`).join(",");
    for (const value of [["botol"], "botol,botol", tooMany]) {
      expect(RequestForecastRmReportSchema.safeParse({ scope: "ALL", query: { category_slugs: value } }).success).toBe(false);
    }
  });
});

describe("Forecast RM sales history split (issuance-mode BR10, H06)", () => {
  const item = ResponseForecastRmSchema.shape.sales_history.element;
  const base = { month: 10, year: 2026, actual_sales: 120 };

  test("an old item without rm_issuance and bom_usage still parses", () => {
    expect(item.parse(base)).toEqual(base);
  });

  test("an item with both parts parses and keeps them", () => {
    const parsed = item.parse({ ...base, rm_issuance: 80, bom_usage: 40 });
    expect(parsed.rm_issuance).toBe(80);
    expect(parsed.bom_usage).toBe(40);
  });

  test("each part is an optional number: a string or null is refused", () => {
    expect(item.safeParse({ ...base, rm_issuance: undefined, bom_usage: undefined }).success).toBe(true);
    for (const bad of ["5", null, Number.NaN]) {
      expect(item.safeParse({ ...base, rm_issuance: bad }).success).toBe(false);
      expect(item.safeParse({ ...base, bom_usage: bad }).success).toBe(false);
    }
  });
});

describe("Forecast RM Priority (recommendation-approval BR2, api.md → Changed behavior, PO2)", () => {
  const row = {
    item_id: ITEM_ID, sku: "KEM-GIF", name: "Kemasan Gift", item_type: "RM", z_value: 1.65, lead_time: null, moq: 0,
    current_stock: 890, need_produce: 0, total_forecast: 0, safety_stock: 0, total_demand: 0, add_ss_ratio: 0,
    safety_percentage: 0, mape: null, sales_history: [{ month: 1, year: 2026, actual_sales: 0 }],
    monthly_data: [], safety_stock_summary: null, recipe_safety_stock_avg: 0, effective_safety_stock: 0,
    total_need: 0, total_need_horizon_effective: 1, net_stock: 890, recommendation_quantity: 0,
    open_po_quantity: 0, open_po_monthly: [], available_stock: 890, total_need_horizon: null,
    work_order_status: "DRAFT", work_order_quantity: 10,
  };

  test("the list query keeps priority and refuses a value outside the enum", () => {
    expect(QueryForecastRmSchema.parse({ priority: "PRIORITY" }).priority).toBe("PRIORITY");
    expect(QueryForecastRmSchema.parse({ priority: "NON_PRIORITY" }).priority).toBe("NON_PRIORITY");
    expect(QueryForecastRmSchema.safeParse({ priority: "HIGH" }).success).toBe(false);
    expect(QueryForecastRmSchema.parse({})).not.toHaveProperty("priority");
  });

  test("the row keeps work_order_priority and has_allocation with their values, false included", () => {
    const parsed = ResponseForecastRmSchema.parse({ ...row, work_order_priority: "PRIORITY", has_allocation: false });
    expect(parsed.work_order_priority).toBe("PRIORITY");
    expect(parsed.has_allocation).toBe(false);
    expect(ResponseForecastRmSchema.parse({ ...row, work_order_priority: null, has_allocation: true }).has_allocation).toBe(true);
  });

  test("the CSV and print report queries keep priority and refuse a value outside the enum (C2-R1-F7)", async () => {
    const { RequestForecastRmReportSchema, RequestForecastRmPrintReportSchema } = await import("./rm-forecast.schema.ts");
    for (const schema of [RequestForecastRmReportSchema, RequestForecastRmPrintReportSchema]) {
      expect(schema.parse({ scope: "ALL", query: { priority: "PRIORITY" } }).query?.priority).toBe("PRIORITY");
      expect(schema.parse({ scope: "ALL", query: { priority: "NON_PRIORITY" } }).query?.priority).toBe("NON_PRIORITY");
      expect(schema.safeParse({ scope: "ALL", query: { priority: "HIGH" } }).success).toBe(false);
      expect(schema.parse({ scope: "ALL", query: {} }).query).not.toHaveProperty("priority");
    }
  });

  test("the report column list takes work_order_priority", async () => {
    const { RequestForecastRmReportSchema } = await import("./rm-forecast.schema.ts");
    expect(RequestForecastRmReportSchema.safeParse({ scope: "ALL", columns: ["sku", "work_order_priority"] }).success).toBe(true);
  });

  test("an old row without the two fields still parses; a wrong Priority is refused", () => {
    const parsed = ResponseForecastRmSchema.parse(row);
    expect(parsed).not.toHaveProperty("work_order_priority");
    expect(parsed).not.toHaveProperty("has_allocation");
    expect(ResponseForecastRmSchema.safeParse({ ...row, work_order_priority: "HIGH" }).success).toBe(false);
  });
});
