import { describe, expect, test } from "bun:test";
import { SCOPED_KEY_MAX_LENGTH } from "../scoped-keys.ts";
import { ResponsePermissionItemSchema } from "./permission.schema.ts";

const item = (key: string) => ({ key, description: "Lihat gudang", module: "warehouse" });

describe("ResponsePermissionItemSchema key length", () => {
  test("accepts a key at the new limit", () => {
    expect(ResponsePermissionItemSchema.safeParse(item("k".repeat(SCOPED_KEY_MAX_LENGTH))).success).toBe(true);
    expect(ResponsePermissionItemSchema.safeParse(item(`warehouse:read:${"a".repeat(255)}`)).success).toBe(true);
  });

  test("refuses a key one character over the limit", () => {
    expect(ResponsePermissionItemSchema.safeParse(item("k".repeat(SCOPED_KEY_MAX_LENGTH + 1))).success).toBe(false);
  });
});
