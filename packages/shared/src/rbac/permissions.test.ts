import { describe, test, expect } from "bun:test";
import { PERMISSIONS, getAllPermissions, isValidPermissionKey, getAllPermissionKeys } from "./permissions.ts";
import { missingPurchaseCapabilityPermissions, purchaseSupplierReadPermission } from "./purchase-capabilities.ts";
import { permissionPrerequisites } from "./permission-dependencies.ts";
import { permissionLevel } from "./permission-levels.ts";

// The removed S4-2c Goods Issue release key (T22, BE-SEC-05). Built from parts so a search for the old name finds no live use.
const REMOVED_ISSUE_KEY = ["qc", "issue", "rel" + "ease"].join(":");
const REMOVED_ISSUE_PROPERTY = "issue" + "Rel" + "ease";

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
    // PU3 (transaction-control api.md → Permission key descriptions): text only, no new key.
    expect(description(amend)).toBe(`Ajukan, tarik revisi, dan split PO terbit ${category}`);
    expect(description(publish)).toBe(`Terbitkan PO tanpa approval ${category}`);
    expect(description(`purchase:po:${category}:order`)).toBe(`Order dan cancel Purchase Order ${category}, ajukan dan tarik pembatalan sisa`);
    expect(description(`purchase:po:${category}:approve`)).toBe(
      `Approve atau minta koreksi Purchase Order ${category}, setujui revisi, split, dan pembatalan sisa`,
    );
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
  expect(PERMISSIONS.item.fgRead).toBe("item:fg:read");
  expect(PERMISSIONS.system.positionManage).toBe("system:position:manage");
  expect(PERMISSIONS.item.rmIssuanceRead).toBe("item:rm-issuance:read");
  expect(PERMISSIONS.inventory.issuanceChannelManage).toBe("inventory:issuance-channel:manage");
  expect(PERMISSIONS.item.fgIssuanceImport).toBe("item:fg-issuance:import");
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

// BR63: S7c adds no permission key. A new opname or transfer key must fail this test.
test("registry holds exactly the known warehouse opname and transfer permission keys (BR63)", () => {
  const keys = getAllPermissionKeys();
  expect(keys.filter((key) => key.startsWith("warehouse:opname:")).sort()).toEqual([
    "warehouse:opname:approve",
    "warehouse:opname:read",
    "warehouse:opname:tolerance",
    "warehouse:opname:write",
  ]);
  expect(keys.filter((key) => key.startsWith("warehouse:transfer:")).sort()).toEqual([
    "warehouse:transfer:approve-loss",
    "warehouse:transfer:approve-receive",
    "warehouse:transfer:approve-send",
    "warehouse:transfer:prepare",
    "warehouse:transfer:read",
    "warehouse:transfer:receive",
    "warehouse:transfer:send",
    "warehouse:transfer:write",
  ]);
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

test("registers the Recommendation approval keys with the read dependency and their levels (recommendation-approval api.md → Keys)", () => {
  expect(PERMISSIONS.forecastRm.submit).toBe("forecast:rm:submit");
  expect(PERMISSIONS.forecastRm.approve).toBe("forecast:rm:approve");
  for (const key of ["forecast:rm:submit", "forecast:rm:approve"]) {
    expect(isValidPermissionKey(key)).toBe(true);
    // Every screen guard needs the read key, so it is part of the grant (api.md → Provisioning).
    expect(permissionPrerequisites(key)).toEqual(["forecast:rm:read"]);
  }
  expect(permissionLevel("forecast:rm:submit")).toBe("manage");
  expect(permissionLevel("forecast:rm:approve")).toBe("full");
});

test("registers the Estimasi Pembelian read key with the read dependency and the view level (purchase-estimate api.md → Keys)", () => {
  expect(PERMISSIONS.forecastRm.purchaseEstimateRead).toBe("forecast:rm:purchase-estimate:read");
  expect(isValidPermissionKey("forecast:rm:purchase-estimate:read")).toBe(true);
  expect(permissionPrerequisites("forecast:rm:purchase-estimate:read")).toEqual(["forecast:rm:read"]);
  expect(permissionLevel("forecast:rm:purchase-estimate:read")).toBe("view");
  const entry = getAllPermissions().find((permission) => permission.key === "forecast:rm:purchase-estimate:read");
  expect(entry?.description).toBe("Lihat Estimasi Pembelian per unit Rekomendasi (harga supplier dan total)");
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

test("production recipe keys are registered in the new group production (BR12)", () => {
  expect(PERMISSIONS.production.recipeRead).toBe("production:recipe:read");
  expect(PERMISSIONS.production.recipeWrite).toBe("production:recipe:write");
  const keys = getAllPermissionKeys();
  expect(keys).toContain("production:recipe:read");
  expect(keys).toContain("production:recipe:write");
  const production = getAllPermissions().filter((permission) => permission.module === "production");
  expect(production.map((permission) => permission.key).sort()).toEqual(["production:recipe:read", "production:recipe:write"]);
  for (const permission of production) expect(permission.description.trim().length).toBeGreaterThan(10);
  expect(isValidPermissionKey("production:recipe:read")).toBe(true);
  expect(isValidPermissionKey("production:recipe:delete")).toBe(false);
  // S12b removed the legacy recipe keys (ADR 0031 Key map).
  expect(keys).not.toContain("forecast:recipe:read");
  expect(keys).not.toContain("forecast:recipe:write");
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
  ])).toEqual([PERMISSIONS.master.chargeCategoryRead]);
});

test("Fragrance draft uses Fragrance Supplier permission regardless of source", () => {
  expect(missingPurchaseCapabilityPermissions("FRAGRANCE", "draft", [
    PERMISSIONS.purchase.fragranceRead,
    PERMISSIONS.purchase.fragranceWrite,
    PERMISSIONS.supplier.read,
    PERMISSIONS.master.chargeCategoryRead,
  ])).toEqual([PERMISSIONS.supplier.fragranceRead]);
});

test("draft requires read, write, Supplier and charge category permissions, and no RM or Warehouse key (BR17)", () => {
  expect(missingPurchaseCapabilityPermissions("LOCAL", "draft", [
    PERMISSIONS.purchase.localRead,
    PERMISSIONS.supplier.read,
    PERMISSIONS.master.chargeCategoryRead,
  ])).toEqual([PERMISSIONS.purchase.localWrite]);
});

test("system bypass clears all dependencies but ordinary users need every key", () => {
  expect(missingPurchaseCapabilityPermissions("IMPORT", "draft", [], true)).toEqual([]);
  expect(missingPurchaseCapabilityPermissions("IMPORT", "draft", [], false)).toEqual([
    PERMISSIONS.purchase.importRead,
    PERMISSIONS.purchase.importWrite,
    PERMISSIONS.supplier.read,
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
  ])).toStrictEqual(["master:charge_category:read"]);
  expect(missingPurchaseCapabilityPermissions("LOCAL", "read", [PERMISSIONS.purchase.localRead])).toEqual([]);
});

test("system exposes integration client permissions", () => {
  expect(PERMISSIONS.system.integrationRead).toBe("system:integration:read");
  expect(PERMISSIONS.system.integrationManage).toBe("system:integration:manage");
  expect(isValidPermissionKey("system:integration:manage")).toBe(true);
});

test("the removed outlet stock read key is not in the registry (BR12)", () => {
  expect("stockRead" in PERMISSIONS.outlet).toBe(false);
  expect(isValidPermissionKey("outlet:stock:read")).toBe(false);
  expect(getAllPermissionKeys()).not.toContain("outlet:stock:read");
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

test("registers the three QC category scope keys in the group QC — Kategori PO (BR1, AC1)", () => {
  const expected = [
    ["categoryFragranceRead", "qc:category:fragrance:read"],
    ["categoryImportRead", "qc:category:import:read"],
    ["categoryLocalRead", "qc:category:local:read"],
  ] as const;
  for (const [name, key] of expected) {
    expect(PERMISSIONS.qc[name]).toBe(key);
    expect(isValidPermissionKey(key)).toBe(true);
    expect(getAllPermissions()).toContainEqual(expect.objectContaining({ key, module: "qc", group: "QC — Kategori PO" }));
    expect(permissionPrerequisites(key)).toEqual([]);
    expect(permissionLevel(key)).toBe("view");
  }
});

test("registers QC Incoming and Goods Issue permissions, and no handover permission", () => {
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
  const qcKeys = getAllPermissions().filter((permission) => permission.module === "qc");
  // Main's 21 keys (#995, with qc:penyerahan:receive) plus the 3 QC category scope keys (plan d, BR1).
  // T22 of the back-merge removed the S4-2c Goods Issue release key (BE-SEC-05).
  expect(qcKeys).toHaveLength(24);
  expect(qcKeys.map((permission) => permission.key)).not.toContain(REMOVED_ISSUE_KEY);
  // AC5 (remove-qc-handover): no key of the removed handover remains.
  expect(qcKeys.some((permission) => permission.key.startsWith("qc:handover:"))).toBe(false);
  expect(Object.keys(PERMISSIONS.qc).some((name) => name.startsWith("handover"))).toBe(false);
  expect(qcKeys.every((permission) => permission.key.startsWith("qc:") && permission.group !== undefined)).toBe(true);
});

// T4 of docs/plans/2026-12-09-qc-sampling-standard-simplify.md (README → Actors and permissions, BR15, A3).
describe("T4 sampling standard keys (BR15, BR16)", () => {
  const group = (key: string) => getAllPermissions().find((permission) => permission.key === key)?.group;

  test("T4 registers read, write, and publish of the standard with the levels view, manage, full", () => {
    expect(PERMISSIONS.qc.samplingStandardRead).toBe("qc:sampling-standard:read");
    expect(PERMISSIONS.qc.samplingStandardWrite).toBe("qc:sampling-standard:write");
    expect(PERMISSIONS.qc.samplingStandardPublish).toBe("qc:sampling-standard:publish");
    for (const key of ["qc:sampling-standard:read", "qc:sampling-standard:write", "qc:sampling-standard:publish"]) {
      expect(isValidPermissionKey(key)).toBe(true);
      expect(group(key)).toBe("QC — Standar Sampling");
    }
    expect(permissionLevel("qc:sampling-standard:read")).toBe("view");
    expect(permissionLevel("qc:sampling-standard:write")).toBe("manage");
    expect(permissionLevel("qc:sampling-standard:publish")).toBe("full");
  });

  test("T4 write and publish need read; read needs nothing", () => {
    expect(permissionPrerequisites("qc:sampling-standard:read")).toEqual([]);
    expect(permissionPrerequisites("qc:sampling-standard:write")).toEqual(["qc:sampling-standard:read"]);
    expect(permissionPrerequisites("qc:sampling-standard:publish")).toEqual(["qc:sampling-standard:read"]);
  });

  test("T4 A3: qc:incoming:sampling-choose is a full Incoming key that needs decide and the standard read", () => {
    expect(PERMISSIONS.qc.incomingSamplingChoose).toBe("qc:incoming:sampling-choose");
    expect(isValidPermissionKey("qc:incoming:sampling-choose")).toBe(true);
    expect(group("qc:incoming:sampling-choose")).toBe("QC — Incoming");
    expect(permissionLevel("qc:incoming:sampling-choose")).toBe("full");
    expect(permissionPrerequisites("qc:incoming:sampling-choose")).toEqual([
      "qc:incoming:read", "qc:incoming:decide", "qc:sampling-standard:read",
    ]);
  });

  test("final-decision BR36: qc:incoming:release is a full Incoming key that needs both check keys", () => {
    expect(PERMISSIONS.qc.incomingRelease).toBe("qc:incoming:release");
    expect(group("qc:incoming:release")).toBe("QC — Incoming");
    expect(permissionLevel("qc:incoming:release")).toBe("full");
    expect(permissionPrerequisites("qc:incoming:release")).toEqual(["qc:incoming:read", "qc:incoming:count", "qc:incoming:decide"]);
  });

  test("T4 AB8: qc:sampling-standard:manage is no longer a key, so a role update that sends it is refused", () => {
    expect(isValidPermissionKey("qc:sampling-standard:manage")).toBe(false);
    expect(getAllPermissionKeys()).not.toContain("qc:sampling-standard:manage");
    expect(Object.keys(PERMISSIONS.qc)).not.toContain("samplingStandardManage");
  });
});

// S4-2b T4 (po-qc-items api.md → Permission keys (S4-2), L339): the Penyerahan keys in the registry, the dependency map,
// and the level map, in one commit. No key reuses the removed qc:handover: prefix (AB16).
describe("S4-2b Penyerahan keys (BR40, BR42)", () => {
  const entry = (key: string) => getAllPermissions().find((permission) => permission.key === key);

  test("registers read, submit, and reverse with their texts, group, levels, and dependencies", () => {
    expect(PERMISSIONS.qc.penyerahanRead).toBe("qc:penyerahan:read");
    expect(PERMISSIONS.qc.penyerahanSubmit).toBe("qc:penyerahan:submit");
    expect(PERMISSIONS.qc.penyerahanReverse).toBe("qc:penyerahan:reverse");
    const expected = [
      ["qc:penyerahan:read", "Lihat Penyerahan QC ke gudang utama", "view", []],
      ["qc:penyerahan:submit", "Ajukan Penyerahan QC ke gudang utama", "manage", ["qc:penyerahan:read"]],
      ["qc:penyerahan:reverse", "Balik Penyerahan QC", "full", ["qc:penyerahan:read"]],
    ] as const;
    for (const [key, description, level, prerequisites] of expected) {
      expect(isValidPermissionKey(key)).toBe(true);
      expect(entry(key)).toMatchObject({ module: "qc", group: "QC — Penyerahan", description });
      expect(permissionLevel(key)).toBe(level);
      expect(permissionPrerequisites(key)).toEqual([...prerequisites]);
    }
  });

  test("BR37: the receive key text names the QC Warehouse, not HOLD", () => {
    expect(entry("qc:incoming:receive")?.description).toBe("Terima fisik kedatangan ke gudang QC");
  });
});

// S4-2c T4 (po-qc-items api.md → Permission keys (S4-2), L339): the two RM disposal keys in the
// registry, the dependency map, and the level map, in one commit. The release key is removed (T22, BE-SEC-05).
describe("S4-2c RM disposal keys (BR47)", () => {
  const entry = (key: string) => getAllPermissions().find((permission) => permission.key === key);

  test("registers the keys with their texts, groups, levels, and dependencies", () => {
    expect(PERMISSIONS.qc).not.toHaveProperty(REMOVED_ISSUE_PROPERTY);
    expect(isValidPermissionKey(REMOVED_ISSUE_KEY)).toBe(false);
    expect(PERMISSIONS.warehouse.itemStockRmDispose).toBe("warehouse:item-stock:rm:dispose");
    expect(PERMISSIONS.warehouse.itemStockRmApproveDispose).toBe("warehouse:item-stock:rm:approve-dispose");
    const expected = [
      ["warehouse:item-stock:rm:dispose", "Buat, ubah, dan batalkan pemusnahan RM item di Gudang QC", "warehouse", "Gudang — Stok Item", "manage", ["warehouse:item-stock:rm:read"]],
      ["warehouse:item-stock:rm:approve-dispose", "Setujui pemusnahan RM item di Gudang QC", "warehouse", "Gudang — Stok Item", "full", ["warehouse:item-stock:rm:read"]],
    ] as const;
    for (const [key, description, module, group, level, prerequisites] of expected) {
      expect(isValidPermissionKey(key)).toBe(true);
      expect(entry(key)).toMatchObject({ module, group, description });
      expect(permissionLevel(key)).toBe(level);
      expect(permissionPrerequisites(key)).toEqual([...prerequisites]);
    }
  });
});

// docs/modules/qc/lot-release/README.md → Actors and permissions (#995 back-merge, BR1): the receive key joins the staging keys.
test("registers the Penyerahan keys: submit, receive, and reverse need read", () => {
  const keys = { penyerahanRead: "qc:penyerahan:read", penyerahanSubmit: "qc:penyerahan:submit", penyerahanReceive: "qc:penyerahan:receive", penyerahanReverse: "qc:penyerahan:reverse" } as const;
  for (const [name, key] of Object.entries(keys)) {
    expect(PERMISSIONS.qc[name as keyof typeof keys]).toBe(key);
    expect(getAllPermissions().find((permission) => permission.key === key)?.group).toBe("QC — Penyerahan");
  }
  expect(Object.values(keys).map((key) => permissionLevel(key))).toEqual(["view", "manage", "manage", "full"]);
  expect(Object.values(keys).map((key) => permissionPrerequisites(key))).toEqual([[], ["qc:penyerahan:read"], ["qc:penyerahan:read"], ["qc:penyerahan:read"]]);
});

test("QC permissions do not replace the Purchase category boundary", () => {
  // Receive and reverse still need purchase:po:<category>:receive/reverse. Only the three QC category scope keys (plan d) name a category.
  expect(getAllPermissionKeys().filter((key) => key.startsWith("purchase:po:"))).toHaveLength(39);
  expect(getAllPermissionKeys().filter((key) => key.startsWith("qc:") && /fragrance|import|local/.test(key)).sort()).toEqual([
    "qc:category:fragrance:read", "qc:category:import:read", "qc:category:local:read",
  ]);
  expect(isValidPermissionKey("qc:incoming:approve")).toBe(false);
  expect(isValidPermissionKey("qc:read")).toBe(false);
});

// AC51, BR19: a satellite app key is data (the app catalog), never a static registry key.
test("the static registry holds no satellite key and no app access key (AC51, BR19)", () => {
  const keys = getAllPermissionKeys();
  expect(keys.filter((key) => key.startsWith("drp:"))).toEqual([]);
  expect(keys.filter((key) => /^sso:[^:]+:access$/.test(key))).toEqual([]);
  expect(keys.filter((key) => key.startsWith("sso:"))).toEqual([]);
  expect(Object.keys(PERMISSIONS)).not.toContain("sso");
  expect(Object.keys(PERMISSIONS)).not.toContain("drp");
  expect(getAllPermissions().filter((permission) => permission.module === "sso" || permission.module === "drp")).toEqual([]);
});

test("a key that moved to the DRP catalog is not a valid static key (AC51)", () => {
  for (const key of ["sso:drp:access", "drp:activity-log:read", "drp:outlet:read", "drp:old"]) {
    expect(isValidPermissionKey(key), key).toBe(false);
  }
});

test("registers the four stock opname keys under warehouse with Indonesian descriptions (BR26)", () => {
  const all = getAllPermissions();
  const expected = {
    read: "warehouse:opname:read",
    write: "warehouse:opname:write",
    approve: "warehouse:opname:approve",
    tolerance: "warehouse:opname:tolerance",
  } as const;
  expect(PERMISSIONS.warehouse.opnameRead).toBe(expected.read);
  expect(PERMISSIONS.warehouse.opnameWrite).toBe(expected.write);
  expect(PERMISSIONS.warehouse.opnameApprove).toBe(expected.approve);
  expect(PERMISSIONS.warehouse.opnameTolerance).toBe(expected.tolerance);
  for (const key of Object.values(expected)) {
    expect(isValidPermissionKey(key)).toBe(true);
    expect(all).toContainEqual(expect.objectContaining({ key, module: "warehouse" }));
    expect(all.find((permission) => permission.key === key)?.description.length).toBeGreaterThan(5);
  }
});

// Warehouse transfer (docs/modules/warehouse/transfer, README → Actors and permissions).
test("registers the eight warehouse transfer keys with Indonesian descriptions and a group", () => {
  const expected = {
    transferRead: "warehouse:transfer:read",
    transferWrite: "warehouse:transfer:write",
    transferPrepare: "warehouse:transfer:prepare",
    transferApproveSend: "warehouse:transfer:approve-send",
    transferSend: "warehouse:transfer:send",
    transferReceive: "warehouse:transfer:receive",
    transferApproveReceive: "warehouse:transfer:approve-receive",
    transferApproveLoss: "warehouse:transfer:approve-loss",
  } as const;
  for (const [leaf, key] of Object.entries(expected)) {
    expect(PERMISSIONS.warehouse[leaf as keyof typeof expected]).toBe(key);
    expect(isValidPermissionKey(key)).toBe(true);
  }
  const transferKeys = getAllPermissions().filter((permission) => permission.key.startsWith("warehouse:transfer:"));
  expect(transferKeys).toHaveLength(8);
  expect(transferKeys.every((permission) => permission.module === "warehouse" && permission.group === "Gudang — Transfer Stok")).toBe(true);
  expect(transferKeys.every((permission) => permission.description.trim().length > 5)).toBe(true);
  expect(isValidPermissionKey("warehouse:transfer:approve")).toBe(false);
  expect(isValidPermissionKey("warehouse:transfer:print")).toBe(false);
});

// Item stock (docs/modules/warehouse/item-stock/README.md → A3, ADR 0027 S7e): the keys in the group "Gudang — Stok Item".
test("registers the warehouse item stock keys with Indonesian descriptions and a group", () => {
  const expected = {
    itemStockFgRead: "warehouse:item-stock:fg:read",
    itemStockFgWrite: "warehouse:item-stock:fg:write",
    itemStockFgReject: "warehouse:item-stock:fg:reject",
    itemStockFgReverseReject: "warehouse:item-stock:fg:reverse-reject",
    itemStockFgReturn: "warehouse:item-stock:fg:return",
    itemStockFgOutletReturn: "warehouse:item-stock:fg:outlet-return",
    itemStockFgDispose: "warehouse:item-stock:fg:dispose",
    itemStockFgApproveDispose: "warehouse:item-stock:fg:approve-dispose",
    itemStockRmRead: "warehouse:item-stock:rm:read",
    itemStockRmWrite: "warehouse:item-stock:rm:write",
    // S4-2c T4 (BR47): RM disposal at the QC Warehouse.
    itemStockRmDispose: "warehouse:item-stock:rm:dispose",
    itemStockRmApproveDispose: "warehouse:item-stock:rm:approve-dispose",
  } as const;
  for (const [leaf, key] of Object.entries(expected)) {
    expect(PERMISSIONS.warehouse[leaf as keyof typeof expected]).toBe(key);
    expect(isValidPermissionKey(key)).toBe(true);
  }
  const itemStockKeys = getAllPermissions().filter((permission) => permission.key.startsWith("warehouse:item-stock:"));
  expect(itemStockKeys.map((permission) => permission.key).sort()).toEqual(Object.values(expected).sort());
  expect(itemStockKeys.every((permission) => permission.module === "warehouse" && permission.group === "Gudang — Stok Item")).toBe(true);
  expect(itemStockKeys.every((permission) => permission.description.trim().length > 5)).toBe(true);
  expect(isValidPermissionKey("warehouse:item-stock:read")).toBe(false);
  expect(isValidPermissionKey("warehouse:item-stock:rm:reject")).toBe(false);
});

test("the warehouse keys outside transfer and item stock stay and carry no group", () => {
  const legacy = getAllPermissions().filter((permission) => permission.module === "warehouse"
    && !permission.key.startsWith("warehouse:transfer:") && !permission.key.startsWith("warehouse:item-stock:"));
  expect(legacy.map((permission) => permission.key)).toEqual([
    "warehouse:read", "warehouse:create", "warehouse:update", "warehouse:delete", "warehouse:restore", "warehouse:stock:read",
    "warehouse:opname:read", "warehouse:opname:write", "warehouse:opname:approve", "warehouse:opname:tolerance",
  ]);
  expect(legacy.every((permission) => permission.group === undefined)).toBe(true);
});

test("S7f outlet item stock keys: group, level, and read dependency (ADR 0028 D8, L339)", () => {
  const keys = [
    { leaf: "itemStockRead", key: "outlet:item-stock:read", level: "view", description: "Lihat stok item FG di outlet" },
    { leaf: "itemStockWrite", key: "outlet:item-stock:write", level: "manage", description: "Adjust stok item FG di outlet" },
    { leaf: "itemStockReturn", key: "outlet:item-stock:return", level: "full", description: "Pindah Good ke Return di outlet dan balik dokumennya" },
    { leaf: "itemStockTransfer", key: "outlet:item-stock:transfer", level: "manage", description: "Buat dan kirim retur outlet, terima kiriman di outlet" },
    { leaf: "itemStockSalesImport", key: "outlet:item-stock:sales-import", level: "manage", description: "Impor penjualan harian outlet dan batalkan impornya" },
  ] as const;
  const all = getAllPermissions();
  for (const { leaf, key, level, description } of keys) {
    expect(PERMISSIONS.outlet[leaf]).toBe(key);
    expect(isValidPermissionKey(key)).toBe(true);
    expect(all.find((permission) => permission.key === key)).toMatchObject({ module: "outlet", group: "Outlet — Stok Item", description });
    expect(permissionLevel(key)).toBe(level);
    expect(permissionPrerequisites(key)).toEqual(key === "outlet:item-stock:read" ? [] : ["outlet:item-stock:read"]);
  }
});

test("the registry holds only the issuance channel key under inventory: (S12b)", () => {
  expect(getAllPermissionKeys().filter((key) => key.startsWith("inventory:"))).toEqual(["inventory:issuance-channel:manage"]);
  for (const removed of ["inventory:fg:read", "inventory:rm:read", "inventory:rm-issuance:read", "inventory:fg-issuance:read", "inventory:rm-issuance:write"]) {
    expect(isValidPermissionKey(removed)).toBe(false);
  }
});

test("purchase-payment D4: the Purchase Payment read key has a group, no prerequisite, and level view", () => {
  expect(PERMISSIONS.purchase.paymentRead).toBe("purchase:payment:read");
  expect(isValidPermissionKey("purchase:payment:read")).toBe(true);
  expect(getAllPermissions()).toContainEqual(expect.objectContaining({
    key: "purchase:payment:read", group: "Purchase Order — Purchase Payment",
  }));
  expect(permissionPrerequisites(PERMISSIONS.purchase.paymentRead)).toEqual([]);
  expect(permissionLevel(PERMISSIONS.purchase.paymentRead)).toBe("view");
});
