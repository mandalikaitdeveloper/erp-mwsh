import { expect, test } from "bun:test";
import { QueryRMCategorySchema } from "./rm-category.schema.ts";

test("QueryRMCategorySchema bounds the search text at 100 characters", () => {
  expect(QueryRMCategorySchema.parse({ search: "a".repeat(100) }).search).toHaveLength(100);
  expect(() => QueryRMCategorySchema.parse({ search: "a".repeat(101) })).toThrow();
});
