import { describe, expect, test } from "bun:test";
import {
  QueryPurchaseRmCandidateSchema,
  ResponsePurchaseRmCandidateSchema,
} from "./candidates.schema.js";

describe("candidates schema", () => {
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
});
