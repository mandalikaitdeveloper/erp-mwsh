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

  test("RequestRMSchema does not silently default an omitted z_value to 1.65", () => {
    // No schema-level default — omission must stay undefined so the service
    // layer's `data.z_value != null` check can tell "not provided" apart from
    // "explicitly set", and only create a RawMaterialForecastParam row when
    // the caller actually sent a value.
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
