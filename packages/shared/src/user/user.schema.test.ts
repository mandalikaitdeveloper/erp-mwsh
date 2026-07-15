import { describe, test, expect } from "bun:test";
import { QueryUserSchema } from "./user.schema.ts";

describe("QueryUserSchema.deleted", () => {
  test('parses "true" to boolean true', () => {
    const r = QueryUserSchema.parse({ deleted: "true" });
    expect(r.deleted).toBe(true);
  });

  test('parses "false" to boolean false (z.coerce.boolean would return true)', () => {
    const r = QueryUserSchema.parse({ deleted: "false" });
    expect(r.deleted).toBe(false);
  });

  test("defaults to undefined when absent", () => {
    const r = QueryUserSchema.parse({});
    expect(r.deleted).toBeUndefined();
  });
});
