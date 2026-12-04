import { describe, expect, it } from "vitest";
import { ITEM_PREFERRED_REQUIRED_MESSAGE, type ResponseItemSupplierDTO } from "@erp/shared/item/item-supplier.schema";
import {
  EMPTY_ITEM_SUPPLIER_ROW,
  emptySupplierRow,
  itemSupplierFallbackOptions,
  pickableSupplierOptions,
  pickSupplierForRow,
  removeSupplierRow,
  setPreferredRow,
  startNewSupplierRow,
  toItemSupplierFields,
  toItemSupplierFormRows,
  toItemSupplierRequests,
  type ItemSupplierFormRow,
} from "@/features/item/item-supplier-form";
import type { SupplierOption } from "@/features/suppliers/components/supplier-picker";

const kacaRow: ItemSupplierFormRow = {
  supplier_slug: "pt-kaca-jaya",
  new_supplier: null,
  currency: "IDR",
  unit_price: "2500.5",
  min_buy: "1000",
  lead_time: "14",
  is_preferred: true,
};

const aromaRow: ItemSupplierFormRow = {
  supplier_slug: "aroma-prima",
  new_supplier: null,
  currency: "USD",
  unit_price: "3.25",
  min_buy: "",
  lead_time: "",
  is_preferred: false,
};

const kacaLink: ResponseItemSupplierDTO = {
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
};

const option = (slug: string, currency: SupplierOption["currency"]): SupplierOption => ({
  slug,
  name: slug,
  currency,
  country: "ID",
});

describe("toItemSupplierRequests", () => {
  it("sends an existing supplier by its slug with the row values (AC3)", () => {
    expect(toItemSupplierRequests([kacaRow])).toStrictEqual({
      ok: true,
      body: [
        {
          supplier_slug: "pt-kaca-jaya",
          currency: "IDR",
          unit_price: 2500.5,
          min_buy: 1000,
          lead_time: 14,
          is_preferred: true,
        },
      ],
    });
  });

  it("sends a new supplier inline as the supplier object (AC12)", () => {
    const row: ItemSupplierFormRow = {
      supplier_slug: undefined,
      new_supplier: { name: "CV Botol Baru", country: "Indonesia", source: "LOCAL", currency: "IDR" },
      currency: "IDR",
      unit_price: "1500",
      min_buy: "",
      lead_time: "",
      is_preferred: true,
    };

    expect(toItemSupplierRequests([row])).toStrictEqual({
      ok: true,
      body: [
        {
          supplier: { name: "CV Botol Baru", country: "Indonesia", source: "LOCAL", currency: "IDR" },
          currency: "IDR",
          unit_price: 1500,
          min_buy: null,
          lead_time: null,
          is_preferred: true,
        },
      ],
    });
  });

  it("keeps a price with 4 decimals exactly (BR5)", () => {
    const result = toItemSupplierRequests([{ ...kacaRow, unit_price: "12.3456" }]);

    expect(result).toStrictEqual({
      ok: true,
      body: [expect.objectContaining({ unit_price: 12.3456 })],
    });
  });

  it("refuses a price with 5 decimals with a field error on the price (AC9)", () => {
    expect(toItemSupplierRequests([{ ...kacaRow, unit_price: "12.34567" }])).toStrictEqual({
      ok: false,
      issues: [{ path: "suppliers.0.unit_price", message: "Maksimal 4 angka desimal" }],
    });
  });

  it("refuses a row without currency with a field error on the currency (AC9)", () => {
    expect(toItemSupplierRequests([{ ...kacaRow, currency: "" }])).toStrictEqual({
      ok: false,
      issues: [{ path: "suppliers.0.currency", message: "Mata uang wajib diisi" }],
    });
  });

  it("refuses an MOQ with more than 2 decimals with a field error on the MOQ (BR5)", () => {
    expect(toItemSupplierRequests([{ ...kacaRow, min_buy: "1.234" }])).toStrictEqual({
      ok: false,
      issues: [{ path: "suppliers.0.min_buy", message: "Maksimal 2 angka desimal" }],
    });
  });

  it("refuses a lead time of 0 with a field error on the lead time (AC9)", () => {
    expect(toItemSupplierRequests([{ ...kacaRow, lead_time: "0" }])).toStrictEqual({
      ok: false,
      issues: [{ path: "suppliers.0.lead_time", message: "Lead time harus angka bulat 1 atau lebih." }],
    });
  });

  it("refuses an MOQ above the shared maximum with the shared message (BR5, contract fix 3)", () => {
    expect(toItemSupplierRequests([{ ...kacaRow, min_buy: "1000000001" }])).toStrictEqual({
      ok: false,
      issues: [{ path: "suppliers.0.min_buy", message: "MOQ maksimal 1.000.000.000" }],
    });
  });

  it("refuses a lead time above the shared maximum with the shared message (BR5, contract fix 3)", () => {
    expect(toItemSupplierRequests([{ ...kacaRow, lead_time: "36501" }])).toStrictEqual({
      ok: false,
      issues: [{ path: "suppliers.0.lead_time", message: "Lead time maksimal 36.500 hari" }],
    });
  });

  it("accepts an MOQ and a lead time at the shared maximums", () => {
    expect(toItemSupplierRequests([{ ...kacaRow, min_buy: "1000000000", lead_time: "36500" }])).toStrictEqual({
      ok: true,
      body: [expect.objectContaining({ min_buy: 1000000000, lead_time: 36500 })],
    });
  });

  it("refuses a sixth row with the item limit message (AC6)", () => {
    const rows = Array.from({ length: 6 }, (_, index) => ({ ...aromaRow, supplier_slug: `supplier-${index}`, is_preferred: index === 0 }));

    expect(toItemSupplierRequests(rows)).toStrictEqual({
      ok: false,
      issues: [{ path: "suppliers", message: "Maksimal 5 supplier per item" }],
    });
  });

  it("refuses two preferred rows with the preferred message (AC7)", () => {
    expect(toItemSupplierRequests([kacaRow, { ...aromaRow, is_preferred: true }])).toStrictEqual({
      ok: false,
      issues: [{ path: "suppliers", message: "Hanya satu supplier yang boleh preferred" }],
    });
  });

  it("refuses one row and two rows without a Utama row with the server message (AC16)", () => {
    expect(toItemSupplierRequests([{ ...aromaRow, is_preferred: false }])).toStrictEqual({
      ok: false,
      issues: [{ path: "suppliers", message: ITEM_PREFERRED_REQUIRED_MESSAGE }],
    });
    expect(toItemSupplierRequests([{ ...kacaRow, is_preferred: false }, aromaRow])).toStrictEqual({
      ok: false,
      issues: [{ path: "suppliers", message: ITEM_PREFERRED_REQUIRED_MESSAGE }],
    });
  });

  it("refuses one supplier on two rows with a field error on the second row (AC8)", () => {
    expect(toItemSupplierRequests([kacaRow, { ...kacaRow, is_preferred: false }])).toStrictEqual({
      ok: false,
      issues: [{ path: "suppliers.1.supplier_slug", message: "Supplier sudah dipilih di baris lain" }],
    });
  });

  it("converts an empty row list to an empty body", () => {
    expect(toItemSupplierRequests([])).toStrictEqual({ ok: true, body: [] });
  });
});

describe("toItemSupplierFields", () => {
  it("sends the setting off with an empty row list after Matikan (BR6, AC11)", () => {
    expect(toItemSupplierFields({ plan_purchase: false, suppliers: [] }, true)).toStrictEqual({
      ok: true,
      body: { plan_purchase: false, suppliers: [] },
    });
  });

  it("omits suppliers when the section is read-only, and keeps the other fields (BR8)", () => {
    expect(toItemSupplierFields({ plan_purchase: true, suppliers: [kacaRow] }, false)).toStrictEqual({
      ok: true,
      body: { plan_purchase: true },
    });
  });

  it("omits suppliers when the form does not hold them", () => {
    expect(toItemSupplierFields({ suppliers: undefined }, true)).toStrictEqual({ ok: true, body: {} });
  });

  it("sends rows with the setting off, so the server refuses them (BR6, AC4)", () => {
    expect(toItemSupplierFields({ plan_purchase: false, suppliers: [kacaRow] }, true)).toStrictEqual({
      ok: true,
      body: {
        plan_purchase: false,
        suppliers: [
          { supplier_slug: "pt-kaca-jaya", currency: "IDR", unit_price: 2500.5, min_buy: 1000, lead_time: 14, is_preferred: true },
        ],
      },
    });
  });
});

describe("toItemSupplierFormRows", () => {
  it("loads a stored link into a text row, with empty text for a missing MOQ or lead time", () => {
    expect(toItemSupplierFormRows([kacaLink, { ...kacaLink, supplier_slug: "aroma-prima", min_buy: null, lead_time: null }])).toStrictEqual([
      { supplier_slug: "pt-kaca-jaya", new_supplier: null, currency: "IDR", unit_price: "2500.5", min_buy: "1000", lead_time: "14", is_preferred: true },
      { supplier_slug: "aroma-prima", new_supplier: null, currency: "IDR", unit_price: "2500.5", min_buy: "", lead_time: "", is_preferred: true },
    ]);
  });

  it("loads no rows when the item has no suppliers field", () => {
    expect(toItemSupplierFormRows(undefined)).toStrictEqual([]);
  });

  it("sends the same values that the stored link holds (round trip)", () => {
    expect(toItemSupplierRequests(toItemSupplierFormRows([kacaLink]))).toStrictEqual({
      ok: true,
      body: [{ supplier_slug: "pt-kaca-jaya", currency: "IDR", unit_price: 2500.5, min_buy: 1000, lead_time: 14, is_preferred: true }],
    });
  });
});

describe("startNewSupplierRow", () => {
  it("opens an inline supplier with the shared defaults and drops the picked supplier (BR7)", () => {
    expect(startNewSupplierRow({ ...kacaRow, currency: "" })).toStrictEqual({
      ...kacaRow,
      supplier_slug: undefined,
      currency: "IDR",
      new_supplier: { name: "", country: "", source: "LOCAL", currency: "IDR" },
    });
  });

  it("replaces a picked USD supplier and sets the row currency to the inline default IDR (BR11, ui.md)", () => {
    expect(startNewSupplierRow(aromaRow)).toStrictEqual({
      ...aromaRow,
      supplier_slug: undefined,
      currency: "IDR",
      new_supplier: { name: "", country: "", source: "LOCAL", currency: "IDR" },
    });
  });

  it("keeps the inline supplier and its currency when the row opens it again", () => {
    const inline = { name: "CV Baru", country: "Indonesia", source: "LOCAL" as const, currency: "EUR" as const };
    expect(startNewSupplierRow({ ...aromaRow, supplier_slug: undefined, new_supplier: inline, currency: "EUR" })).toStrictEqual({
      ...aromaRow,
      supplier_slug: undefined,
      currency: "EUR",
      new_supplier: inline,
    });
  });
});

describe("setPreferredRow", () => {
  it("turns Utama on for one row and off for every other row (BR4)", () => {
    const rows = [kacaRow, aromaRow, { ...aromaRow, supplier_slug: "third", is_preferred: false }];

    expect(setPreferredRow(rows, 1, true).map((row) => row.is_preferred)).toStrictEqual([false, true, false]);
  });

  it("ignores Utama off on the Utama row, so one row stays preferred (BR9, N12)", () => {
    const rows = [kacaRow, aromaRow];

    expect(setPreferredRow(rows, 0, false).map((row) => row.is_preferred)).toStrictEqual([true, false]);
  });
});

describe("emptySupplierRow", () => {
  it("marks the first added row as Utama (AC17, BR9)", () => {
    expect(emptySupplierRow(0)).toStrictEqual({ ...EMPTY_ITEM_SUPPLIER_ROW, is_preferred: true });
  });

  it("adds a later row with Utama off (AC17)", () => {
    expect(emptySupplierRow(1)).toStrictEqual(EMPTY_ITEM_SUPPLIER_ROW);
  });
});

describe("removeSupplierRow", () => {
  it("marks the first remaining row as Utama when the Utama row is removed (AC17, BR9)", () => {
    const third = { ...aromaRow, supplier_slug: "third", is_preferred: false };
    const rows = [{ ...aromaRow, is_preferred: false }, kacaRow, third];

    expect(removeSupplierRow(rows, 1).map((row) => [row.supplier_slug, row.is_preferred])).toStrictEqual([
      ["aroma-prima", true],
      ["third", false],
    ]);
  });

  it("keeps the Utama row when another row is removed (AC17)", () => {
    expect(removeSupplierRow([kacaRow, aromaRow], 1).map((row) => row.is_preferred)).toStrictEqual([true]);
  });
});

describe("pickableSupplierOptions", () => {
  it("hides a supplier that another row holds, and keeps the row's own supplier (BR4)", () => {
    const options = [option("pt-kaca-jaya", "IDR"), option("aroma-prima", "USD")];
    const rows = [kacaRow, { ...aromaRow, supplier_slug: undefined, new_supplier: null }];

    expect(pickableSupplierOptions(options, rows, 1).map((item) => item.slug)).toStrictEqual(["aroma-prima"]);
    expect(pickableSupplierOptions(options, rows, 0).map((item) => item.slug)).toStrictEqual(["pt-kaca-jaya", "aroma-prima"]);
  });
});

describe("pickSupplierForRow", () => {
  it("takes the currency of the picked supplier as the row currency (BR11)", () => {
    const row: ItemSupplierFormRow = { ...kacaRow, supplier_slug: undefined, currency: "" };

    expect(pickSupplierForRow(row, option("aroma-prima", "USD"))).toStrictEqual({
      ...row,
      supplier_slug: "aroma-prima",
      currency: "USD",
    });
  });

  it("keeps the row currency when the same supplier is picked again (BR3)", () => {
    const row: ItemSupplierFormRow = { ...kacaRow, currency: "CNY" };

    expect(pickSupplierForRow(row, option("pt-kaca-jaya", "IDR"))).toStrictEqual(row);
  });
});

describe("itemSupplierFallbackOptions", () => {
  it("maps stored links to the supplier options the picker shows", () => {
    expect(itemSupplierFallbackOptions([kacaLink])).toStrictEqual([
      { slug: "pt-kaca-jaya", name: "PT Kaca Jaya", currency: "IDR", country: "Indonesia" },
    ]);
  });
});
