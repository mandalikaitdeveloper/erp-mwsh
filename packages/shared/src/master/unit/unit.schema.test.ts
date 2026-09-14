import { expect, test } from "bun:test";
import {
  QueryUnitSchema,
  RequestUnitSchema,
  RequestUnitParamSchema,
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
