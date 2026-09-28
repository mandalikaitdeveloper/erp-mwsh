import { describe, expect, test } from "bun:test";
import { QuerySupplierSchema } from "./supplier.schema.js";

describe("Supplier list query source scope", () => {
  test("accepts optional Local and Import source filters", () => {
    expect(QuerySupplierSchema.parse({ source: "LOCAL" }).source).toBe("LOCAL");
    expect(QuerySupplierSchema.parse({ source: "IMPORT" }).source).toBe("IMPORT");
    expect(QuerySupplierSchema.parse({}).source).toBeUndefined();
  });

  test("rejects unsupported source values", () => {
    expect(QuerySupplierSchema.safeParse({ source: "FRAGRANCE" }).success).toBe(false);
  });
});
