import { describe, test, expect } from "bun:test";
import { RequestRMSchema, ResponseRMSchema } from "./rm.schema.ts";

describe("RM forecast param field", () => {
  test("RequestRMSchema rejects more than one preferred supplier", () => {
    const supplier = (slug: string) => ({
      supplier_slug: slug,
      unit_price: 1,
      is_preferred: true,
    });
    expect(RequestRMSchema.safeParse({
      name: "Kain Katun",
      unit: "Meter",
      suppliers: [supplier("supplier-a"), supplier("supplier-b")],
    }).success).toBe(false);
  });
  test("RequestRMSchema accepts an optional z_value override", () => {
    expect(RequestRMSchema.safeParse({ name: "Kain Katun", unit: "Meter", z_value: 1.8 }).success).toBe(true);
  });

  test("RequestRMSchema still accepts omitting z_value entirely", () => {
    expect(RequestRMSchema.safeParse({ name: "Kain Katun", unit: "Meter" }).success).toBe(true);
  });

  test("RequestRMSchema preserves omitted z_value for the service layer default", () => {
    // The schema keeps omission as undefined so the service can distinguish
    // an omitted update (preserve the current value) from an explicit clear
    // (restore the service-owned default).
    const parsed = RequestRMSchema.parse({ name: "Kain Katun", unit: "Meter" });
    expect(parsed.z_value).toBeUndefined();
  });

  test("ResponseRMSchema includes a nullable z_value", () => {
    const parsed = ResponseRMSchema.safeParse({
      slug: "kain-katun",
      barcode: null,
      name: "Kain Katun",
      min_stock: null,
      unit: "Meter",
      raw_mat_category: null,
      suppliers: [],
      updated_by: null,
      created_at: new Date(),
      updated_at: null,
      deleted_at: null,
      is_others: true,
      z_value: null,
    });
    expect(parsed.success).toBe(true);
  });
});
