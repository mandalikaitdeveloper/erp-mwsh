import { describe, expect, test } from "bun:test";
import {
  SCOPED_KEY_MAX_LENGTH,
  SCOPED_SLUG_MAX_LENGTH,
  buildScopedKey,
  buildWarehouseReadKey,
  hasScopedKeyPrefix,
  isScopedKey,
  parseScopedKey,
  parseWarehouseReadKey,
  WAREHOUSE_READ_SCOPED_PREFIX,
} from "./scoped-keys.ts";

describe("scoped key constants", () => {
  test("the key limit fits the prefix plus a 255-character slug", () => {
    expect(WAREHOUSE_READ_SCOPED_PREFIX).toBe("warehouse:read:");
    expect(SCOPED_SLUG_MAX_LENGTH).toBe(255);
    expect(SCOPED_KEY_MAX_LENGTH).toBe(WAREHOUSE_READ_SCOPED_PREFIX.length + 255);
    expect(SCOPED_KEY_MAX_LENGTH).toBeGreaterThan(100);
  });
});

describe("buildScopedKey", () => {
  test("builds the Warehouse read key from a slug (AC16)", () => {
    expect(buildScopedKey("warehouse:read", "gfg-sby")).toBe("warehouse:read:gfg-sby");
    expect(buildWarehouseReadKey("grm-prd")).toBe("warehouse:read:grm-prd");
  });

  test("refuses a wildcard, an empty slug, a colon, uppercase, and a slug over 255 characters (AC21)", () => {
    for (const bad of ["*", "", "a:b", "Gfg", "a b", "gfg*", "x".repeat(256)]) {
      expect(() => buildWarehouseReadKey(bad)).toThrow();
    }
  });

  test("accepts a slug of exactly 255 characters", () => {
    const key = buildWarehouseReadKey("a".repeat(255));
    expect(key.length).toBe(SCOPED_KEY_MAX_LENGTH);
  });
});

describe("parseScopedKey", () => {
  test("returns the static key and the slug of a valid scoped key", () => {
    expect(parseScopedKey("warehouse:read:gfg-sby")).toEqual({ base: "warehouse:read", slug: "gfg-sby" });
    expect(parseWarehouseReadKey("warehouse:read:gfg-sby")).toBe("gfg-sby");
  });

  test("returns null for a static key, a wildcard, an empty slug, and another prefix (AC21, AC22)", () => {
    for (const bad of [
      "warehouse:read",
      "warehouse:read:",
      "warehouse:read:*",
      "warehouse:read:a:b",
      "warehouse:read:GFG",
      "warehouse:update:gfg-sby",
      "outlet:read:toko-a",
      "",
      `warehouse:read:${"x".repeat(256)}`,
    ]) {
      expect(parseScopedKey(bad)).toBeNull();
      expect(parseWarehouseReadKey(bad)).toBeNull();
    }
  });

  test("round-trips a built key", () => {
    expect(parseScopedKey(buildScopedKey("warehouse:read", "a-1"))).toEqual({ base: "warehouse:read", slug: "a-1" });
  });
});

describe("isScopedKey and hasScopedKeyPrefix", () => {
  test("isScopedKey is true only for a valid scoped key", () => {
    expect(isScopedKey("warehouse:read:gfg-sby")).toBe(true);
    expect(isScopedKey("warehouse:read:*")).toBe(false);
    expect(isScopedKey("warehouse:read")).toBe(false);
  });

  test("hasScopedKeyPrefix is a pure prefix test: it also sees an invalid key", () => {
    expect(hasScopedKeyPrefix("warehouse:read:gfg-sby")).toBe(true);
    expect(hasScopedKeyPrefix("warehouse:read:*")).toBe(true);
    expect(hasScopedKeyPrefix("warehouse:read:")).toBe(true);
    expect(hasScopedKeyPrefix("warehouse:read")).toBe(false);
    expect(hasScopedKeyPrefix("warehouse:update:x")).toBe(false);
  });
});
