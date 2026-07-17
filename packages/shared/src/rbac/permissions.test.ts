import { test, expect } from "bun:test";
import { PERMISSIONS, getAllPermissions, isValidPermissionKey, getAllPermissionKeys } from "./permissions.ts";

test("getAllPermissions returns every catalog entry with key/description/module", () => {
  const all = getAllPermissions();
  expect(all.length).toBe(39);
  expect(all).toContainEqual({
    key: "warehouse:read",
    description: "Lihat data gudang",
    module: "warehouse",
  });
});

test("PERMISSIONS exposes flat string leaves matching the catalog keys", () => {
  expect(PERMISSIONS.warehouse.read).toBe("warehouse:read");
  expect(PERMISSIONS.supplier.fragranceRead).toBe("supplier:fragrance:read");
  expect(PERMISSIONS.inventory.fgRead).toBe("inventory:fg:read");
  expect(PERMISSIONS.system.positionManage).toBe("system:position:manage");
});

test("isValidPermissionKey accepts real keys and rejects unknown ones", () => {
  expect(isValidPermissionKey("warehouse:read")).toBe(true);
  expect(isValidPermissionKey("activity_log:clean")).toBe(true);
  expect(isValidPermissionKey("not:a:real:key")).toBe(false);
});

test("getAllPermissionKeys returns exactly 39 keys with no duplicates", () => {
  const keys = getAllPermissionKeys();
  expect(keys.length).toBe(39);
  expect(new Set(keys).size).toBe(39);
});
