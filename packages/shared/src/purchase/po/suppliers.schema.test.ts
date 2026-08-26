import { describe, expect, test } from "bun:test";
import {
  ParamPurchaseRmSupplierCompareSchema,
  ResponsePurchaseRmSupplierCompareSchema,
} from "./suppliers.schema.js";

describe("suppliers schema", () => {
  test("ParamPurchaseRmSupplierCompareSchema requires non-empty rm_slug", () => {
    expect(() => ParamPurchaseRmSupplierCompareSchema.parse({ rm_slug: "" })).toThrow();
    expect(ParamPurchaseRmSupplierCompareSchema.parse({ rm_slug: "rm-a" })).toEqual({ rm_slug: "rm-a" });
  });

  test("ResponsePurchaseRmSupplierCompareSchema parses suppliers array", () => {
    const payload = {
      rm_slug: "rm-a",
      rm_code: "RM-A",
      rm_name: "RM A",
      uom: "KG",
      suppliers: [
        {
          supplier_slug: "sup-a",
          supplier_code: "SUP-A",
          supplier_name: "Supplier A",
          currency: "IDR" as const,
          unit_price: 1000,
          min_buy: 10,
          lead_time: 7,
          is_preferred: true,
        },
      ],
    };
    expect(ResponsePurchaseRmSupplierCompareSchema.parse(payload)).toEqual(payload);
  });

  test("supplier_code is non-nullable, matching Supplier.code String @unique", () => {
    const payload = {
      rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG",
      suppliers: [{
        supplier_slug: "sup-a",
        supplier_code: null,
        supplier_name: "Supplier A",
        currency: "IDR" as const,
        unit_price: 1000,
        min_buy: null,
        lead_time: null,
        is_preferred: false,
      }],
    };
    expect(ResponsePurchaseRmSupplierCompareSchema.safeParse(payload).success).toBe(false);
  });
});
