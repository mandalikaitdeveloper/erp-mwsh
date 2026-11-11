import { describe, expect, test } from "bun:test";
import {
  QueryChargeCategorySchema, RequestChargeCategoryBaseSchema, RequestChargeCategorySchema, ResponseChargeCategorySchema,
} from "./charge-category.schema.ts";

describe("RequestChargeCategorySchema", () => {
  test("accepts a percent category with a default percent", () => {
    const parsed = RequestChargeCategorySchema.parse({ name: " PPN Lokal 11% ", treatment: "INPUT_VAT", billed_by: "SUPPLIER", default_charge_type: "PERCENT", default_percent_value: 11 });
    expect(parsed).toEqual({ name: "PPN Lokal 11%", treatment: "INPUT_VAT", billed_by: "SUPPLIER", default_charge_type: "PERCENT", default_percent_value: 11 });
  });
  test("rejects a default percent when the default type is not PERCENT", () => {
    const result = RequestChargeCategorySchema.safeParse({ name: "Freight", treatment: "LANDED_COST", billed_by: "THIRD_PARTY", default_charge_type: "FIXED", default_percent_value: 5 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["default_percent_value"]);
  });
  test("accepts a DISCOUNT category billed by the supplier (po-discount BR1)", () => {
    expect(RequestChargeCategorySchema.safeParse({ name: "Diskon", treatment: "DISCOUNT", billed_by: "SUPPLIER" }).success).toBe(true);
  });
  test("rejects a DISCOUNT category billed by a third party on billed_by (po-discount BR1, AC9 schema part)", () => {
    const result = RequestChargeCategorySchema.safeParse({ name: "Diskon", treatment: "DISCOUNT", billed_by: "THIRD_PARTY" });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual(["billed_by"]);
  });
  test("keeps a third party allowed for the other treatments", () => {
    expect(RequestChargeCategorySchema.safeParse({ name: "Freight", treatment: "LANDED_COST", billed_by: "THIRD_PARTY" }).success).toBe(true);
  });
  test("base schema supports partial for PUT", () => {
    expect(RequestChargeCategoryBaseSchema.partial().safeParse({ is_active: false }).success).toBe(true);
  });
  test("rejects unknown treatment and a string is_active", () => {
    expect(RequestChargeCategorySchema.safeParse({ name: "X", treatment: "TAX", billed_by: "SUPPLIER" }).success).toBe(false);
    expect(RequestChargeCategorySchema.safeParse({ name: "X", treatment: "INPUT_VAT", billed_by: "SUPPLIER", is_active: "true" }).success).toBe(false);
  });
});

describe("QueryChargeCategorySchema", () => {
  test("parses is_active and paging from URL strings", () => {
    expect(QueryChargeCategorySchema.parse({ is_active: "true", page: "2", take: "50" })).toEqual({ is_active: true, page: 2, take: 50 });
  });
});

describe("ResponseChargeCategorySchema", () => {
  test("accepts an ISO date and nullable defaults", () => {
    const parsed = ResponseChargeCategorySchema.parse({ id: 1, slug: "freight", name: "Freight", treatment: "LANDED_COST", billed_by: "THIRD_PARTY", default_charge_type: null, default_percent_value: null, is_active: true, is_system: false, created_at: "2026-10-14T00:00:00.000Z", updated_at: "2026-10-14T00:00:00.000Z" });
    expect(parsed.created_at).toBeInstanceOf(Date);
  });
});

describe("RequestChargeCategoryBaseSchema.partial (PUT body)", () => {
  test("does not inject is_active when it is omitted", () => {
    expect(RequestChargeCategoryBaseSchema.partial().parse({ name: "X" })).toStrictEqual({ name: "X" });
  });
});
