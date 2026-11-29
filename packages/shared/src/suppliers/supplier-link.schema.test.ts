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

describe("supplier link bounds (security F2, F3)", () => {
  test("F2: the MOQ stops at 1,000,000,000 with a message", () => {
    expect(RequestSupplierLinkSchema.safeParse({ ...row, min_buy: 1_000_000_000 }).success).toBe(true);
    const result = RequestSupplierLinkSchema.safeParse({ ...row, min_buy: 1_000_000_001 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["min_buy"]);
    expect(result.error?.issues[0]?.message).toBe("MOQ maksimal 1.000.000.000");
    expect(RequestSupplierLinkSchema.safeParse({ ...row, min_buy: 1e17 }).success).toBe(false);
  });
  test("F2: the lead time stops at 36,500 days with a message", () => {
    expect(RequestSupplierLinkSchema.safeParse({ ...row, lead_time: 36_500 }).success).toBe(true);
    const result = RequestSupplierLinkSchema.safeParse({ ...row, lead_time: 36_501 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["lead_time"]);
    expect(result.error?.issues[0]?.message).toBe("Lead time maksimal 36.500 hari");
    expect(RequestSupplierLinkSchema.safeParse({ ...row, lead_time: 2_147_483_648 }).success).toBe(false);
  });
  test("F3: supplier_slug stops at 255 characters", () => {
    expect(RequestSupplierLinkSchema.safeParse({ ...row, supplier_slug: "a".repeat(255) }).success).toBe(true);
    const result = RequestSupplierLinkSchema.safeParse({ ...row, supplier_slug: "a".repeat(256) });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["supplier_slug"]);
  });
  test("F3: the inline supplier address stops at 500 characters", () => {
    const ref = { name: "PT Baru", country: "Indonesia" };
    expect(SupplierRefSchema.safeParse({ ...ref, addresses: "a".repeat(500) }).success).toBe(true);
    expect(SupplierRefSchema.safeParse({ ...ref, addresses: "a".repeat(501) }).success).toBe(false);
    expect(SupplierRefSchema.safeParse({ ...ref, addresses: null }).success).toBe(true);
  });
  test("the RM contract holds the same bounds through the re-export", () => {
    expect(RequestSupplierMaterialSchema.safeParse({ ...row, lead_time: 36_501 }).success).toBe(false);
    expect(RequestSupplierMaterialSchema.safeParse({ ...row, min_buy: 1_000_000_001 }).success).toBe(false);
  });
});

describe("RM contract re-export (N2)", () => {
  test("the RM names are the same schema objects as the supplier module", () => {
    expect(RmSupplierRefSchema).toBe(SupplierRefSchema);
    expect(RequestSupplierMaterialSchema).toBe(RequestSupplierLinkSchema);
  });
});
