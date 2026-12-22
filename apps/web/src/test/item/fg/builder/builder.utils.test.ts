import { describe, expect, it } from "vitest";
import { ResponseItemSchema, type ResponseItemDTO } from "@erp/shared/item/item.schema";
import type { FgBuilderFormValues } from "@/features/item/fg/builder/builder.schema";
import {
  FG_BUILDER_STEPS, FG_BUILDER_STEP_FIELDS, builderStepsFor, stepForError, toFgBuilderFormValues, toFgBuilderRequest,
  toFgBuilderUpdateRequest,
} from "@/features/item/fg/builder/builder.utils";
import { GOR_ID, itemRow } from "../../fixtures";

const createForm: FgBuilderFormValues = {
  sku: "GOR-30",
  name: "GORGEOUS TUBEROSE 30ML",
  category: "Parfum",
  unit: "PCS",
  status: "ACTIVE",
  description: "",
  size: "30",
  gender: "WOMEN",
  is_others: false,
};

const savedItem: ResponseItemDTO = itemRow({ id: GOR_ID, size: 30, gender: "WOMEN", version: 3 });

const purchaseRow = {
  supplier_slug: "pt-kaca-jaya",
  new_supplier: null,
  currency: "IDR" as const,
  unit_price: "85000",
  min_buy: "",
  lead_time: "14",
  is_preferred: true,
};

const purchaseBody = {
  supplier_slug: "pt-kaca-jaya",
  currency: "IDR",
  unit_price: 85000,
  min_buy: null,
  lead_time: 14,
  is_preferred: true,
};

describe("toFgBuilderRequest (create)", () => {
  it("converts the form strings to the create body with a numeric size (AC1)", () => {
    expect(toFgBuilderRequest({ ...createForm, unit_conversion_id: 8 }, true).unit_conversion_id).toBe(8);
    expect(toFgBuilderRequest(createForm, true).unit_conversion_id).toBeNull();
    expect(toFgBuilderRequest(createForm, true)).toEqual({
      sku: "GOR-30",
      name: "GORGEOUS TUBEROSE 30ML",
      category: "Parfum",
      unit: "PCS",
      unit_conversion_id: null,
      status: "ACTIVE",
      description: "",
      size: 30,
      gender: "WOMEN",
      is_others: false,
      special_test_required: false,
    });
  });

  it("sends Wajib uji khusus as chosen while Rencanakan Pembelian is on (AC2)", () => {
    const on = { ...createForm, plan_purchase: true, special_test_required: true, suppliers: [purchaseRow] };

    expect(toFgBuilderRequest(on, true).special_test_required).toBe(true);
    expect(toFgBuilderUpdateRequest(on, 3, true).special_test_required).toBe(true);
  });

  it("sends Wajib uji khusus false while Rencanakan Pembelian is off or unset (BR2, AC3)", () => {
    const ticked = { ...createForm, special_test_required: true };

    expect(toFgBuilderRequest({ ...ticked, plan_purchase: false }, true).special_test_required).toBe(false);
    expect(toFgBuilderRequest(ticked, true).special_test_required).toBe(false);
    expect(toFgBuilderUpdateRequest({ ...ticked, plan_purchase: false, suppliers: [] }, 3, true).special_test_required).toBe(false);
  });

  it("keeps the Others flag as chosen (AC2a)", () => {
    expect(toFgBuilderRequest({ ...createForm, is_others: true }, true).is_others).toBe(true);
  });

  it("sends the setting and the supplier rows of the step Pembelian (AC5)", () => {
    expect(toFgBuilderRequest({ ...createForm, plan_purchase: true, suppliers: [purchaseRow] }, true)).toStrictEqual({
      sku: "GOR-30",
      name: "GORGEOUS TUBEROSE 30ML",
      category: "Parfum",
      unit: "PCS",
      unit_conversion_id: null,
      status: "ACTIVE",
      description: "",
      size: 30,
      gender: "WOMEN",
      is_others: false,
      special_test_required: false,
      plan_purchase: true,
      suppliers: [purchaseBody],
    });
  });
});

describe("toFgBuilderUpdateRequest (edit)", () => {
  it("sends the version and no SKU (BR20, AC22)", () => {
    const body = toFgBuilderUpdateRequest(createForm, 3, true);

    expect(body).not.toHaveProperty("sku");
    expect(body).toEqual({
      name: "GORGEOUS TUBEROSE 30ML",
      category: "Parfum",
      unit: "PCS",
      unit_conversion_id: null,
      status: "ACTIVE",
      description: "",
      size: 30,
      gender: "WOMEN",
      is_others: false,
      special_test_required: false,
      version: 3,
    });
  });
});

describe("toFgBuilderFormValues", () => {
  it("starts a new item with no unit, category, size, or gender (BR21)", () => {
    expect(toFgBuilderFormValues(null)).toEqual({
      sku: "",
      name: "",
      category: "",
      unit: "",
      unit_conversion_id: null,
      status: "ACTIVE",
      description: "",
      size: "",
      gender: undefined,
      is_others: false,
      plan_purchase: false,
      special_test_required: false,
      suppliers: [],
    });
  });

  it("loads a saved FG item into the form strings", () => {
    expect(toFgBuilderFormValues(savedItem)).toEqual({
      sku: "GOR-30",
      name: "GORGEOUS TUBEROSE 30ML",
      category: "Parfum",
      unit: "PCS",
      unit_conversion_id: null,
      status: "ACTIVE",
      description: "",
      size: "30",
      gender: "WOMEN",
      is_others: false,
      plan_purchase: false,
      special_test_required: false,
      suppliers: [],
    });
  });

  it("loads the stored Wajib uji khusus flag of a purchasable FG item (AC2)", () => {
    expect(toFgBuilderFormValues({ ...savedItem, plan_purchase: true, special_test_required: true }).special_test_required).toBe(true);
  });

  it("loads the setting and the readable supplier rows of a saved FG item (AC5)", () => {
    const item = itemRow({
      plan_purchase: true,
      suppliers: [{
        supplier_slug: "pt-kaca-jaya",
        supplier_name: "PT Kaca Jaya",
        supplier_country: "Indonesia",
        supplier_source: "LOCAL",
        supplier_currency: "IDR",
        currency: "IDR",
        unit_price: 85000,
        min_buy: null,
        lead_time: 14,
        is_preferred: true,
      }],
    });

    expect(toFgBuilderFormValues(item)).toMatchObject({
      plan_purchase: true,
      suppliers: [{
        supplier_slug: "pt-kaca-jaya",
        new_supplier: null,
        currency: "IDR",
        unit_price: "85000",
        min_buy: "",
        lead_time: "14",
        is_preferred: true,
      }],
    });
  });

  it("loads a null description as an empty field and a null size as no value", () => {
    const item = ResponseItemSchema.parse({ ...savedItem, description: null, size: null });

    expect(toFgBuilderFormValues(item)).toMatchObject({ description: "", size: "" });
  });
});

describe("toFgBuilderUpdateRequest purchase data (BR6, BR8)", () => {
  it("sends the setting off with an empty list after Matikan (BR6, AC11)", () => {
    expect(toFgBuilderUpdateRequest({ ...createForm, plan_purchase: false, suppliers: [] }, 3, true)).toStrictEqual({
      name: "GORGEOUS TUBEROSE 30ML",
      category: "Parfum",
      unit: "PCS",
      unit_conversion_id: null,
      status: "ACTIVE",
      description: "",
      size: 30,
      gender: "WOMEN",
      is_others: false,
      special_test_required: false,
      plan_purchase: false,
      suppliers: [],
      version: 3,
    });
  });

  it("omits suppliers on a read-only section and keeps the setting (BR8)", () => {
    expect(toFgBuilderUpdateRequest({ ...createForm, plan_purchase: true, suppliers: [purchaseRow] }, 3, false)).toStrictEqual({
      name: "GORGEOUS TUBEROSE 30ML",
      category: "Parfum",
      unit: "PCS",
      unit_conversion_id: null,
      status: "ACTIVE",
      description: "",
      size: 30,
      gender: "WOMEN",
      is_others: false,
      special_test_required: false,
      plan_purchase: true,
      version: 3,
    });
  });
});

describe("stepForError", () => {
  it.each([
    ["sku", "identitas"],
    ["name", "identitas"],
    ["category", "identitas"],
    ["unit", "identitas"],
    ["unit_conversion_id", "identitas"],
    ["size", "detail"],
    ["gender", "detail"],
    ["is_others", "detail"],
    ["status", "detail"],
    ["description", "detail"],
    ["plan_purchase", "pembelian"],
    ["suppliers", "pembelian"],
    ["suppliers.0.unit_price", "pembelian"],
    ["recipe", "resep"],
    ["recipe.description", "resep"],
    ["recipe.items", "resep"],
    ["recipe.items.0.quantity", "resep"],
    ["recipe.items.2.new_item.sku", "resep"],
    ["unexpected", "identitas"],
  ])("routes a %s error to step %s", (path, step) => {
    expect(stepForError(path)).toBe(step);
  });
});

// F2 BR49: the step "Resep" follows Detail and shows only with production:recipe:write.
describe("the builder steps (BR49, AC108)", () => {
  it("lists Identitas, Detail, Forecast, Resep, Pembelian, Tinjau in that order (BR12: Forecast follows Detail)", () => {
    expect(FG_BUILDER_STEPS).toEqual(["identitas", "detail", "forecast", "resep", "pembelian", "tinjau"]);
  });

  it("drops the step Resep without the recipe key", () => {
    expect(builderStepsFor(true)).toEqual(["identitas", "detail", "resep", "pembelian", "tinjau"]);
    expect(builderStepsFor(false)).toEqual(["identitas", "detail", "pembelian", "tinjau"]);
  });

  it("validates the recipe on the step Resep and nothing on Tinjau", () => {
    expect(FG_BUILDER_STEP_FIELDS.resep).toEqual(["recipe"]);
    expect(FG_BUILDER_STEP_FIELDS.tinjau).toEqual([]);
  });
});

describe("the recipe in the builder bodies (BR50, BR51)", () => {
  const recipe = {
    description: null,
    items: [{ new_item: { sku: "BTL-NEW", name: "BOTOL BARU", category: "Botol", unit: "PCS" }, quantity: 1, use_size_calc: false }],
  };

  it("adds the recipe to the create body only when one is given", () => {
    expect(toFgBuilderRequest(createForm, true)).not.toHaveProperty("recipe");
    expect(toFgBuilderRequest(createForm, true, undefined)).not.toHaveProperty("recipe");
    expect(toFgBuilderRequest(createForm, true, recipe).recipe).toStrictEqual(recipe);
  });

  it("adds the recipe to the edit body beside the version and keeps the SKU out (BR20, AC45)", () => {
    const body = toFgBuilderUpdateRequest(createForm, 3, true, recipe);

    expect(body).not.toHaveProperty("sku");
    expect(body.recipe).toStrictEqual(recipe);
    expect(body.version).toBe(3);
    expect(toFgBuilderUpdateRequest(createForm, 3, true)).not.toHaveProperty("recipe");
  });
});

it("preserves or clears the conversion ID on edit", () => {
  expect(toFgBuilderUpdateRequest({ ...createForm, unit_conversion_id: 8 }, 3, true).unit_conversion_id).toBe(8);
  expect(toFgBuilderUpdateRequest({ ...createForm, unit_conversion_id: null }, 3, true).unit_conversion_id).toBeNull();
});

it("loads a saved conversion ID and defaults an absent conversion to null", () => {
  expect(toFgBuilderFormValues(itemRow({ unit_conversion: { id: 8, name: "Absorb 0.6MM" } })).unit_conversion_id).toBe(8);
  expect(toFgBuilderFormValues(itemRow()).unit_conversion_id).toBeNull();
});

it("validates conversion on the Identitas step", async () => {
  const { FG_BUILDER_STEP_FIELDS } = await import("@/features/item/fg/builder/builder.utils");
  expect(FG_BUILDER_STEP_FIELDS.identitas).toContain("unit_conversion_id");
});
