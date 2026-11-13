import { expect, test } from "bun:test";
import {
  QueryUnitSchema,
  RequestUnitSchema,
  RequestUnitParamSchema,
  RequestUnitBulkDeleteSchema,
} from "./unit.schema.ts";

test("RequestUnitSchema accepts a trimmed name without a client slug", () => {
  expect(RequestUnitSchema.parse({ name: " Kilogram " })).toEqual({ name: "Kilogram" });
});

test("RequestUnitSchema rejects an empty name", () => {
  expect(() => RequestUnitSchema.parse({ name: "   " })).toThrow();
});

test("QueryUnitSchema validates sorting fields", () => {
  expect(QueryUnitSchema.parse({ sortBy: "slug", sortOrder: "desc" })).toMatchObject({
    sortBy: "slug",
    sortOrder: "desc",
  });
  expect(() => QueryUnitSchema.parse({ sortBy: "unknown" })).toThrow();
  expect(() => QueryUnitSchema.parse({ sortOrder: "sideways" })).toThrow();
});

test("RequestUnitParamSchema validates positive numeric IDs", () => {
  expect(RequestUnitParamSchema.parse({ id: "7" }).id).toBe(7);
  expect(() => RequestUnitParamSchema.parse({ id: "0" })).toThrow();
});

test("RequestUnitBulkDeleteSchema validates a bounded list of positive IDs", () => {
  expect(RequestUnitBulkDeleteSchema.parse({ ids: [1, 2, 2] })).toEqual({ ids: [1, 2, 2] });
  expect(() => RequestUnitBulkDeleteSchema.parse({ ids: [] })).toThrow();
  expect(() => RequestUnitBulkDeleteSchema.parse({ ids: [0] })).toThrow();
});

test("QueryUnitSchema bounds the search text at 100 characters", () => {
  expect(QueryUnitSchema.parse({ search: "a".repeat(100) }).search).toHaveLength(100);
  expect(() => QueryUnitSchema.parse({ search: "a".repeat(101) })).toThrow();
});
