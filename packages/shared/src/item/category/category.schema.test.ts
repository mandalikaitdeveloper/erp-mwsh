import { describe, expect, test } from "bun:test";
import { QueryItemCategorySchema, ResponseItemCategorySchema } from "./category.schema.ts";

describe("item category lookup", () => {
  test("defaults and limits", () => {
    expect(QueryItemCategorySchema.parse({})).toMatchObject({ take: 25 });
    expect(QueryItemCategorySchema.parse({ search: " aro ", take: "10" })).toMatchObject({ search: "aro", take: 10 });
    expect(QueryItemCategorySchema.safeParse({ take: "101" }).success).toBe(false);
    expect(QueryItemCategorySchema.safeParse({ take: "0" }).success).toBe(false);
  });
  test("search holds at most 100 characters (S22)", () => {
    expect(QueryItemCategorySchema.safeParse({ search: "a".repeat(100) }).success).toBe(true);
    expect(QueryItemCategorySchema.safeParse({ search: "a".repeat(101) }).success).toBe(false);
  });
  test("response has id, slug, name", () => {
    expect(ResponseItemCategorySchema.safeParse({ id: 1, slug: "aroma", name: "Aroma" }).success).toBe(true);
    expect(ResponseItemCategorySchema.safeParse({ slug: "aroma", name: "Aroma" }).success).toBe(false);
  });
});
