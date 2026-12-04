import { describe, expect, test } from "bun:test";
import {
  ITEM_MAX_SUPPLIERS, RequestItemSupplierSchema, RequestItemSuppliersSchema, ResponseItemSupplierSchema,
} from "./item-supplier.schema.ts";

const row = (slug: string, extra: Record<string, unknown> = {}) => ({
  supplier_slug: slug, unit_price: 10, currency: "IDR", ...extra,
});

describe("item supplier row (BR3, BR5)", () => {
  test("AC9: a unit price with 5 decimals is refused with the 4 decimal message", () => {
    const result = RequestItemSupplierSchema.safeParse(row("kaca-jaya", { unit_price: 12.34567 }));
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Maksimal 4 angka desimal");
  });
  test("AC9: a lead time of 0 is refused with a field error", () => {
    const result = RequestItemSupplierSchema.safeParse(row("kaca-jaya", { lead_time: 0 }));
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["lead_time"]);
  });
  test("AC9: a row without a currency is refused with a field error", () => {
    const result = RequestItemSupplierSchema.safeParse({ supplier_slug: "kaca-jaya", unit_price: 1 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["currency"]);
  });
  test("BR5: the price runs from 0 to 1,000,000,000", () => {
    expect(RequestItemSupplierSchema.safeParse(row("a", { unit_price: 0 })).success).toBe(true);
    expect(RequestItemSupplierSchema.safeParse(row("a", { unit_price: 1_000_000_000 })).success).toBe(true);
    expect(RequestItemSupplierSchema.safeParse(row("a", { unit_price: -1 })).success).toBe(false);
    expect(RequestItemSupplierSchema.safeParse(row("a", { unit_price: 1_000_000_001 })).success).toBe(false);
  });
  test("F2: the item row refuses a huge MOQ and a huge lead time with a field error", () => {
    const moq = RequestItemSupplierSchema.safeParse(row("a", { min_buy: 1_000_000_001 }));
    expect(moq.success).toBe(false);
    expect(moq.error?.issues[0]?.path).toEqual(["min_buy"]);
    const lead = RequestItemSupplierSchema.safeParse(row("a", { lead_time: 36_501 }));
    expect(lead.success).toBe(false);
    expect(lead.error?.issues[0]?.path).toEqual(["lead_time"]);
  });
  test("BR5: the MOQ holds at most 2 decimals and is 0 or more", () => {
    expect(RequestItemSupplierSchema.safeParse(row("a", { min_buy: 12.25 })).success).toBe(true);
    expect(RequestItemSupplierSchema.safeParse(row("a", { min_buy: 0 })).success).toBe(true);
    expect(RequestItemSupplierSchema.safeParse(row("a", { min_buy: null })).success).toBe(true);
    const tooMany = RequestItemSupplierSchema.safeParse(row("a", { min_buy: 1.255 }));
    expect(tooMany.success).toBe(false);
    expect(tooMany.error?.issues[0]?.path).toEqual(["min_buy"]);
    expect(RequestItemSupplierSchema.safeParse(row("a", { min_buy: -1 })).success).toBe(false);
  });
  test("BR7: an inline supplier is accepted in place of a slug", () => {
    expect(RequestItemSupplierSchema.safeParse({
      supplier: { name: "PT Baru", country: "Indonesia" }, unit_price: 1, currency: "USD",
    }).success).toBe(true);
  });
});

describe("item supplier rows (BR4)", () => {
  test("the limit is 5", () => {
    expect(ITEM_MAX_SUPPLIERS).toBe(5);
  });
  test("an empty array is valid", () => {
    expect(RequestItemSuppliersSchema.safeParse([]).success).toBe(true);
  });
  test("AC6: 5 rows pass and 6 rows are refused with the limit message", () => {
    const rows = (count: number) => Array.from({ length: count }, (_, index) => row(`supplier-${index}`, { is_preferred: index === 0 }));
    expect(RequestItemSuppliersSchema.safeParse(rows(5)).success).toBe(true);
    const result = RequestItemSuppliersSchema.safeParse(rows(6));
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toContain("Maksimal 5 supplier per item");
  });
  test("AC7: two preferred rows are refused", () => {
    const result = RequestItemSuppliersSchema.safeParse([
      row("a", { is_preferred: true }), row("b", { is_preferred: true }),
    ]);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toContain("Hanya satu supplier yang boleh preferred");
    expect(RequestItemSuppliersSchema.safeParse([row("a", { is_preferred: true }), row("b")]).success).toBe(true);
  });
  test("AC8: the same supplier_slug twice is refused on the second row", () => {
    const result = RequestItemSuppliersSchema.safeParse([row("kaca-jaya"), row("lain"), row("kaca-jaya")]);
    expect(result.success).toBe(false);
    const issue = result.error?.issues.find((entry) => entry.message === "Supplier sudah dipilih di baris lain");
    expect(issue?.path).toEqual([2, "supplier_slug"]);
  });
  test("AC8: the same inline supplier name twice is refused on the second row", () => {
    const inline = (name: string) => ({ supplier: { name, country: "Indonesia" }, unit_price: 1, currency: "IDR" });
    const result = RequestItemSuppliersSchema.safeParse([inline("PT Kaca Jaya"), inline("pt kaca jaya ")]);
    expect(result.success).toBe(false);
    const issue = result.error?.issues.find((entry) => entry.message === "Supplier sudah dipilih di baris lain");
    expect(issue?.path).toEqual([1, "supplier", "name"]);
  });
  test("a malformed row gives a field error and never throws", () => {
    for (const rows of [[null], [{}], ["x"], [row("a"), null]]) {
      expect(() => RequestItemSuppliersSchema.safeParse(rows)).not.toThrow();
      expect(RequestItemSuppliersSchema.safeParse(rows).success).toBe(false);
    }
  });
  test("a slug row and an inline row with another identity are not duplicates", () => {
    const inline = { supplier: { name: "PT Baru", country: "Indonesia" }, unit_price: 1, currency: "IDR" };
    expect(RequestItemSuppliersSchema.safeParse([row("pt-baru", { is_preferred: true }), inline]).success).toBe(true);
  });
});

describe("item supplier rows: exactly one preferred row (S2B BR9, AC16)", () => {
  const message = "Pilih satu supplier utama";
  const messagesOf = (rows: unknown): string[] => {
    const result = RequestItemSuppliersSchema.safeParse(rows);
    return result.success ? [] : result.error.issues.map((issue) => issue.message);
  };

  test("AC16: two rows without a preferred row are refused with the message", () => {
    expect(messagesOf([row("a"), row("b")])).toContain(message);
  });
  test("AC16: one row without a preferred row is refused with the message", () => {
    expect(messagesOf([row("a")])).toContain(message);
    expect(messagesOf([row("a", { is_preferred: false })])).toContain(message);
  });
  test("an inline-supplier row follows the same rule", () => {
    const inline = (preferred: boolean) => ({ supplier: { name: "PT Baru", country: "Indonesia" }, unit_price: 1, currency: "IDR", is_preferred: preferred });
    expect(messagesOf([inline(false)])).toContain(message);
    expect(RequestItemSuppliersSchema.safeParse([inline(true)]).success).toBe(true);
  });
  test("one row that is preferred passes; so does a list with one preferred row among several", () => {
    expect(RequestItemSuppliersSchema.safeParse([row("a", { is_preferred: true })]).success).toBe(true);
    expect(RequestItemSuppliersSchema.safeParse([row("a"), row("b", { is_preferred: true }), row("c")]).success).toBe(true);
  });
  test("an empty list stays valid: an item may have no supplier row", () => {
    expect(messagesOf([])).toEqual([]);
  });
  test("two preferred rows are still refused", () => {
    expect(messagesOf([row("a", { is_preferred: true }), row("b", { is_preferred: true })])).toContain("Hanya satu supplier yang boleh preferred");
  });
});

describe("item supplier response", () => {
  test("carries the supplier identity, the link currency, and the price fields", () => {
    const parsed = ResponseItemSupplierSchema.parse({
      supplier_slug: "kaca-jaya", supplier_name: "PT Kaca Jaya", supplier_country: null, supplier_source: "LOCAL",
      supplier_currency: "IDR", currency: "USD", unit_price: 1.5, min_buy: null, lead_time: 7, is_preferred: true,
    });
    expect(parsed.currency).toBe("USD");
    expect(ResponseItemSupplierSchema.safeParse({ ...parsed, currency: undefined }).success).toBe(false);
  });
  test("H06, L212: supplier_code is optional; a parser of the old shape still passes", () => {
    const old = {
      supplier_slug: "kaca-jaya", supplier_name: "PT Kaca Jaya", supplier_country: null, supplier_source: "LOCAL",
      supplier_currency: "IDR", currency: "IDR", unit_price: 1, min_buy: null, lead_time: null, is_preferred: true,
    };
    expect(ResponseItemSupplierSchema.parse(old).supplier_code).toBeUndefined();
    expect(ResponseItemSupplierSchema.parse({ ...old, supplier_code: "KJ-01" }).supplier_code).toBe("KJ-01");
    expect(ResponseItemSupplierSchema.safeParse({ ...old, supplier_code: 1 }).success).toBe(false);
  });
});
