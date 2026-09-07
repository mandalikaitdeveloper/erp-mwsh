import { describe, expect, test } from "bun:test";
import { RequestPurchaseRmCandidateDraftActionSchema } from "./action.schema.js";

describe("RequestPurchaseRmCandidateDraftActionSchema", () => {
  test("accepts strict IDR input without exchange fields", () => {
    expect(
      RequestPurchaseRmCandidateDraftActionSchema.parse({
        supplier_slug: "supplier-a",
        qty: 12.5,
        unit_price: 1_000,
        currency: "IDR",
      }),
    ).toEqual({
      supplier_slug: "supplier-a",
      qty: 12.5,
      unit_price: 1_000,
      currency: "IDR",
    });
  });

  test("requires an exchange snapshot for foreign currency", () => {
    expect(
      RequestPurchaseRmCandidateDraftActionSchema.safeParse({
        supplier_slug: "supplier-usd",
        qty: 10,
        unit_price: 5,
        currency: "USD",
      }).success,
    ).toBe(false);
    expect(
      RequestPurchaseRmCandidateDraftActionSchema.safeParse({
        supplier_slug: "supplier-usd",
        qty: 10,
        unit_price: 5,
        currency: "USD",
        exchange_rate: 16_000,
        exchange_rate_date: "2026-08-31T00:00:00.000Z",
      }).success,
    ).toBe(true);
  });

  test("accepts JPY with an exchange snapshot", () => {
    expect(
      RequestPurchaseRmCandidateDraftActionSchema.safeParse({
        supplier_slug: "supplier-jpy",
        qty: 10,
        unit_price: 500,
        currency: "JPY",
        exchange_rate: 110,
        exchange_rate_date: "2026-08-31T00:00:00.000Z",
      }).success,
    ).toBe(true);
  });

  test("rejects coercion, IDR exchange fields, and unknown fields", () => {
    for (const input of [
      { supplier_slug: "supplier-a", qty: "10", unit_price: 1_000, currency: "IDR" },
      { supplier_slug: "supplier-a", qty: 10, unit_price: 1_000, currency: "IDR", exchange_rate: 1 },
      { supplier_slug: "supplier-a", qty: 10, unit_price: 1_000, currency: "IDR", extra: true },
    ]) {
      expect(RequestPurchaseRmCandidateDraftActionSchema.safeParse(input).success).toBe(false);
    }
  });
});
