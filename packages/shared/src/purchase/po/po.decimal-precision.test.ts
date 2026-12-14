import { describe, expect, test } from "bun:test";
import {
  PurchaseExchangeRateSchema,
  PurchaseNonnegativeDecimalSchema,
  PurchasePositiveMoneySchema,
  PurchaseQuantitySchema,
} from "./po.schema.js";
import { PurchaseOrderCorrectionInputSchema } from "../approval/approval.schema.js";
import { RequestForecastSchema } from "../../forecast/forecast.schema.js";

const LARGE_VALID = [8456892.37, 163170507.45, 564111902.18];

describe("Purchase and forecast decimal rules accept large valid values (#144)", () => {
  test("PO quantity, nonnegative decimal, and positive money", () => {
    for (const value of LARGE_VALID) {
      expect(PurchaseQuantitySchema.safeParse(value).success).toBe(true);
      expect(PurchaseNonnegativeDecimalSchema.safeParse(value).success).toBe(true);
      expect(PurchasePositiveMoneySchema.safeParse(value).success).toBe(true);
    }
    expect(PurchaseQuantitySchema.safeParse(1.005).success).toBe(false);
    expect(PurchaseNonnegativeDecimalSchema.safeParse(3.255).success).toBe(false);
  });
  test("exchange rate with 6 decimals", () => {
    expect(PurchaseExchangeRateSchema.safeParse(539845.180138).success).toBe(true);
    expect(PurchaseExchangeRateSchema.safeParse(1.0000001).success).toBe(false);
  });
  test("approval correction quantity and charge amount", () => {
    for (const value of LARGE_VALID) {
      expect(PurchaseOrderCorrectionInputSchema.safeParse({ scope: "PO_ITEM", po_item_slug: "poi-a", field: "ordered_qty", suggested_value: value }).success).toBe(true);
      expect(PurchaseOrderCorrectionInputSchema.safeParse({ scope: "CHARGE", sort_order: 0, field: "fixed_amount", suggested_value: value }).success).toBe(true);
    }
    expect(PurchaseOrderCorrectionInputSchema.safeParse({ scope: "PO_ITEM", po_item_slug: "poi-a", field: "ordered_qty", suggested_value: 1.005 }).success).toBe(false);
  });
  test("forecast final_forecast", () => {
    for (const value of LARGE_VALID) expect(RequestForecastSchema.safeParse({ final_forecast: value }).success).toBe(true);
    expect(RequestForecastSchema.safeParse({ final_forecast: 1.005 }).success).toBe(false);
  });
});
