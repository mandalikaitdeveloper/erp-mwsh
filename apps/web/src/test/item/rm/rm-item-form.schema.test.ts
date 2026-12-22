import { describe, expect, it } from "vitest";
import { ITEM_PREFERRED_REQUIRED_MESSAGE } from "@erp/shared/item/item-supplier.schema";
import {
  RmItemFormSchema, toRmItemFormValues, toRmItemRequest, toRmItemUpdateRequest, type RmItemFormValues,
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
    const rows = Array.from({ length: 6 }, (_, index) => ({ ...kacaRow, supplier_slug: `supplier-${index}`, is_preferred: index === 0 }));

    expect(issueOf({ suppliers: rows })).toEqual([
      { path: ["suppliers"], message: "Maksimal 5 supplier per item" },
    ]);
  });

  it("refuses supplier rows without a Utama row with the server message (AC16)", () => {
    expect(issueOf({ suppliers: [{ ...kacaRow, is_preferred: false }] })).toEqual([
      { path: ["suppliers"], message: ITEM_PREFERRED_REQUIRED_MESSAGE },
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
  special_test_required: false,
  suppliers: [],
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
    expect(toRmItemRequest({ ...validForm, unit_conversion_id: 8 }, true).unit_conversion_id).toBe(8);
    expect(toRmItemRequest(validForm, true).unit_conversion_id).toBeNull();
    expect(toRmItemRequest(validForm, true)).toStrictEqual({
      sku: "A10M-GOR",
      name: "Alkohol 96",
      category: "Botol",
      unit: "Botol",
      unit_conversion_id: null,
      status: "ACTIVE",
      description: "",
      min_stock: null,
      is_others: false,
      special_test_required: false,
      suppliers: [],
    });
  });

  it("sends the Wajib uji khusus flag as set in the form (AC1)", () => {
    expect(toRmItemRequest({ ...validForm, special_test_required: true }, true).special_test_required).toBe(true);
    expect(toRmItemUpdateRequest({ ...validForm, special_test_required: true }, 2, true).special_test_required).toBe(true);
  });

  it("reads a decimal comma in min stock as a number", () => {
    expect(toRmItemRequest({ ...validForm, min_stock: "12,5", is_others: true }, true).min_stock).toBe(12.5);
  });

  it("sends the supplier rows as request rows (AC3)", () => {
    expect(toRmItemRequest({ ...validForm, suppliers: [kacaRow] }, true).suppliers).toStrictEqual([{
      supplier_slug: "pt-kaca-jaya",
      currency: "IDR",
      unit_price: 2500.5,
      min_buy: 1000,
      lead_time: 14,
      is_preferred: true,
    }]);
  });
});

describe("toRmItemUpdateRequest supplier rows (BR8, AC3)", () => {
  it("sends the version and an empty row list after the last row is removed", () => {
    expect(toRmItemUpdateRequest({ ...validForm, suppliers: [] }, 3, true)).toStrictEqual({
      name: "Alkohol 96",
      category: "Botol",
      unit: "Botol",
      unit_conversion_id: null,
      status: "ACTIVE",
      description: "",
      min_stock: null,
      is_others: false,
      special_test_required: false,
      suppliers: [],
      version: 3,
    });
  });

  it("omits suppliers on a read-only section, so the stored rows stay (BR8)", () => {
    const body = toRmItemUpdateRequest({ ...validForm, suppliers: [kacaRow] }, 3, false);

    expect(body).not.toHaveProperty("suppliers");
    expect(body.version).toBe(3);
  });
});

describe("toRmItemFormValues", () => {
  it("starts a new RM item with blank text, the default status, and no rows", () => {
    expect(toRmItemFormValues(null)).toEqual({
      sku: "",
      name: "",
      category: "",
      unit: "",
      unit_conversion_id: null,
      status: "ACTIVE",
      description: "",
      min_stock: "",
      is_others: false,
      special_test_required: false,
      suppliers: [],
    });
  });

  it("loads the stored Wajib uji khusus flag, and off when the response has none (AC1)", () => {
    expect(toRmItemFormValues(itemRow({ type: "RM", special_test_required: true })).special_test_required).toBe(true);
    expect(toRmItemFormValues(itemRow({ type: "RM" })).special_test_required).toBe(false);
  });

  it("loads the stored supplier rows as form rows", () => {
    const item = itemRow({
      type: "RM",
      suppliers: [{
        supplier_slug: "pt-kaca-jaya",
        supplier_name: "PT Kaca Jaya",
        supplier_country: "Indonesia",
        supplier_source: "LOCAL",
        supplier_currency: "IDR",
        currency: "IDR",
        unit_price: 2500.5,
        min_buy: 1000,
        lead_time: 14,
        is_preferred: true,
      }],
    });

    expect(toRmItemFormValues(item).suppliers).toStrictEqual([kacaRow]);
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
      unit_conversion_id: null,
      status: "ACTIVE",
      description: "",
      min_stock: "12.5",
      is_others: true,
      special_test_required: false,
      suppliers: [],
    });
  });
});

it("preserves or clears the conversion ID on edit", () => {
  expect(toRmItemUpdateRequest({ ...validForm, unit_conversion_id: 8 }, 3, true).unit_conversion_id).toBe(8);
  expect(toRmItemUpdateRequest({ ...validForm, unit_conversion_id: null }, 3, true).unit_conversion_id).toBeNull();
});

it("loads a saved conversion ID and defaults an absent conversion to null", () => {
  expect(toRmItemFormValues(itemRow({ unit_conversion: { id: 8, name: "Absorb 0.6MM" } })).unit_conversion_id).toBe(8);
  expect(toRmItemFormValues(itemRow()).unit_conversion_id).toBeNull();
});
