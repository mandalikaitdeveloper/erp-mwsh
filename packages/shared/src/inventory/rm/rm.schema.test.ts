import { describe, test, expect } from "bun:test";
import { RequestRMSchema, ResponseRMSchema } from "./rm.schema.ts";
import { RM_IMPORT_HEADERS, RMImportJobPayloadSchema, RMImportRowSchema } from "./import/import.schema.ts";

describe("RM forecast param field", () => {
  test("import fragrance capability cannot be supplied as a string", () => {
    const schema = RMImportJobPayloadSchema.pick({ can_read_fragrance: true });
    expect(schema.safeParse({ can_read_fragrance: "true" }).success).toBe(false);
    expect(schema.parse({ can_read_fragrance: false }).can_read_fragrance).toBe(false);
    expect(schema.parse({}).can_read_fragrance).toBeUndefined();
  });
  test("RM edit capability is a strict optional boolean", () => {
    const schema = ResponseRMSchema.pick({ can_edit: true });
    expect(schema.parse({ can_edit: false }).can_edit).toBe(false);
    expect(schema.safeParse({ can_edit: "false" }).success).toBe(false);
    expect(schema.safeParse({}).success).toBe(true);
  });
  test("supplier unit_price accepts up to 4 decimals and rejects a fifth (no silent rounding)", () => {
    const rm = (unit_price: number) => RequestRMSchema.safeParse({ name: "Ambroxan", unit: "Gram", suppliers: [{ supplier_slug: "supplier-a", unit_price, is_preferred: true }] }).success;
    expect(rm(0.0035)).toBe(true);
    expect(rm(0.00001)).toBe(false);
  });
  test("RM import PRICE accepts up to 4 decimals and rejects a fifth", () => {
    const price = RMImportRowSchema.shape[RM_IMPORT_HEADERS.price];
    expect(price.safeParse("0.0035").success).toBe(true);
    expect(price.safeParse("0.00001").success).toBe(false);
  });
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
