import { test, expect } from "bun:test";
import { PERMISSIONS, getAllPermissions, isValidPermissionKey, getAllPermissionKeys } from "./permissions.ts";

test("getAllPermissions returns every catalog entry with key/description/module", () => {
  const all = getAllPermissions();
  expect(all.length).toBeGreaterThan(0);
  expect(new Set(all.map((permission) => permission.key)).size).toBe(all.length);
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
  expect(PERMISSIONS.inventory.rmIssuanceRead).toBe("inventory:rm-issuance:read");
  expect(PERMISSIONS.inventory.issuanceChannelManage).toBe("inventory:issuance-channel:manage");
});

test("isValidPermissionKey accepts real keys and rejects unknown ones", () => {
  expect(isValidPermissionKey("warehouse:read")).toBe(true);
  expect(isValidPermissionKey("activity_log:clean")).toBe(true);
  expect(isValidPermissionKey("not:a:real:key")).toBe(false);
});

test("getAllPermissionKeys returns every catalog key with no duplicates", () => {
  const keys = getAllPermissionKeys();
  const catalogKeys = getAllPermissions().map((permission) => permission.key);
  expect(keys.length).toBeGreaterThan(0);
  expect(new Set(keys).size).toBe(keys.length);
  expect(keys.length).toBe(catalogKeys.length);
  expect(keys.every((key) => catalogKeys.includes(key))).toBe(true);
});
