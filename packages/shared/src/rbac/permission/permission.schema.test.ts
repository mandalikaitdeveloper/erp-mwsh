import { describe, expect, test } from "bun:test";
import { SCOPED_KEY_MAX_LENGTH } from "../scoped-keys.js";
import { ResponsePermissionItemSchema } from "./permission.schema.js";

// docs/modules/sso/api.md → "RBAC permission list (extended)": additive level and depends_on, optional app and retired.
const staticItem = { key: "supplier:read", description: "Lihat data supplier", module: "supplier", level: "view", depends_on: [] };

describe("ResponsePermissionItemSchema", () => {
  test("a static key carries level and depends_on and no app", () => {
    const parsed = ResponsePermissionItemSchema.parse({ ...staticItem, group: "Supplier" });
    expect(parsed).toMatchObject({ level: "view", depends_on: [], group: "Supplier" });
    expect(parsed.app).toBeUndefined();
    expect(parsed.retired).toBeUndefined();
  });

  test("level is view, manage, or full when present", () => {
    for (const level of ["view", "manage", "full"]) expect(ResponsePermissionItemSchema.safeParse({ ...staticItem, level }).success, level).toBe(true);
    for (const level of ["admin", "", null]) expect(ResponsePermissionItemSchema.safeParse({ ...staticItem, level }).success, String(level)).toBe(false);
  });

  test("depends_on is a list of strings when present", () => {
    expect(ResponsePermissionItemSchema.safeParse({ ...staticItem, depends_on: ["supplier:create"] }).success).toBe(true);
    expect(ResponsePermissionItemSchema.safeParse({ ...staticItem, depends_on: [1] }).success).toBe(false);
    expect(ResponsePermissionItemSchema.safeParse({ ...staticItem, depends_on: null }).success).toBe(false);
  });

  test("H06: an item of the old shape, without level and depends_on, still parses", () => {
    const { level: _level, depends_on: _deps, ...oldShape } = staticItem;
    expect(ResponsePermissionItemSchema.safeParse(oldShape).success).toBe(true);
  });

  test("a catalog key carries the app code and name, and a retired flag", () => {
    const catalogItem = {
      key: "ecommerce:order:refund", description: "Refund order", module: "ecommerce", group: "Order", level: "full",
      depends_on: ["ecommerce:order:read"], app: { code: "ecommerce", name: "E-Commerce" }, retired: true,
    };
    expect(ResponsePermissionItemSchema.parse(catalogItem)).toMatchObject({ app: { code: "ecommerce", name: "E-Commerce" }, retired: true });
    expect(ResponsePermissionItemSchema.safeParse({ ...catalogItem, retired: false }).success).toBe(true);
    expect(ResponsePermissionItemSchema.safeParse({ ...catalogItem, app: { code: "ecommerce" } }).success).toBe(false);
    expect(ResponsePermissionItemSchema.safeParse({ ...catalogItem, retired: "yes" }).success).toBe(false);
  });

  test("H06: the key keeps the scoped key limit and the other fields keep their limits", () => {
    expect(ResponsePermissionItemSchema.safeParse({ ...staticItem, key: "k".repeat(SCOPED_KEY_MAX_LENGTH + 1) }).success).toBe(false);
    expect(ResponsePermissionItemSchema.safeParse({ ...staticItem, description: "d".repeat(256) }).success).toBe(false);
  });
});

describe("ResponsePermissionItemSchema key length", () => {
  test("accepts a key at the scoped key limit", () => {
    expect(ResponsePermissionItemSchema.safeParse({ ...staticItem, key: "k".repeat(SCOPED_KEY_MAX_LENGTH) }).success).toBe(true);
    expect(ResponsePermissionItemSchema.safeParse({ ...staticItem, key: `warehouse:read:${"a".repeat(255)}` }).success).toBe(true);
  });
});
