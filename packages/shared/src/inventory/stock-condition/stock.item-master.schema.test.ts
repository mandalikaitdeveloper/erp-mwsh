import { describe, expect, test } from "bun:test";
import {
  QueryFGStockSchema,
  QueryFGStockSummarySchema,
  ResponseFGStockAdjustSchema,
  ResponseFGStockSchema,
  ResponseFGStockSummarySchema,
} from "../fg/stock/stock.schema.js";
import {
  QueryRMStockSchema,
  QueryRMStockSummarySchema,
  ResponseRMStockSchema,
  ResponseRMStockSummarySchema,
} from "../rm/stock/stock.schema.js";
import { ResponseStockConditionSchema } from "./stock-condition.schema.js";

const fgBalances = { good_qty: 5, hold_qty: 2, reject_qty: 1, physical_qty: 8, available_qty: 5 };
const fgRow = {
  slug: "fg-1", sku: "FG-1", name: "Rose", total: 8, ...fgBalances,
  locations: [{ location_code: "WH", location_name: "Gudang", qty: 8, ...fgBalances }],
  updated_at: null,
};

describe("FG stock view (IM8, IM10, AC13)", () => {
  test("carries hold_qty in the row, each location, and each summary month", () => {
    expect(ResponseFGStockSchema.safeParse(fgRow).success).toBe(true);
    const { hold_qty: _hold, ...withoutHold } = fgBalances;
    expect(ResponseFGStockSchema.safeParse({ ...fgRow, ...withoutHold, hold_qty: undefined }).success).toBe(false);
    expect(ResponseFGStockSchema.safeParse({ ...fgRow, hold_qty: -1 }).success).toBe(false);
    expect(ResponseFGStockSummarySchema.safeParse({
      slug: "fg-1", sku: "FG-1", name: "Rose", months: [{ period_month: "2026-07", total_qty: 8, ...fgBalances }],
    }).success).toBe(true);
  });

  test("names the item by sku in list, summary, sort, and adjust", () => {
    const { sku: _sku, ...withoutSku } = fgRow;
    expect(ResponseFGStockSchema.safeParse({ ...withoutSku, code: "FG-1" }).success).toBe(false);
    expect(QueryFGStockSchema.safeParse({ sortBy: "sku" }).success).toBe(true);
    expect(QueryFGStockSchema.safeParse({ sortBy: "code" }).success).toBe(false);
    expect(QueryFGStockSummarySchema.parse({}).sortBy).toBe("sku");
    expect(ResponseFGStockAdjustSchema.shape).toHaveProperty("fg_sku");
    expect(ResponseFGStockAdjustSchema.shape).not.toHaveProperty("fg_code");
  });
});

describe("RM stock view (IM1b, IM11)", () => {
  const rmBalances = { good_qty: -3, hold_qty: 0, reject_qty: 1, physical_qty: -2, available_qty: -3 };
  const rmRow = {
    slug: "rm-a", sku: "RM-A", name: "Kertas", total: -2, ...rmBalances,
    locations: [{ location_code: "WH", location_name: "Gudang", qty: -2, ...rmBalances }],
    updated_at: null,
  };

  test("names the item by sku in list, summary, and sort", () => {
    expect(ResponseRMStockSchema.safeParse(rmRow).success).toBe(true);
    const { sku: _sku, ...withoutSku } = rmRow;
    expect(ResponseRMStockSchema.safeParse({ ...withoutSku, barcode: "RM-A" }).success).toBe(false);
    expect(QueryRMStockSchema.safeParse({ sortBy: "sku" }).success).toBe(true);
    expect(QueryRMStockSchema.safeParse({ sortBy: "barcode" }).success).toBe(false);
    expect(QueryRMStockSummarySchema.parse({}).sortBy).toBe("sku");
    expect(ResponseRMStockSummarySchema.shape).toHaveProperty("sku");
  });

  test("a dual-role item may show a negative GOOD balance; HOLD and REJECT stay nonnegative (L041)", () => {
    expect(ResponseRMStockSchema.safeParse(rmRow).success).toBe(true);
    expect(ResponseRMStockSchema.safeParse({ ...rmRow, hold_qty: -1 }).success).toBe(false);
    expect(ResponseRMStockSchema.safeParse({ ...rmRow, reject_qty: -1 }).success).toBe(false);
  });
});

describe("stock condition document names the item by sku", () => {
  test("item.sku replaces item.code", () => {
    const item = ResponseStockConditionSchema.options[0].shape.item;
    expect(item.safeParse({ slug: "rm-a", sku: "RM-A", name: "Kertas" }).success).toBe(true);
    expect(item.safeParse({ slug: "rm-a", code: "RM-A", name: "Kertas" }).success).toBe(false);
    expect(item.safeParse({ slug: "rm-a", sku: null, name: "Kertas" }).success).toBe(false);
  });
});
