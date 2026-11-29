import { describe, expect, it } from "vitest";
import {
  RmItemFormSchema, toRmItemFormValues, toRmItemRequest, type RmItemFormValues,
} from "@/features/item/rm/rm-item-form.schema";
import { itemRow } from "../fixtures";
import type { ItemSupplierFormRow } from "@/features/item/item-supplier-form";

const kacaRow: ItemSupplierFormRow = {
  supplier_slug: "pt-kaca-jaya",
  new_supplier: null,
  currency: "IDR",
  unit_price: "2500.5",
  min_buy: "1000",
  lead_time: "14",
  is_preferred: true,
};

describe("RmItemFormSchema supplier rows", () => {
  it("accepts one row of an existing supplier (AC3)", () => {
    expect(issueOf({ suppliers: [kacaRow] })).toBeNull();
  });

  it("refuses a row without currency with a field error on that row (AC9)", () => {
    expect(issueOf({ suppliers: [{ ...kacaRow, currency: "" }] })).toEqual([
      { path: ["suppliers", 0, "currency"], message: "Mata uang wajib diisi" },
    ]);
  });

  it("refuses a sixth row with the item limit message (AC6)", () => {
    const rows = Array.from({ length: 6 }, (_, index) => ({ ...kacaRow, supplier_slug: `supplier-${index}`, is_preferred: false }));

    expect(issueOf({ suppliers: rows })).toEqual([
      { path: ["suppliers"], message: "Maksimal 5 supplier per item" },
    ]);
  });
});

const validForm: RmItemFormValues = {
  sku: "A10M-GOR",
  name: "Alkohol 96",
  category: "Botol",
  unit: "Botol",
  status: "ACTIVE",
  description: "",
  min_stock: "",
  is_others: false,
};

function issueOf(values: Partial<RmItemFormValues>) {
  const result = RmItemFormSchema.safeParse({ ...validForm, ...values });
  return result.success ? null : result.error.issues.map((issue) => ({ path: issue.path, message: issue.message }));
}

describe("RmItemFormSchema", () => {
  it("accepts a SKU of exactly 100 characters (AC7)", () => {
    expect(issueOf({ sku: "A".repeat(100) })).toBeNull();
  });

  it("refuses a SKU of 101 characters with a SKU field error (AC7)", () => {
    expect(issueOf({ sku: "A".repeat(101) })).toEqual([
      { path: ["sku"], message: "SKU tidak boleh lebih dari 100 karakter" },
    ]);
  });

  it("refuses a SKU that starts with a formula character with only SKU field errors (AC6)", () => {
    // The shared SKU schema checks the formula before and after the trim, so it may report twice.
    const issues = issueOf({ sku: "=SUM(A1)" });

    expect(issues).toEqual(expect.arrayContaining([
      { path: ["sku"], message: "SKU tidak boleh diawali ', =, +, -, @, tab, atau CR" },
    ]));
    expect(issues?.every((issue) => issue.path[0] === "sku")).toBe(true);
  });

  it("refuses a negative min stock with a min stock field error", () => {
    expect(issueOf({ min_stock: "-1" })).toEqual([
      { path: ["min_stock"], message: "Stok minimum harus angka 0 atau lebih" },
    ]);
  });

  it("refuses a min stock that is not a number", () => {
    expect(issueOf({ min_stock: "abc" })).toEqual([
      { path: ["min_stock"], message: "Stok minimum harus angka 0 atau lebih" },
    ]);
  });
});

describe("toRmItemRequest", () => {
  it("sends an empty min stock as null and keeps the Others flag", () => {
    expect(toRmItemRequest(validForm)).toEqual({
      sku: "A10M-GOR",
      name: "Alkohol 96",
      category: "Botol",
      unit: "Botol",
      status: "ACTIVE",
      description: "",
      min_stock: null,
      is_others: false,
    });
  });

  it("reads a decimal comma in min stock as a number", () => {
    expect(toRmItemRequest({ ...validForm, min_stock: "12,5", is_others: true }).min_stock).toBe(12.5);
  });
});

describe("toRmItemFormValues", () => {
  it("starts a new RM item with blank text and the default status", () => {
    expect(toRmItemFormValues(null)).toEqual({
      sku: "",
      name: "",
      category: "",
      unit: "",
      status: "ACTIVE",
      description: "",
      min_stock: "",
      is_others: false,
    });
  });

  it("reads an existing RM item into text fields", () => {
    const item = itemRow({
      sku: "A10M-GOR",
      type: "RM",
      name: "Alkohol 96",
      unit: "Botol",
      size: null,
      gender: null,
      min_stock: 12.5,
      is_others: true,
      description: null,
    });

    expect(toRmItemFormValues(item)).toEqual({
      sku: "A10M-GOR",
      name: "Alkohol 96",
      category: "Parfum",
      unit: "Botol",
      status: "ACTIVE",
      description: "",
      min_stock: "12.5",
      is_others: true,
    });
  });
});
