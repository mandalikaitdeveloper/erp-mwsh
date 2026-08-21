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
} from "./index.ts";
import {
  ResponsePurchaseOrderOpenByRmSchema,
  type ResponsePurchaseOrderOpenByRmDTO,
} from "../../purchase/po/open-by-rm.schema.ts";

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

  test("RequestForecastRmSchema accepts model_used MA3", () => {
    const parsed = RequestForecastRmSchema.parse({
      rm_slug: "kain-katun",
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
    ] as const) {
      expect(RequestForecastRmSchema.safeParse({ [field]: "1" }).success).toBe(false);
    }
    expect(QueryForecastRmSchema.parse({ month: "1", year: "2026" })).toMatchObject({
      month: 1,
      year: 2026,
    });
  });

  test("ParamForecastRmSchema requires a non-empty rm_slug", () => {
    expect(ParamForecastRmSchema.safeParse({ rm_slug: "" }).success).toBe(false);
    expect(ParamForecastRmSchema.safeParse({ rm_slug: "kain-katun" }).success).toBe(true);
  });

  test("ResponseForecastRmSchema accepts 1-12 sales_history entries (sales_history_months)", () => {
    const base = {
      rm_slug: "kain-katun",
      rm_code: null,
      rm_name: "Kain Katun",
      z_value: 1.65,
      lead_time: 14,
      moq: 0,
      current_stock: 100,
      need_produce: 0,
      total_forecast: 0,
      safety_stock: 0,
      total_demand: 0,
      add_ss_ratio: 0,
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
    expect(
      ResponseForecastRmSchema.safeParse({
        ...base,
        sales_history: Array.from({ length: 13 }, (_, i) => ({ month: i + 1, year: 2026, actual_sales: 0 })),
      }).success,
    ).toBe(false);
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

  test("ResponseForecastRmRunSchema carries skipped_rms summary", () => {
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

  test("ResponseForecastRmSchema requires the recipe_safety_stock_avg field", () => {
    const base = {
      rm_slug: "kain-katun",
      rm_code: null,
      rm_name: "Kain Katun",
      z_value: 1.65,
      lead_time: 14,
      moq: 0,
      current_stock: 100,
      need_produce: 0,
      total_forecast: 0,
      safety_stock: 0,
      total_demand: 0,
      add_ss_ratio: 0,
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
        available_stock: 44.5,
        total_need_horizon: null,
        work_order_status: null,
        work_order_quantity: null,
      }).success,
    ).toBe(true);
  });

  test("ResponseForecastRmSchema accepts finite and null row-level mape", () => {
    const base = {
      rm_slug: "kain-katun",
      rm_code: null,
      rm_name: "Kain Katun",
      z_value: 1.65,
      lead_time: 14,
      moq: 0,
      current_stock: 100,
      need_produce: 0,
      total_forecast: 0,
      safety_stock: 0,
      total_demand: 0,
      add_ss_ratio: 0,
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
      available_stock: 100,
      total_need_horizon: null,
      work_order_status: null,
      work_order_quantity: null,
    };

    expect(ResponseForecastRmSchema.parse({ ...base, mape: 0 }).mape).toBe(0);
    expect(ResponseForecastRmSchema.parse({ ...base, mape: 12.5 }).mape).toBe(12.5);
    expect(ResponseForecastRmSchema.parse({ ...base, mape: null }).mape).toBeNull();
  });

  test("QueryForecastRmSchema strips recipe_sales_months/recipe_horizon_months (no longer valid params)", () => {
    const parsed = QueryForecastRmSchema.safeParse({ recipe_sales_months: 3, recipe_horizon_months: 1 });
    expect(parsed.success).toBe(true);
    expect(parsed.success && "recipe_sales_months" in parsed.data).toBe(false);
    expect(parsed.success && "recipe_horizon_months" in parsed.data).toBe(false);
  });

  test("RequestForecastRmSchema validates the Workorder quantity", () => {
    expect(RequestForecastRmSchema.safeParse({
      rm_slug: "kain-katun",
      month: 1,
      year: 2026,
      work_order_quantity: 1250,
    }).success).toBe(true);
    expect(RequestForecastRmSchema.safeParse({
      rm_slug: "kain-katun",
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
      rm_slug: "alcohol-denatured-96p",
      rm_code: "RM00001",
      rm_name: "Alcohol Denatured 96%",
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

  test("Open-by-RM uses the canonical quantity names", () => {
    const line = ResponsePurchaseOrderOpenByRmSchema.shape.lines.element.parse({
      po_slug: "po-a", po_number: "PO-202608-0001", po_date: new Date("2026-08-11T00:00:00.000Z"),
      status: "PARTIALLY_RECEIVED", supplier: { slug: "supplier-a", name: "Supplier A" },
      ordered_qty: 100, net_received_qty: 30, cancelled_qty: 10, open_qty: 60, uom: "L",
    });
    const parsed: ResponsePurchaseOrderOpenByRmDTO = ResponsePurchaseOrderOpenByRmSchema.parse({
      rm: { slug: "alcohol-denatured-96p", code: "RM00001", name: "Alcohol Denatured 96%", uom: "L" },
      ordered_qty: 100,
      net_received_qty: 30,
      cancelled_qty: 10,
      open_qty: 60,
      lines: [line],
    });
    expect(line.net_received_qty).toBe(30);
    expect(parsed.open_qty).toBe(60);
  });
});
