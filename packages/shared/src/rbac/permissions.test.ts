import { test, expect } from "bun:test";
import { PERMISSIONS, getAllPermissions, isValidPermissionKey, getAllPermissionKeys } from "./permissions.ts";

test("getAllPermissions returns every catalog entry with key/description/module", () => {
  const all = getAllPermissions();
  expect(all.length).toBeGreaterThan(0);
  expect(new Set(all.map((permission) => permission.key)).size).toBe(all.length);
  expect(all).toContainEqual({ key: "warehouse:read", description: "Lihat data gudang", module: "warehouse" });
});

test("PERMISSIONS exposes flat string leaves matching the catalog keys", () => {
  expect(PERMISSIONS.warehouse.read).toBe("warehouse:read");
  expect(PERMISSIONS.supplier.fragranceRead).toBe("supplier:fragrance:read");
  expect(PERMISSIONS.inventory.fgRead).toBe("inventory:fg:read");
  expect(PERMISSIONS.inventory.fgStockRead).toBe("inventory:fg-stock:read");
  expect(PERMISSIONS.inventory.fgStockWrite).toBe("inventory:fg-stock:write");
  expect(PERMISSIONS.inventory.rmStockRead).toBe("inventory:rm-stock:read");
  expect(PERMISSIONS.inventory.rmStockWrite).toBe("inventory:rm-stock:write");
  expect(PERMISSIONS.system.positionManage).toBe("system:position:manage");
  expect(PERMISSIONS.inventory.rmIssuanceRead).toBe("inventory:rm-issuance:read");
  expect(PERMISSIONS.inventory.issuanceChannelManage).toBe("inventory:issuance-channel:manage");
  expect(PERMISSIONS.inventory.fgIssuanceRead).toBe("inventory:fg-issuance:read");
  expect(PERMISSIONS.inventory.fgIssuanceWrite).toBe("inventory:fg-issuance:write");
  expect(PERMISSIONS.inventory.fgIssuanceLock).toBe("inventory:fg-issuance:lock");
  expect(PERMISSIONS.inventory.fgIssuanceExport).toBe("inventory:fg-issuance:export");
  expect(PERMISSIONS.inventory.fgIssuanceImport).toBe("inventory:fg-issuance:import");
  expect(PERMISSIONS.inventory.rmIssuanceWrite).toBe("inventory:rm-issuance:write");
  expect(PERMISSIONS.inventory.rmIssuanceLock).toBe("inventory:rm-issuance:lock");
  expect(PERMISSIONS.inventory.rmIssuanceExport).toBe("inventory:rm-issuance:export");
  expect(PERMISSIONS.inventory.rmIssuanceImport).toBe("inventory:rm-issuance:import");
  expect(PERMISSIONS.purchase.poDelete).toBe("purchase:po:delete");
});

test("purchase PO delete permission key is registered", () => {
  expect(isValidPermissionKey("purchase:po:delete")).toBe(true);
  expect(getAllPermissionKeys()).toContain("purchase:po:delete");
});

test("PERMISSIONS exposes every forecast permission leaf", () => {
  expect(PERMISSIONS.forecast.read).toBe("forecast:read");
  expect(PERMISSIONS.forecast.run).toBe("forecast:run");
  expect(PERMISSIONS.forecast.adjust).toBe("forecast:adjust");
  expect(PERMISSIONS.forecast.finalize).toBe("forecast:finalize");
  expect(PERMISSIONS.forecast.settingsManage).toBe("forecast:settings");
  expect(PERMISSIONS.forecast.acuanManage).toBe("forecast:acuan-manage");
  expect(PERMISSIONS.forecast.edarManage).toBe("forecast:edar-manage");
  expect(PERMISSIONS.forecast.historyClear).toBe("forecast:history-clear");
});

test("forecast permission keys are registered", () => {
  for (const key of [
    "forecast:read",
    "forecast:run",
    "forecast:adjust",
    "forecast:finalize",
    "forecast:settings",
    "forecast:acuan-manage",
    "forecast:edar-manage",
    "forecast:history-clear",
  ]) {
    expect(isValidPermissionKey(key)).toBe(true);
  }
});

test("isValidPermissionKey accepts real keys and rejects unknown ones", () => {
  expect(isValidPermissionKey("warehouse:read")).toBe(true);
  expect(isValidPermissionKey("activity_log:clean")).toBe(true);
  expect(isValidPermissionKey("forecast:read")).toBe(true);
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

test("PERMISSIONS exposes every forecastRm permission leaf", () => {
  expect(PERMISSIONS.forecastRm.read).toBe("forecast:rm:read");
  expect(PERMISSIONS.forecastRm.run).toBe("forecast:rm:run");
  expect(PERMISSIONS.forecastRm.adjust).toBe("forecast:rm:adjust");
  expect(PERMISSIONS.forecastRm.finalize).toBe("forecast:rm:finalize");
});

test("forecastRm permission keys are registered", () => {
  const keys = [
    "forecast:rm:read",
    "forecast:rm:run",
    "forecast:rm:adjust",
    "forecast:rm:finalize",
  ];
  for (const key of keys) expect(isValidPermissionKey(key)).toBe(true);
});

test("PERMISSIONS exposes rmForecastRead/Write on inventory", () => {
  expect(PERMISSIONS.inventory.rmForecastRead).toBe("inventory:rm-forecast:read");
  expect(PERMISSIONS.inventory.rmForecastWrite).toBe("inventory:rm-forecast:write");
});

test("registers Forecast Settings field permissions", () => {
  expect(PERMISSIONS.forecast.acuanManage).toBe("forecast:acuan-manage");
  expect(PERMISSIONS.forecast.edarManage).toBe("forecast:edar-manage");
  expect(getAllPermissionKeys()).toEqual(expect.arrayContaining([
    "forecast:acuan-manage",
    "forecast:edar-manage",
  ]));
});

test("forecastRecipe permission keys are registered", () => {
  expect(PERMISSIONS.forecastRecipe.read).toBe("forecast:recipe:read");
  expect(PERMISSIONS.forecastRecipe.write).toBe("forecast:recipe:write");
  const keys = getAllPermissionKeys();
  expect(keys).toContain("forecast:recipe:read");
  expect(keys).toContain("forecast:recipe:write");
});

test("PERMISSIONS exposes every purchase candidates bucket permission leaf", () => {
  expect(PERMISSIONS.purchase.candidatesGeneralRead).toBe("purchase:candidates:general:read");
  expect(PERMISSIONS.purchase.candidatesFragranceRead).toBe("purchase:candidates:fragrance:read");
  expect(PERMISSIONS.purchase.candidatesFragranceCreate).toBe("purchase:candidates:fragrance:create");
});

test("purchase candidates bucket permission keys are registered", () => {
  const keys = getAllPermissionKeys();
  for (const key of [
    "purchase:candidates:general:read",
    "purchase:candidates:fragrance:read",
    "purchase:candidates:fragrance:create",
  ] as const) {
    expect(isValidPermissionKey(key)).toBe(true);
    expect(keys).toContain(key);
  }
});

test("purchase candidates permissions carry their catalog descriptions", () => {
  expect(getAllPermissions()).toEqual(expect.arrayContaining([
    { key: "purchase:candidates:general:read", description: "Lihat RM kandidat order general (local & import)", module: "purchase" },
    { key: "purchase:candidates:fragrance:read", description: "Lihat RM kandidat order fragrance", module: "purchase" },
    { key: "purchase:candidates:fragrance:create", description: "Buat PO dari RM kandidat fragrance", module: "purchase" },
  ]));
});
