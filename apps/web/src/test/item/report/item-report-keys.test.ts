import { describe, expect, it } from "vitest";
import { fgPrintKeys, itemCsvKeys, rmPrintKeys } from "@/features/item/components/item-report-keys";

// The visible column ids of the item tables, in table order (components/table/columns.tsx).
const FG_ALL = ["sku", "name", "category", "unit", "size", "gender", "others", "forecast_group", "supplier", "plan_purchase", "status", "updated_at", "actions"];
const RM_ALL = ["sku", "name", "category", "unit", "min_stock", "others", "supplier", "status", "updated_at", "actions"];
const SUPPLIER_KEYS = ["supplier_code", "supplier_name", "unit_price", "currency", "min_buy", "lead_time"];

describe("FG print keys (BR5, AC13, AC16)", () => {
  it("AC13 holds no category and no supplier key when Kategori and Supplier are hidden", () => {
    const visible = FG_ALL.filter((id) => id !== "category" && id !== "supplier");

    expect(fgPrintKeys(visible)).toEqual(["sku", "name", "unit", "size", "gender", "is_others", "forecast_group", "plan_purchase", "special_test_required", "status"]);
  });

  it("maps the Supplier column to the six supplier keys, in table order", () => {
    expect(fgPrintKeys(FG_ALL)).toEqual([
      "sku", "name", "category", "unit", "size", "gender", "is_others", "forecast_group", ...SUPPLIER_KEYS, "plan_purchase", "special_test_required", "status",
    ]);
  });

  it("BR4 the special_test_required key follows its host column and has no column of its own", () => {
    expect(fgPrintKeys(["sku", "plan_purchase"])).toEqual(["sku", "plan_purchase", "special_test_required"]);
    expect(fgPrintKeys(["sku", "others"])).toEqual(["sku", "is_others"]);
    expect(rmPrintKeys(["sku", "others"])).toEqual(["sku", "is_others", "special_test_required"]);
    expect(rmPrintKeys(["sku", "status"])).toEqual(["sku", "status"]);
    expect(itemCsvKeys("rm", rmPrintKeys(["others"]))).toEqual(["sku", "name", "category", "unit", "is_others", "special_test_required"]);
  });

  it("AC16 holds no updated_at and no action column", () => {
    expect(fgPrintKeys(FG_ALL)).not.toContain("updated_at");
    expect(fgPrintKeys(FG_ALL.filter((id) => id === "updated_at" || id === "actions"))).toEqual([]);
  });
});

describe("Grup Forecast report key (BR12, BR5)", () => {
  it("maps the FG forecast_group column to the forecast_group key", () => {
    expect(fgPrintKeys(["sku", "forecast_group", "status"])).toEqual(["sku", "forecast_group", "status"]);
  });

  it("sends forecast_group in the FG CSV keys after the required keys", () => {
    expect(itemCsvKeys("fg", fgPrintKeys(["sku", "forecast_group"]))).toEqual([
      "sku", "name", "category", "unit", "size", "gender", "forecast_group",
    ]);
  });

  it("holds no forecast_group key when the column is hidden", () => {
    expect(fgPrintKeys(FG_ALL)).toContain("forecast_group");
    expect(fgPrintKeys(FG_ALL.filter((id) => id !== "forecast_group"))).not.toContain("forecast_group");
  });

  it("gives the RM list no forecast_group key", () => {
    expect(rmPrintKeys(["sku", "forecast_group"])).toEqual(["sku"]);
  });
});

describe("RM print keys (BR5, AC16)", () => {
  it("maps Others to is_others and drops the Diperbarui and action columns", () => {
    expect(rmPrintKeys(RM_ALL)).toEqual([
      "sku", "name", "category", "unit", "min_stock", "is_others", "special_test_required", ...SUPPLIER_KEYS, "status",
    ]);
  });
});

describe("item CSV keys (BR5, AC14, AC15)", () => {
  it("AC14 keeps CATEGORY when Kategori is hidden, and holds no supplier key", () => {
    const visible = FG_ALL.filter((id) => id !== "category" && id !== "supplier");

    expect(itemCsvKeys("fg", fgPrintKeys(visible))).toEqual([
      "sku", "name", "category", "unit", "size", "gender", "is_others", "forecast_group", "plan_purchase", "special_test_required", "status",
    ]);
  });

  it("AC15 places the six supplier keys after the visible columns before them", () => {
    expect(itemCsvKeys("rm", rmPrintKeys(RM_ALL))).toEqual([
      "sku", "name", "category", "unit", "min_stock", "is_others", "special_test_required", ...SUPPLIER_KEYS, "status",
    ]);
  });

  it("holds the required keys of the type when no column is visible", () => {
    expect(itemCsvKeys("rm", [])).toEqual(["sku", "name", "category", "unit"]);
    expect(itemCsvKeys("fg", [])).toEqual(["sku", "name", "category", "unit", "size", "gender"]);
  });

  it("lists a required key once when it is also visible", () => {
    expect(itemCsvKeys("fg", fgPrintKeys(FG_ALL))).toEqual([
      "sku", "name", "category", "unit", "size", "gender", "is_others", "forecast_group", ...SUPPLIER_KEYS, "plan_purchase", "special_test_required", "status",
    ]);
  });
});
