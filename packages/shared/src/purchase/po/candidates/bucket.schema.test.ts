import { describe, expect, test } from "bun:test";
import {
  QueryPurchaseRmCandidateSchema,
  ResponsePurchaseRmCandidateBucketSchema,
} from "./bucket.schema.js";

describe("candidates bucket schema", () => {
  test("re-exports the base query schema unchanged", () => {
    expect(QueryPurchaseRmCandidateSchema.parse({})).toEqual({});
    expect(QueryPurchaseRmCandidateSchema.parse({ month: "8", year: "2026" })).toEqual({
      month: 8,
      year: 2026,
    });
    expect(() => QueryPurchaseRmCandidateSchema.parse({ month: 13 })).toThrow();
  });

  test("parses a complete valid bucket response", () => {
    const row = {
      rm_slug: "rm-a",
      rm_code: "RM-A",
      rm_name: "RM A",
      uom: "KG",
      month: 8,
      year: 2026,
      approved_qty: 100,
      supplier_slug: "sup-a",
      supplier_name: "Supplier A",
      source: "LOCAL" as const,
    };
    expect(ResponsePurchaseRmCandidateBucketSchema.parse(row)).toEqual(row);
  });

  test("accepts IMPORT as a supplier source", () => {
    const row = {
      rm_slug: "rm-b",
      rm_code: null,
      rm_name: "RM B",
      uom: null,
      month: 8,
      year: 2026,
      approved_qty: 5,
      supplier_slug: "sup-b",
      supplier_name: "Supplier B",
      source: "IMPORT" as const,
    };
    expect(ResponsePurchaseRmCandidateBucketSchema.parse(row)).toEqual(row);
  });

  test("rejects missing or invalid supplier fields", () => {
    const base = {
      rm_slug: "rm-c",
      rm_code: null,
      rm_name: "RM C",
      uom: null,
      month: 8,
      year: 2026,
      approved_qty: 1,
      supplier_slug: "sup-c",
      supplier_name: "Supplier C",
      source: "LOCAL" as const,
    };

    expect(() => ResponsePurchaseRmCandidateBucketSchema.parse({ ...base, supplier_slug: 123 })).toThrow();
    expect(() => ResponsePurchaseRmCandidateBucketSchema.parse({ ...base, supplier_name: null })).toThrow();
    expect(() => ResponsePurchaseRmCandidateBucketSchema.parse({ ...base, supplier_slug: undefined })).toThrow();
    expect(() => ResponsePurchaseRmCandidateBucketSchema.parse({ ...base, supplier_name: undefined })).toThrow();
  });

  test("rejects an unknown supplier source", () => {
    expect(() =>
      ResponsePurchaseRmCandidateBucketSchema.parse({
        rm_slug: "rm-d",
        rm_code: null,
        rm_name: "RM D",
        uom: null,
        month: 8,
        year: 2026,
        approved_qty: 1,
        supplier_slug: "sup-d",
        supplier_name: "Supplier D",
        source: "OFFSHORE",
      }),
    ).toThrow();
  });
});
