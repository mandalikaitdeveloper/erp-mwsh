import { test, expect } from "bun:test";
import { PERMISSIONS, getAllPermissions, isValidPermissionKey, getAllPermissionKeys } from "./permissions.ts";
import { missingPurchaseCapabilityPermissions, purchaseSupplierReadPermission } from "./purchase-capabilities.ts";
import { permissionPrerequisites } from "./permission-dependencies.ts";
import { permissionLevel } from "./permission-levels.ts";

test("registers system settings management as an assignable permission", () => {
  expect(PERMISSIONS.system.settingsManage).toBe("system:settings:manage");
  expect(isValidPermissionKey("system:settings:manage")).toBe(true);
  expect(getAllPermissionKeys()).toContain("system:settings:manage");
  expect(getAllPermissions()).toContainEqual(expect.objectContaining({
    key: "system:settings:manage", module: "system",
  }));
  expect(permissionPrerequisites(PERMISSIONS.system.settingsManage)).toEqual([]);
  expect(permissionLevel(PERMISSIONS.system.settingsManage)).toBe("full");
});

test("wo-single-approval: amend and publish keys per category; order no longer covers amend (BR7, BR16)", () => {
  const all = getAllPermissions();
  const description = (key: string) => all.find((permission) => permission.key === key)?.description;
  for (const [category, leaf] of [["fragrance", "fragrance"], ["import", "import"], ["local", "local"]] as const) {
    const amend = PERMISSIONS.purchase[`${leaf}Amend`];
    const publish = PERMISSIONS.purchase[`${leaf}Publish`];
    expect(amend).toBe(`purchase:po:${category}:amend`);
    expect(publish).toBe(`purchase:po:${category}:publish`);
    expect(description(amend)).toBe(`Ubah PO terbit ${category}`);
    expect(description(publish)).toBe(`Terbitkan PO tanpa approval ${category}`);
    expect(description(`purchase:po:${category}:order`)).toBe(`Order dan cancel Purchase Order ${category}`);
  }
});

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
  expect(PERMISSIONS.purchase.localDelete).toBe("purchase:po:local:delete");
  expect(PERMISSIONS.master.unitRead).toBe("master:unit:read");
  expect(PERMISSIONS.master.unitCreate).toBe("master:unit:create");
  expect(PERMISSIONS.master.unitUpdate).toBe("master:unit:update");
  expect(PERMISSIONS.master.unitDelete).toBe("master:unit:delete");
  expect(PERMISSIONS.master.chargeCategoryRead).toBe("master:charge_category:read");
  expect(PERMISSIONS.master.chargeCategoryCreate).toBe("master:charge_category:create");
  expect(PERMISSIONS.master.chargeCategoryUpdate).toBe("master:charge_category:update");
  expect(PERMISSIONS.master.chargeCategoryDelete).toBe("master:charge_category:delete");
});

test("registry has only category-scoped PO lifecycle permissions", () => {
  expect(PERMISSIONS.purchase.fragranceRead).toBe("purchase:po:fragrance:read");
  expect(PERMISSIONS.purchase.fragranceApprove).toBe("purchase:po:fragrance:approve");
  expect(PERMISSIONS.purchase.importReceive).toBe("purchase:po:import:receive");
  expect(PERMISSIONS.purchase.importApprove).toBe("purchase:po:import:approve");
  expect(PERMISSIONS.purchase.localReverse).toBe("purchase:po:local:reverse");
  expect(PERMISSIONS.purchase.localApprove).toBe("purchase:po:local:approve");
  expect(PERMISSIONS.purchase.fragranceCandidateApprove).toBe("purchase:po:fragrance:candidate-approve");
  expect(PERMISSIONS.purchase.localCandidateCorrection).toBe("purchase:po:local:candidate-correction");
  expect(getAllPermissionKeys().filter((key) => key.startsWith("purchase:po:"))).toHaveLength(39);

  for (const legacy of [
    "purchase:po:read",
    "purchase:po:create",
    "purchase:po:delete",
    "purchase:po:order",
    "purchase:receipt:create",
    "purchase:receipt:reverse",
    "purchase:candidates:general:read",
    "purchase:candidates:fragrance:read",
    "purchase:candidates:fragrance:create",
    "forecast:rm:workorder-approve",
    "forecast:rm:workorder-correction",
  ]) {
    expect(isValidPermissionKey(legacy)).toBe(false);
  }
});

test("PERMISSIONS exposes every forecast permission leaf", () => {
  expect(PERMISSIONS.forecast.read).toBe("forecast:read");
  expect(PERMISSIONS.forecast.run).toBe("forecast:run");
  expect(PERMISSIONS.forecast.adjust).toBe("forecast:adjust");
  expect(PERMISSIONS.forecast.finalize).toBe("forecast:finalize");
  expect(PERMISSIONS.forecast.unfinalize).toBe("forecast:unfinalize");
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
    "forecast:unfinalize",
    "forecast:settings",
    "forecast:acuan-manage",
    "forecast:edar-manage",
    "forecast:history-clear",
  ]) {
    expect(isValidPermissionKey(key)).toBe(true);
  }
});

test("outlet upload permission keys are registered", () => {
  expect(PERMISSIONS.outlet.salesUpload).toBe("outlet:sales:upload");
  expect(PERMISSIONS.outlet.bardatUpload).toBe("outlet:bardat:upload");
  expect(isValidPermissionKey("outlet:sales:upload")).toBe(true);
  expect(isValidPermissionKey("outlet:bardat:upload")).toBe(true);
  expect(getAllPermissionKeys()).toEqual(expect.arrayContaining([
    "outlet:sales:upload",
    "outlet:bardat:upload",
  ]));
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
  expect(PERMISSIONS.forecastRm.unfinalize).toBe("forecast:rm:unfinalize");
  expect(PERMISSIONS.forecastRm.horizonSettings).toBe("forecast:rm:horizon-settings");
  expect(PERMISSIONS.forecastRm.buffer).toBe("forecast:rm:buffer");
});

test("forecastRm permission keys are registered", () => {
  const keys = [
    "forecast:rm:read",
    "forecast:rm:run",
    "forecast:rm:adjust",
    "forecast:rm:finalize",
    "forecast:rm:unfinalize",
    "forecast:rm:horizon-settings",
    "forecast:rm:buffer",
  ];
  for (const key of keys) expect(isValidPermissionKey(key)).toBe(true);
});

test("PERMISSIONS exposes rmForecastRead/Write on inventory", () => {
  expect(PERMISSIONS.inventory.rmForecastRead).toBe("inventory:rm-forecast:read");
  expect(PERMISSIONS.inventory.rmForecastWrite).toBe("inventory:rm-forecast:write");
});

test("registers the Forecast FG horizon permission with its read dependency", () => {
  expect(PERMISSIONS.forecast.horizonSettings).toBe("forecast:horizon-settings");
  expect(isValidPermissionKey("forecast:horizon-settings")).toBe(true);
  // A holder must be able to open Forecast FG: the key needs forecast:read.
  expect(permissionPrerequisites("forecast:horizon-settings")).toEqual(["forecast:read"]);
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

test("prodev permission keys are registered with Indonesian descriptions", () => {
  expect(PERMISSIONS.prodev.read).toBe("prodev:read");
  expect(PERMISSIONS.prodev.manage).toBe("prodev:manage");
  expect(PERMISSIONS.prodev.finish).toBe("prodev:finish");
  const keys = getAllPermissionKeys();
  for (const key of ["prodev:read", "prodev:manage", "prodev:finish"] as const) expect(keys).toContain(key);
  const prodev = getAllPermissions().filter((permission) => permission.module === "prodev");
  expect(prodev.map((permission) => permission.key).sort()).toEqual(["prodev:finish", "prodev:manage", "prodev:read"]);
  for (const permission of prodev) expect(permission.description.trim().length).toBeGreaterThan(10);
});

test("purchase permissions carry three independent catalog groups", () => {
  expect(getAllPermissions()).toEqual(expect.arrayContaining([
    expect.objectContaining({ key: "purchase:po:fragrance:read", group: "Purchase Order — Fragrance" }),
    expect.objectContaining({ key: "purchase:po:import:read", group: "Purchase Order — Import" }),
    expect.objectContaining({ key: "purchase:po:local:read", group: "Purchase Order — Local" }),
  ]));
});

test("read requires only the PO category permission — master lookups are not a page prerequisite", () => {
  expect(missingPurchaseCapabilityPermissions("LOCAL", "read", [
    PERMISSIONS.purchase.localRead,
  ])).toEqual([]);
  expect(missingPurchaseCapabilityPermissions("FRAGRANCE", "read", [
    PERMISSIONS.purchase.fragranceRead,
  ])).toEqual([]);
  expect(missingPurchaseCapabilityPermissions("IMPORT", "read", [
    PERMISSIONS.supplier.read,
  ])).toEqual([PERMISSIONS.purchase.importRead]);
});

test("supplier read permission follows the PO category", () => {
  expect(purchaseSupplierReadPermission("FRAGRANCE")).toBe(PERMISSIONS.supplier.fragranceRead);
  expect(purchaseSupplierReadPermission("IMPORT")).toBe(PERMISSIONS.supplier.read);
  expect(purchaseSupplierReadPermission("LOCAL")).toBe(PERMISSIONS.supplier.read);
});

test("Import draft reports missing shared master lookups in stable order", () => {
  expect(missingPurchaseCapabilityPermissions("IMPORT", "draft", [
    PERMISSIONS.purchase.importRead,
    PERMISSIONS.purchase.importWrite,
    PERMISSIONS.supplier.read,
  ])).toEqual([PERMISSIONS.warehouse.read, PERMISSIONS.inventory.rmRead, PERMISSIONS.master.chargeCategoryRead]);
});

test("Fragrance draft uses Fragrance Supplier permission regardless of source", () => {
  expect(missingPurchaseCapabilityPermissions("FRAGRANCE", "draft", [
    PERMISSIONS.purchase.fragranceRead,
    PERMISSIONS.purchase.fragranceWrite,
    PERMISSIONS.supplier.read,
    PERMISSIONS.warehouse.read,
    PERMISSIONS.inventory.rmRead,
    PERMISSIONS.master.chargeCategoryRead,
  ])).toEqual([PERMISSIONS.supplier.fragranceRead]);
});

test("draft requires read, write, Supplier, Warehouse and RM permissions", () => {
  expect(missingPurchaseCapabilityPermissions("LOCAL", "draft", [
    PERMISSIONS.purchase.localRead,
    PERMISSIONS.supplier.read,
    PERMISSIONS.warehouse.read,
    PERMISSIONS.inventory.rmRead,
    PERMISSIONS.master.chargeCategoryRead,
  ])).toEqual([PERMISSIONS.purchase.localWrite]);
});

test("system bypass clears all dependencies but ordinary users need every key", () => {
  expect(missingPurchaseCapabilityPermissions("IMPORT", "draft", [], true)).toEqual([]);
  expect(missingPurchaseCapabilityPermissions("IMPORT", "draft", [], false)).toEqual([
    PERMISSIONS.purchase.importRead,
    PERMISSIONS.purchase.importWrite,
    PERMISSIONS.supplier.read,
    PERMISSIONS.warehouse.read,
    PERMISSIONS.inventory.rmRead,
    PERMISSIONS.master.chargeCategoryRead,
  ]);
});

test("all capability keys are registered and category grants do not cross-satisfy", () => {
  for (const category of ["FRAGRANCE", "IMPORT", "LOCAL"] as const) {
    for (const capability of ["read", "draft"] as const) {
      const missing = missingPurchaseCapabilityPermissions(category, capability, []);
      expect(missing.every(isValidPermissionKey)).toBe(true);
      expect(new Set(missing).size).toBe(missing.length);
    }
  }
  expect(missingPurchaseCapabilityPermissions("LOCAL", "read", [
    PERMISSIONS.purchase.importRead,
    PERMISSIONS.supplier.read,
  ])).toContain(PERMISSIONS.purchase.localRead);
});

test("draft capability requires the charge category read key", () => {
  expect(missingPurchaseCapabilityPermissions("LOCAL", "draft", [
    PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localWrite, PERMISSIONS.supplier.read,
    PERMISSIONS.warehouse.read, PERMISSIONS.inventory.rmRead,
  ])).toStrictEqual(["master:charge_category:read"]);
  expect(missingPurchaseCapabilityPermissions("LOCAL", "read", [PERMISSIONS.purchase.localRead])).toEqual([]);
});

test("system exposes integration client permissions", () => {
  expect(PERMISSIONS.system.integrationRead).toBe("system:integration:read");
  expect(PERMISSIONS.system.integrationManage).toBe("system:integration:manage");
  expect(isValidPermissionKey("system:integration:manage")).toBe(true);
});

test("outlet stock read permission key is registered", () => {
  expect(PERMISSIONS.outlet.stockRead).toBe("outlet:stock:read");
  expect(isValidPermissionKey("outlet:stock:read")).toBe(true);
  expect(getAllPermissionKeys()).toEqual(expect.arrayContaining(["outlet:stock:read"]));
});

test("warehouse stock read key is registered as a view key that needs warehouse:read (BR8)", () => {
  expect(PERMISSIONS.warehouse.stockRead).toBe("warehouse:stock:read");
  expect(isValidPermissionKey("warehouse:stock:read")).toBe(true);
  expect(getAllPermissions().filter((permission) => permission.key === "warehouse:stock:read")).toHaveLength(1);
  expect(permissionLevel("warehouse:stock:read")).toBe("view");
  expect(permissionPrerequisites("warehouse:stock:read")).toEqual(["warehouse:read"]);
});

test("a scoped Warehouse key is not a registry key (ADR 0008 decision 1)", () => {
  expect(isValidPermissionKey("warehouse:read:gfg-sby")).toBe(false);
  expect(getAllPermissionKeys().some((key) => key.startsWith("warehouse:read:"))).toBe(false);
});

test("system role management key is registered", () => {
  expect(PERMISSIONS.system.roleManage).toBe("system:role:manage");
  expect(isValidPermissionKey("system:role:manage")).toBe(true);
});

test("registers QC Incoming, Goods Issue, and handover permissions", () => {
  expect(PERMISSIONS.qc.incomingRead).toBe("qc:incoming:read");
  expect(PERMISSIONS.qc.incomingCreate).toBe("qc:incoming:create");
  expect(PERMISSIONS.qc.incomingReceive).toBe("qc:incoming:receive");
  expect(PERMISSIONS.qc.incomingCount).toBe("qc:incoming:count");
  expect(PERMISSIONS.qc.incomingDecide).toBe("qc:incoming:decide");
  expect(PERMISSIONS.qc.incomingCorrect).toBe("qc:incoming:correct");
  expect(PERMISSIONS.qc.incomingCancel).toBe("qc:incoming:cancel");
  expect(PERMISSIONS.qc.issueRead).toBe("qc:issue:read");
  expect(PERMISSIONS.qc.issueWrite).toBe("qc:issue:write");
  expect(PERMISSIONS.qc.issueReturn).toBe("qc:issue:return");
  expect(PERMISSIONS.qc.issueSettle).toBe("qc:issue:settle");
  expect(PERMISSIONS.qc.issueReverse).toBe("qc:issue:reverse");
  expect(PERMISSIONS.qc.handoverRead).toBe("qc:handover:read");
  expect(PERMISSIONS.qc.handoverWrite).toBe("qc:handover:write");
  expect(PERMISSIONS.qc.handoverSubmit).toBe("qc:handover:submit");
  expect(PERMISSIONS.qc.handoverApproveQc).toBe("qc:handover:approve-qc");
  expect(PERMISSIONS.qc.handoverApproveRm).toBe("qc:handover:approve-rm");
  expect(PERMISSIONS.qc.handoverReceive).toBe("qc:handover:receive");
  expect(PERMISSIONS.qc.handoverCancel).toBe("qc:handover:cancel");
  expect(PERMISSIONS.qc.handoverReverse).toBe("qc:handover:reverse");
  expect(PERMISSIONS.qc.handoverPrint).toBe("qc:handover:print");
  const qcKeys = getAllPermissions().filter((permission) => permission.module === "qc");
  expect(qcKeys).toHaveLength(21);
  expect(qcKeys.every((permission) => permission.key.startsWith("qc:") && permission.group !== undefined)).toBe(true);
});

test("QC permissions do not replace the Purchase category boundary", () => {
  // Access to PO references still needs purchase:po:<category>:read/receive/reverse.
  expect(getAllPermissionKeys().filter((key) => key.startsWith("purchase:po:"))).toHaveLength(39);
  expect(getAllPermissionKeys().filter((key) => key.startsWith("qc:")).some((key) => /fragrance|import|local/.test(key))).toBe(false);
  expect(isValidPermissionKey("qc:incoming:approve")).toBe(false);
  expect(isValidPermissionKey("qc:read")).toBe(false);
});

test("registers the SSO app access key of the DRP integration", () => {
  expect(PERMISSIONS.sso.drpAccess).toBe("sso:drp:access");
  expect(isValidPermissionKey("sso:drp:access")).toBe(true);
  const ssoKeys = getAllPermissions().filter((permission) => permission.module === "sso");
  expect(ssoKeys.map((permission) => permission.key)).toEqual(["sso:drp:access"]);
  expect(ssoKeys[0]!.description).toBe("Masuk ke DRP lewat ERP");
});

test("registers the DRP satellite keys in module drp (BR18, AC36, T21)", () => {
  expect(PERMISSIONS.drp.activityLogRead).toBe("drp:activity-log:read");
  expect(PERMISSIONS.drp.activityLogClean).toBe("drp:activity-log:clean");
  expect(PERMISSIONS.drp.integrationRead).toBe("drp:integration:read");
  expect(PERMISSIONS.drp.integrationManage).toBe("drp:integration:manage");
  const drpKeys = getAllPermissions().filter((permission) => permission.module === "drp");
  expect(drpKeys.map((permission) => permission.key)).toEqual([
    "drp:activity-log:read",
    "drp:activity-log:clean",
    "drp:integration:read",
    "drp:integration:manage",
    "drp:finished-goods:read",
    "drp:warehouse:read",
    "drp:outlet:read",
    "drp:fg-grouping:read",
  ]);
  expect(drpKeys.every((permission) => permission.description.trim().length > 0)).toBe(true);
  expect(isValidPermissionKey("drp:old")).toBe(false);
});

test("registers the DRP finished goods read key in module drp (T21)", () => {
  expect(PERMISSIONS.drp.finishedGoodsRead).toBe("drp:finished-goods:read");
  expect(isValidPermissionKey("drp:finished-goods:read")).toBe(true);
  const entry = getAllPermissions().find((permission) => permission.key === "drp:finished-goods:read");
  expect(entry?.module).toBe("drp");
  expect(entry?.description.trim().length).toBeGreaterThan(0);
  expect(getAllPermissions().filter((permission) => permission.key === "drp:finished-goods:read")).toHaveLength(1);
  expect(isValidPermissionKey("drp:finished-goods:write")).toBe(false);
});

test("registers the DRP warehouse read key in module drp", () => {
  expect(PERMISSIONS.drp.warehouseRead).toBe("drp:warehouse:read");
  expect(isValidPermissionKey("drp:warehouse:read")).toBe(true);
  const entry = getAllPermissions().find((permission) => permission.key === "drp:warehouse:read");
  expect(entry?.module).toBe("drp");
  expect(entry?.description).toBe("Lihat gudang di DRP");
  expect(getAllPermissions().filter((permission) => permission.key === "drp:warehouse:read")).toHaveLength(1);
  expect(isValidPermissionKey("drp:warehouse:write")).toBe(false);
});

test("registers the DRP outlet read key in module drp", () => {
  expect(PERMISSIONS.drp.outletRead).toBe("drp:outlet:read");
  expect(isValidPermissionKey("drp:outlet:read")).toBe(true);
  const entry = getAllPermissions().find((permission) => permission.key === "drp:outlet:read");
  expect(entry?.module).toBe("drp");
  expect(entry?.description).toBe("Lihat outlet di DRP");
  expect(getAllPermissions().filter((permission) => permission.key === "drp:outlet:read")).toHaveLength(1);
  expect(isValidPermissionKey("drp:outlet:write")).toBe(false);
});

test("registers the DRP FG grouping read key in module drp (BR2)", () => {
  expect(PERMISSIONS.drp.fgGroupingRead).toBe("drp:fg-grouping:read");
  expect(isValidPermissionKey("drp:fg-grouping:read")).toBe(true);
  const entry = getAllPermissions().find((permission) => permission.key === "drp:fg-grouping:read");
  expect(entry?.module).toBe("drp");
  expect(entry?.description).toBe("Lihat FG Grouping di DRP");
  expect(getAllPermissions().filter((permission) => permission.key === "drp:fg-grouping:read")).toHaveLength(1);
  expect(isValidPermissionKey("drp:fg-grouping:write")).toBe(false);
});
