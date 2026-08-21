import { describe, expect, test } from "bun:test";
import {
  RequestFGRecipeSchema,
  ResponseFGRecipeSchema,
  QueryFGRecipeSchema,
  ParamFGRecipeSchema,
} from "./recipe.schema.ts";

describe("RequestFGRecipeSchema", () => {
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

  test("rejects duplicate rm_slug within items", () => {
    const result = RequestFGRecipeSchema.safeParse({
      items: [
        { rm_slug: "rm-a", quantity: 1 },
        { rm_slug: "rm-a", quantity: 2 },
      ],
    });
    expect(result.success).toBe(false);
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
  });

  test("Param rejects empty slug", () => {
    expect(ParamFGRecipeSchema.safeParse({ fg_slug: "" }).success).toBe(false);
  });
});
