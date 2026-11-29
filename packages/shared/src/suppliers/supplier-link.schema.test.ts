import { describe, expect, test } from "bun:test";
import { RequestSupplierMaterialSchema, SupplierRefSchema as RmSupplierRefSchema } from "../inventory/rm/rm.schema.ts";
import { RequestSupplierLinkSchema, SupplierRefSchema } from "./supplier-link.schema.ts";

const row = { supplier_slug: "pt-kaca-jaya", unit_price: 12.5, currency: "IDR" };

describe("supplier ref (inline supplier)", () => {
  test("name and country are required; source and currency default", () => {
    const parsed = SupplierRefSchema.parse({ name: " PT Kaca Jaya ", country: "Indonesia" });
    expect(parsed).toMatchObject({ name: "PT Kaca Jaya", source: "LOCAL", currency: "IDR" });
    expect(SupplierRefSchema.safeParse({ name: "", country: "Indonesia" }).success).toBe(false);
    expect(SupplierRefSchema.safeParse({ name: "PT", country: "" }).success).toBe(false);
  });
  test("name stops at 100 characters", () => {
    expect(SupplierRefSchema.safeParse({ name: "a".repeat(101), country: "ID" }).success).toBe(false);
    expect(SupplierRefSchema.safeParse({ name: "a".repeat(100), country: "ID" }).success).toBe(true);
  });
});

describe("supplier link row", () => {
  test("a row needs a supplier_slug or an inline supplier", () => {
    expect(RequestSupplierLinkSchema.safeParse({ unit_price: 1, currency: "IDR" }).success).toBe(false);
    expect(RequestSupplierLinkSchema.safeParse(row).success).toBe(true);
    expect(RequestSupplierLinkSchema.safeParse({
      supplier: { name: "PT Baru", country: "Indonesia" }, unit_price: 1, currency: "IDR",
    }).success).toBe(true);
  });
  test("is_preferred defaults to false", () => {
    expect(RequestSupplierLinkSchema.parse(row).is_preferred).toBe(false);
  });
  test("the currency is required", () => {
    expect(RequestSupplierLinkSchema.safeParse({ supplier_slug: "x", unit_price: 1 }).success).toBe(false);
  });
  test("the unit price holds at most 4 decimals", () => {
    expect(RequestSupplierLinkSchema.safeParse({ ...row, unit_price: 0.0035 }).success).toBe(true);
    const result = RequestSupplierLinkSchema.safeParse({ ...row, unit_price: 12.34567 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Maksimal 4 angka desimal");
  });
  test("the lead time is a whole number of 1 or more", () => {
    expect(RequestSupplierLinkSchema.safeParse({ ...row, lead_time: 0 }).success).toBe(false);
    expect(RequestSupplierLinkSchema.safeParse({ ...row, lead_time: 1.5 }).success).toBe(false);
    expect(RequestSupplierLinkSchema.safeParse({ ...row, lead_time: 7 }).success).toBe(true);
    expect(RequestSupplierLinkSchema.safeParse({ ...row, lead_time: null }).success).toBe(true);
  });
  test("the MOQ is 0 or more", () => {
    expect(RequestSupplierLinkSchema.safeParse({ ...row, min_buy: -1 }).success).toBe(false);
    expect(RequestSupplierLinkSchema.safeParse({ ...row, min_buy: 0 }).success).toBe(true);
  });
});

describe("RM contract re-export (N2)", () => {
  test("the RM names are the same schema objects as the supplier module", () => {
    expect(RmSupplierRefSchema).toBe(SupplierRefSchema);
    expect(RequestSupplierMaterialSchema).toBe(RequestSupplierLinkSchema);
  });
});
