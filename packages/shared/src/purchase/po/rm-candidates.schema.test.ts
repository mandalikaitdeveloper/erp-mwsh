import { describe, expect, test } from "bun:test";
import {
  ParamPurchaseRmCandidateSchema,
  QueryPurchaseRmCandidateSchema,
  ResponsePurchaseRmCandidateSchema,
  ResponsePurchaseRmSupplierCompareSchema,
} from "./rm-candidates.schema.js";

describe("rm-candidates schema", () => {
  test("QueryPurchaseRmCandidateSchema accepts empty query and coerces month/year", () => {
    expect(QueryPurchaseRmCandidateSchema.parse({})).toEqual({});
    expect(QueryPurchaseRmCandidateSchema.parse({ month: "8", year: "2026" })).toEqual({
      month: 8,
      year: 2026,
    });
  });

  test("QueryPurchaseRmCandidateSchema rejects month out of range", () => {
    expect(() => QueryPurchaseRmCandidateSchema.parse({ month: 13 })).toThrow();
  });

  test("ResponsePurchaseRmCandidateSchema parses a full row", () => {
    const row = {
      rm_slug: "rm-a",
      rm_code: "RM-A",
      rm_name: "RM A",
      uom: "KG",
      month: 8,
      year: 2026,
      approved_qty: 100,
    };
    expect(ResponsePurchaseRmCandidateSchema.parse(row)).toEqual(row);
  });

  test("ParamPurchaseRmCandidateSchema requires non-empty rm_slug", () => {
    expect(() => ParamPurchaseRmCandidateSchema.parse({ rm_slug: "" })).toThrow();
    expect(ParamPurchaseRmCandidateSchema.parse({ rm_slug: "rm-a" })).toEqual({ rm_slug: "rm-a" });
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
});
