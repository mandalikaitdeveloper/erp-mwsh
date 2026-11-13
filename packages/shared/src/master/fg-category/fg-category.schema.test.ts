import { expect, test } from "bun:test";
import { QueryCategorySchema } from "./fg-category.schema.ts";

test("QueryCategorySchema bounds the search text at 100 characters", () => {
  expect(QueryCategorySchema.parse({ search: "a".repeat(100) }).search).toHaveLength(100);
  expect(() => QueryCategorySchema.parse({ search: "a".repeat(101) })).toThrow();
});
