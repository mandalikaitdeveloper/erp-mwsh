import { describe, expect, test } from "bun:test";
import {
  OutletSafetyStockDetailRowSchema,
  QueryOutletSafetyStockEchoSchema,
  QueryOutletSafetyStockSchema,
  SAFETY_STOCK_DEFAULT_STATUS,
} from "./safety-stock.schema.js";

describe("safety stock status filter uses ItemStatus (IM3)", () => {
  test("the default status is ACTIVE only (FAVOURITE removed)", () => {
    expect([...SAFETY_STOCK_DEFAULT_STATUS]).toEqual(["ACTIVE"]);
    expect(QueryOutletSafetyStockSchema.parse({ month: "7", year: "2026" }).status).toEqual(["ACTIVE"]);
  });

  test("accepts the three item statuses and refuses the removed ones", () => {
    expect(QueryOutletSafetyStockSchema.parse({ month: "7", year: "2026", status: "ACTIVE,NEW_LAUNCHING,DISCONTINUE" }).status)
      .toEqual(["ACTIVE", "NEW_LAUNCHING", "DISCONTINUE"]);
    expect(QueryOutletSafetyStockSchema.safeParse({ month: "7", year: "2026", status: "FAVOURITE" }).success).toBe(false);
    expect(QueryOutletSafetyStockSchema.safeParse({ month: "7", year: "2026", status: "PENDING" }).success).toBe(false);
    expect(QueryOutletSafetyStockEchoSchema.shape.status.safeParse(["FAVOURITE"]).success).toBe(false);
    expect(OutletSafetyStockDetailRowSchema.shape.product_status.safeParse("FAVOURITE").success).toBe(false);
    expect(OutletSafetyStockDetailRowSchema.shape.product_status.safeParse("DISCONTINUE").success).toBe(true);
  });
});
