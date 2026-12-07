import { describe, expect, it } from "vitest";
import { ApiClientError } from "@/lib/api";
import type { ResponseProductionRecipeDTO } from "@erp/shared/production/recipe/recipe.schema";
import type { FgBuilderFormValues } from "@/features/item/fg/builder/builder.schema";
import {
  EMPTY_RECIPE_VALUES, isRecipeChanged, isRecipeFieldPath, newRecipeItemCount, recipeRefusal, skuTakenIssues,
  toFgBuilderRecipeBody, toRecipeFormValues, toRecipeLineLabels, type FgBuilderRecipeValues,
} from "@/features/item/fg/builder/builder-recipe";

const guid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const FO_ID = guid(4);
const KA_ID = guid(6);

const baseForm: FgBuilderFormValues = {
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

const FO_ROW = { component_item_id: FO_ID, quantity: "10,85", unit_id: null, use_size_calc: false };
const KA_ROW = { component_item_id: KA_ID, quantity: "1", unit_id: 4, use_size_calc: true };
const NEW_ROW = {
  component_item_id: "",
  new_item: { sku: " BTL-NEW ", name: " BOTOL BARU ", category: "Botol", unit: "PCS" },
  quantity: "1",
  unit_id: null,
  use_size_calc: false,
};

function withRecipe(recipe: FgBuilderRecipeValues, overrides: Partial<FgBuilderFormValues> = {}): FgBuilderFormValues {
  return { ...baseForm, ...overrides, recipe };
}

const STORED: ResponseProductionRecipeDTO = {
  item_id: guid(1), sku: "GOR-30", name: "GORGEOUS TUBEROSE 30ML", unit: "PCS", status: "ACTIVE",
  description: "Parfum", line_count: 2, updated_by: "Mikael", updated_at: new Date("2026-11-20T03:00:00.000Z"), version: 3,
  lines: [
    {
      component_item_id: FO_ID, component_sku: "FO-AAA", component_name: "FRAGRANCE OIL AAA", component_unit: "ML",
      component_type: "RM", quantity: 10.85, use_size_calc: false, valid: true, invalid_reason: null,
    },
    {
      component_item_id: KA_ID, component_sku: "KA-0.6MM", component_name: "KERTAS ABSORB 0.6MM", component_unit: "KG",
      component_type: "RM", quantity: 1, use_size_calc: true, valid: true, invalid_reason: null, unit_id: 4, unit: "PCS KTP",
      quantity_in_item_unit: "0.001437",
    },
  ],
};

describe("toRecipeFormValues", () => {
  it("loads the description and the lines as form text with their unit (BR50, BR37)", () => {
    expect(toRecipeFormValues(STORED)).toEqual({
      description: "Parfum",
      items: [
        { component_item_id: FO_ID, quantity: "10.85", unit_id: null, use_size_calc: false },
        { component_item_id: KA_ID, quantity: "1", unit_id: 4, use_size_calc: true },
      ],
    });
  });

  it("loads a null description as an empty field and an empty recipe as no line", () => {
    expect(toRecipeFormValues({ ...STORED, description: null, lines: [], line_count: 0 })).toEqual(EMPTY_RECIPE_VALUES);
  });
});

describe("isRecipeChanged (N5 dirty rule)", () => {
  const loaded = toRecipeFormValues(STORED);

  it("is false for the loaded values", () => {
    expect(isRecipeChanged(toRecipeFormValues(STORED), loaded)).toBe(false);
  });

  it.each([
    ["the description", { ...loaded, description: "Parfum baru" }],
    ["a quantity", { ...loaded, items: [{ ...FO_ROW, quantity: "11" }, KA_ROW] }],
    ["a unit", { ...loaded, items: [FO_ROW, { ...KA_ROW, unit_id: null }] }],
    ["the Size-Calc flag", { ...loaded, items: [{ ...FO_ROW, use_size_calc: true }, KA_ROW] }],
    ["the line order", { ...loaded, items: [KA_ROW, FO_ROW] }],
    ["a removed line", { ...loaded, items: [FO_ROW] }],
    ["an added new RM row", { ...loaded, items: [...loaded.items, NEW_ROW] }],
  ])("is true after a change of %s", (_name, current) => {
    expect(isRecipeChanged(current, loaded)).toBe(true);
  });

  it("ignores spaces around the description and treats a missing recipe as the loaded empty one", () => {
    expect(isRecipeChanged({ ...loaded, description: " Parfum " }, loaded)).toBe(false);
    expect(isRecipeChanged(undefined, EMPTY_RECIPE_VALUES)).toBe(false);
  });
});

describe("toFgBuilderRecipeBody (BR50, BR51, BR55)", () => {
  const create = { canWrite: true, edit: false, loaded: null };
  const loaded = toRecipeFormValues(STORED);
  const edit = { canWrite: true, edit: true, loaded };

  it("sends no recipe for an empty create step, also with a description (BR50)", () => {
    expect(toFgBuilderRecipeBody(withRecipe(EMPTY_RECIPE_VALUES), create)).toBeUndefined();
    expect(toFgBuilderRecipeBody(withRecipe({ description: "Catatan", items: [] }), create)).toBeUndefined();
    expect(toFgBuilderRecipeBody(baseForm, create)).toBeUndefined();
  });

  it("sends no recipe for an unchanged edit step (AC45, BR50)", () => {
    expect(toFgBuilderRecipeBody(withRecipe(toRecipeFormValues(STORED)), edit)).toBeUndefined();
  });

  it("sends the full set after a change in edit (AC45, BR9)", () => {
    const changed = withRecipe({ description: "Parfum baru", items: [{ ...FO_ROW, quantity: "11" }, KA_ROW] });

    expect(toFgBuilderRecipeBody(changed, edit)).toStrictEqual({
      description: "Parfum baru",
      items: [
        { component_item_id: FO_ID, quantity: 11, unit_id: null, use_size_calc: false },
        { component_item_id: KA_ID, quantity: 1, unit_id: 4, use_size_calc: true },
      ],
    });
  });

  it("sends a decimal comma as a number and a blank description as null", () => {
    expect(toFgBuilderRecipeBody(withRecipe({ description: "  ", items: [FO_ROW] }), create)).toStrictEqual({
      description: null,
      items: [{ component_item_id: FO_ID, quantity: 10.85, unit_id: null, use_size_calc: false }],
    });
  });

  it("sends a new RM line with its four trimmed fields and no unit_id or component_item_id (BR51, AC113)", () => {
    const body = toFgBuilderRecipeBody(withRecipe({ description: "", items: [NEW_ROW, FO_ROW] }), create);

    expect(body).toStrictEqual({
      description: null,
      items: [
        { new_item: { sku: "BTL-NEW", name: "BOTOL BARU", category: "Botol", unit: "PCS" }, quantity: 1, use_size_calc: false },
        { component_item_id: FO_ID, quantity: 10.85, unit_id: null, use_size_calc: false },
      ],
    });
  });

  it("keeps two lines of one component as two lines (AC71, BR35)", () => {
    const body = toFgBuilderRecipeBody(
      withRecipe({ description: "", items: [FO_ROW, { ...FO_ROW, quantity: "0,70", use_size_calc: true }] }),
      create,
    );

    expect(body?.items).toStrictEqual([
      { component_item_id: FO_ID, quantity: 10.85, unit_id: null, use_size_calc: false },
      { component_item_id: FO_ID, quantity: 0.7, unit_id: null, use_size_calc: true },
    ]);
  });

  it("sends no recipe for the status NEW_LAUNCHING, even with lines (BR55)", () => {
    expect(toFgBuilderRecipeBody(withRecipe({ description: "", items: [FO_ROW] }, { status: "NEW_LAUNCHING" }), create)).toBeUndefined();
    expect(toFgBuilderRecipeBody(withRecipe({ description: "x", items: [FO_ROW] }, { status: "NEW_LAUNCHING" }), edit)).toBeUndefined();
  });

  it("sends no recipe without the key production:recipe:write (BR49)", () => {
    expect(toFgBuilderRecipeBody(withRecipe({ description: "", items: [FO_ROW] }), { ...create, canWrite: false })).toBeUndefined();
  });

  it("sends no recipe in edit when the stored recipe did not load (N5)", () => {
    expect(toFgBuilderRecipeBody(withRecipe({ description: "", items: [FO_ROW] }), { canWrite: true, edit: true, loaded: null })).toBeUndefined();
  });

  it("sends a first recipe in edit when the stored recipe was empty", () => {
    const body = toFgBuilderRecipeBody(withRecipe({ description: "", items: [FO_ROW] }), { canWrite: true, edit: true, loaded: EMPTY_RECIPE_VALUES });

    expect(body?.items).toHaveLength(1);
  });

  it("sends no recipe when the editor removed every line: the schema refuses it first (BR50)", () => {
    expect(toFgBuilderRecipeBody(withRecipe({ description: "", items: [] }), edit)).toBeUndefined();
  });
});

describe("newRecipeItemCount", () => {
  it("counts the new RM lines of a body", () => {
    const body = toFgBuilderRecipeBody(withRecipe({ description: "", items: [NEW_ROW, FO_ROW, { ...NEW_ROW, new_item: { ...NEW_ROW.new_item, sku: "BTL-2", name: "BOTOL DUA" } }] }), {
      canWrite: true, edit: false, loaded: null,
    });

    expect(newRecipeItemCount(body)).toBe(2);
    expect(newRecipeItemCount(undefined)).toBe(0);
  });
});

describe("recipeRefusal (AC115, AC116)", () => {
  const refusal = (status: number, code: string, details: unknown, message = "Ditolak") =>
    new ApiClientError(status, message, { code, message, details });

  it("reads the line indexes of INVALID_RECIPE_COMPONENT and INVALID_RECIPE_UNIT", () => {
    expect(recipeRefusal(refusal(400, "INVALID_RECIPE_COMPONENT", { lines: [{ index: 1, reason: "TRASHED" }] }, "Bahan tidak valid"))).toEqual({
      kind: "component", message: "Bahan tidak valid", indexes: [1],
    });
    expect(recipeRefusal(refusal(400, "INVALID_RECIPE_UNIT", { lines: [{ index: 0 }, { index: 2 }] }, "Satuan tidak ada di konversi bahan"))).toEqual({
      kind: "unit", message: "Satuan tidak ada di konversi bahan", indexes: [0, 2],
    });
  });

  it("keeps an empty index list when the details hold none", () => {
    expect(recipeRefusal(refusal(400, "INVALID_RECIPE_COMPONENT", undefined))).toEqual({ kind: "component", message: "Ditolak", indexes: [] });
  });

  it("reads RECIPE_LOOP as a step message with the server chain text", () => {
    expect(recipeRefusal(refusal(400, "RECIPE_LOOP", { chain: ["GOR-30", "KA-1", "GOR-30"] }, "Resep berputar: GOR-30 → KA-1 → GOR-30"))).toEqual({
      kind: "loop", message: "Resep berputar: GOR-30 → KA-1 → GOR-30",
    });
  });

  it("returns null for another error", () => {
    expect(recipeRefusal(refusal(409, "STALE_VERSION", undefined))).toBeNull();
    expect(recipeRefusal(refusal(400, "OTHER", undefined))).toBeNull();
    expect(recipeRefusal(new Error("x"))).toBeNull();
  });
});

describe("skuTakenIssues (AC55)", () => {
  const taken = (details: unknown) => new ApiClientError(409, "SKU sudah dipakai item lain", { code: "SKU_TAKEN", details });

  it("reads one issue per taken SKU with its dotted path, the FG SKU and a new RM row apart", () => {
    expect(skuTakenIssues(taken([
      { code: "custom", path: ["sku"], message: "SKU sudah dipakai item lain" },
      { code: "custom", path: ["recipe", "items", 1, "new_item", "sku"], message: "SKU sudah dipakai item lain" },
    ]))).toEqual([
      { path: "sku", message: "SKU sudah dipakai item lain" },
      { path: "recipe.items.1.new_item.sku", message: "SKU sudah dipakai item lain" },
    ]);
  });

  it("returns an empty list when the body holds no details", () => {
    expect(skuTakenIssues(taken(undefined))).toEqual([]);
    expect(skuTakenIssues(new Error("x"))).toEqual([]);
  });
});

describe("isRecipeFieldPath", () => {
  it.each([["recipe", true], ["recipe.items", true], ["recipe.items.1.new_item.sku", true], ["sku", false], ["recipes", false], ["suppliers.0.recipe", false]])(
    "reads %s as %s",
    (path, expected) => {
      expect(isRecipeFieldPath(path)).toBe(expected);
    },
  );
});

describe("toRecipeLineLabels", () => {
  it("keys a label by component id with the SKU, the type, the item unit, and the unit options (BR43)", () => {
    const options = [{ unit_id: 1, name: "KG", ratio: { n: "1", d: "1" } }];
    const labels = toRecipeLineLabels({
      ...STORED,
      lines: [{ ...(STORED.lines[0] as ResponseProductionRecipeDTO["lines"][number]), unit_options: options }],
    });

    expect(labels).toEqual({
      [FO_ID]: { sku: "FO-AAA", name: "FRAGRANCE OIL AAA", type: "RM", unit: "ML", unitOptions: options, valid: true, invalidReason: null },
    });
  });

  it("keeps an invalid line with its reason and an empty option list for an old response", () => {
    const labels = toRecipeLineLabels({
      ...STORED,
      lines: [{ ...(STORED.lines[0] as ResponseProductionRecipeDTO["lines"][number]), valid: false, invalid_reason: "TRASHED" }],
    });

    expect(labels[FO_ID]).toMatchObject({ valid: false, invalidReason: "TRASHED", unitOptions: [] });
  });
});
