import { describe, expect, test } from "bun:test";
import {
  RequestFGRecipeSchema,
  ResponseFGRecipeSchema,
  QueryFGRecipeSchema,
  ParamFGRecipeSchema,
  ResponseFGRecipeMaterialOptionSchema,
  ResponseFGRecipeReportSchema,
} from "./recipe.schema.ts";

describe("RequestFGRecipeSchema", () => {
  test("rejects quantities that cannot be stored in Decimal(18,6)", () => {
    for (const quantity of [0.0000001, 1.2345678, 1_000_000_000_000]) {
      expect(RequestFGRecipeSchema.safeParse({ items: [{ rm_slug: "rm-a", quantity }] }).success).toBe(false);
    }
  });

  test("accepts representable small, fractional and large quantities", () => {
    for (const quantity of [0.000001, 1.234567, 999_999_999_999.9999]) {
      expect(RequestFGRecipeSchema.safeParse({ items: [{ rm_slug: "rm-a", quantity }] }).success).toBe(true);
    }
  });
  test("accepts a valid single-item payload", () => {
    const result = RequestFGRecipeSchema.safeParse({
      description: "Resep dasar",
      items: [{ rm_slug: "rm-a", quantity: 1.5 }],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.items[0]?.use_size_calc).toBe(false);
    }
  });

  test("rejects empty items array", () => {
    const result = RequestFGRecipeSchema.safeParse({ items: [] });
    expect(result.success).toBe(false);
  });

  test("accepts repeated material rows and preserves their quantities and modes", () => {
    const items = [
      { rm_slug: "ALCOHOL", quantity: 1, use_size_calc: true },
      { rm_slug: "ALCOHOL", quantity: 1, use_size_calc: false },
      { rm_slug: "ALCOHOL", quantity: 5, use_size_calc: false },
    ];
    const result = RequestFGRecipeSchema.safeParse({ items });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.items).toEqual(items);
  });

  test("accepts fully identical material rows", () => {
    const item = { rm_slug: "ALCOHOL", quantity: 1, use_size_calc: false };
    expect(RequestFGRecipeSchema.safeParse({ items: [item, item] }).success).toBe(true);
  });

  test("rejects non-positive quantity", () => {
    const result = RequestFGRecipeSchema.safeParse({
      items: [{ rm_slug: "rm-a", quantity: 0 }],
    });
    expect(result.success).toBe(false);
  });

  test("rejects a numeric string quantity while query numbers stay convertible", () => {
    expect(RequestFGRecipeSchema.safeParse({
      items: [{ rm_slug: "rm-a", quantity: "1.5" }],
    }).success).toBe(false);
    expect(QueryFGRecipeSchema.parse({ page: "2", take: "10" })).toMatchObject({
      page: 2,
      take: 10,
    });
  });
});

describe("ResponseFGRecipeMaterialOptionSchema", () => {
  test("returns only material selector fields", () => {
    expect(ResponseFGRecipeMaterialOptionSchema.parse({
      slug: "rm-a", name: "RM A", barcode: null, suppliers: [{ unit_price: 100 }],
    })).toEqual({ slug: "rm-a", name: "RM A", barcode: null });
  });
});

describe("ResponseFGRecipeSchema", () => {
  test("parses a full detail payload", () => {
    const result = ResponseFGRecipeSchema.safeParse({
      fg_slug: "fg-a",
      fg_code: "FG-A",
      fg_name: "FG A",
      fg_unit: "PCS",
      description: null,
      items: [{
        rm_slug: "rm-a", rm_name: "RM A", rm_barcode: null, rm_unit: "KG",
        quantity: 1.5, use_size_calc: false,
      }],
      item_count: 1,
      updated_by: "actor@test.local",
      updated_at: new Date().toISOString(),
    });
    expect(result.success).toBe(true);
  });

  test("parses empty-recipe shape (item_count 0)", () => {
    const result = ResponseFGRecipeSchema.safeParse({
      fg_slug: "fg-b", fg_code: "FG-B", fg_name: "FG B", fg_unit: null,
      description: null, items: [], item_count: 0,
      updated_by: null, updated_at: new Date().toISOString(),
    });
    expect(result.success).toBe(true);
  });
});

describe("QueryFGRecipeSchema / ParamFGRecipeSchema", () => {
  test("Query applies defaults", () => {
    const result = QueryFGRecipeSchema.parse({});
    expect(result.page).toBe(1);
    expect(result.take).toBe(25);
    expect(result.sortBy).toBe("updated_at");
    expect(result.sortOrder).toBe("desc");
    expect(result.recipe_state).toBe("all");
  });

  test("Query scopes recipe presence and export excludes pagination", async () => {
    const { QueryFGRecipeExportSchema } = await import("./recipe.schema.ts");
    expect(QueryFGRecipeSchema.parse({ recipe_state: "without_recipe" }).recipe_state).toBe("without_recipe");
    expect(QueryFGRecipeExportSchema.parse({ recipe_state: "with_recipe", page: "4" })).toEqual({
      recipe_state: "with_recipe", sortBy: "updated_at", sortOrder: "desc",
    });
    expect(QueryFGRecipeExportSchema.safeParse({ recipe_state: "all" }).success).toBe(false);
  });

  test("report row keeps nullable cells required for empty-recipe output", () => {
    expect(ResponseFGRecipeReportSchema.safeParse({
      fg_code: "FG-A", fg_name: "FG A", fg_unit: null, description: null,
      rm_barcode: null, rm_name: null, rm_unit: null, quantity: null, use_size_calc: null,
    }).success).toBe(true);
    expect(ResponseFGRecipeReportSchema.safeParse({
      fg_code: "FG-A", fg_name: "FG A", fg_unit: null, description: null,
      rm_barcode: null, rm_name: null, rm_unit: null, quantity: null,
    }).success).toBe(false);
  });

  test("Param rejects empty slug", () => {
    expect(ParamFGRecipeSchema.safeParse({ fg_slug: "" }).success).toBe(false);
  });
});
