import { describe, expect, test } from "bun:test";
import { PERMISSIONS, isValidPermissionKey } from "./permissions.js";
import { buildWarehouseReadKey } from "./scoped-keys.js";
import { WAREHOUSE_ACCESS_REQUIRED_KEYS } from "./warehouse-access.js";
import {
  WAREHOUSE_ROLES,
  WAREHOUSE_ROLE_LABELS,
  WAREHOUSE_ROLE_PRESETS,
  warehouseRoleKeys,
  warehouseRoleOf,
} from "./warehouse-roles.js";

// docs/modules/warehouse/ux-flow/README.md BR13, BR14, AC15, AC16, AB5 (C9). A preset only selects keys.
const WAREHOUSE = PERMISSIONS.warehouse;

const HEAD_KEYS = [
  WAREHOUSE.transferRead,
  WAREHOUSE.opnameRead,
  WAREHOUSE.transferWrite,
  WAREHOUSE.transferPrepare,
  WAREHOUSE.transferSend,
  WAREHOUSE.transferReceive,
  WAREHOUSE.opnameWrite,
  WAREHOUSE.transferApproveSend,
  WAREHOUSE.transferApproveReceive,
  WAREHOUSE.transferApproveLoss,
  WAREHOUSE.opnameApprove,
];

describe("WAREHOUSE_ROLE_PRESETS (BR13)", () => {
  test("lists the three presets in order", () => {
    expect([...WAREHOUSE_ROLES]).toEqual(["view", "staff", "head"]);
    expect(Object.keys(WAREHOUSE_ROLE_PRESETS)).toEqual(["view", "staff", "head"]);
  });

  test("AC15: Kepala Gudang holds the eleven keys of BR13 and no opname tolerance key", () => {
    expect([...WAREHOUSE_ROLE_PRESETS.head].sort()).toEqual([...HEAD_KEYS].sort());
    expect(WAREHOUSE_ROLE_PRESETS.head).toHaveLength(11);
    expect(WAREHOUSE_ROLE_PRESETS.head).not.toContain(WAREHOUSE.opnameTolerance);
  });

  test("Lihat saja is transfer read and opname read", () => {
    expect([...WAREHOUSE_ROLE_PRESETS.view].sort()).toEqual([WAREHOUSE.opnameRead, WAREHOUSE.transferRead].sort());
  });

  test("Staf Gudang is Lihat saja plus transfer write, prepare, send, receive and opname write", () => {
    expect([...WAREHOUSE_ROLE_PRESETS.staff].sort()).toEqual(
      [
        WAREHOUSE.transferRead,
        WAREHOUSE.opnameRead,
        WAREHOUSE.transferWrite,
        WAREHOUSE.transferPrepare,
        WAREHOUSE.transferSend,
        WAREHOUSE.transferReceive,
        WAREHOUSE.opnameWrite,
      ].sort(),
    );
  });

  test("each preset contains the previous one", () => {
    for (const key of WAREHOUSE_ROLE_PRESETS.view) expect(WAREHOUSE_ROLE_PRESETS.staff).toContain(key);
    for (const key of WAREHOUSE_ROLE_PRESETS.staff) expect(WAREHOUSE_ROLE_PRESETS.head).toContain(key);
  });

  test("no preset holds a duplicate, a master key, a Cakupan key, or the tolerance key", () => {
    for (const role of WAREHOUSE_ROLES) {
      const keys = WAREHOUSE_ROLE_PRESETS[role];
      expect(new Set(keys).size).toBe(keys.length);
      for (const key of keys) {
        expect(isValidPermissionKey(key)).toBe(true);
        expect(WAREHOUSE_ACCESS_REQUIRED_KEYS).toContain(key);
        expect(key).not.toBe(WAREHOUSE.opnameTolerance);
      }
    }
  });

  test("the labels are the Indonesian names of the Role editor", () => {
    expect(WAREHOUSE_ROLE_LABELS).toEqual({
      view: "Lihat saja",
      staff: "Staf Gudang",
      head: "Kepala Gudang",
      custom: "Kustom",
    });
  });
});

describe("warehouseRoleKeys (BR13)", () => {
  test("returns the keys of the preset", () => {
    for (const role of WAREHOUSE_ROLES) expect(warehouseRoleKeys(role)).toEqual([...WAREHOUSE_ROLE_PRESETS[role]]);
  });

  test("returns a copy: a caller cannot change the preset", () => {
    const keys = warehouseRoleKeys("view");
    keys.push(WAREHOUSE.opnameTolerance);
    expect(warehouseRoleKeys("view")).not.toContain(WAREHOUSE.opnameTolerance);
    expect(WAREHOUSE_ROLE_PRESETS.view).not.toContain(WAREHOUSE.opnameTolerance);
  });

  test("round trip: the keys of a preset read back as that preset", () => {
    for (const role of WAREHOUSE_ROLES) expect(warehouseRoleOf(warehouseRoleKeys(role))).toBe(role);
  });
});

describe("warehouseRoleOf (BR14, AC15, AC16, AB5)", () => {
  test("AC15: a Role with Cakupan gfg-sby and the Kepala Gudang keys is Kepala Gudang", () => {
    const keys = [buildWarehouseReadKey("gfg-sby"), ...warehouseRoleKeys("head")];
    expect(warehouseRoleOf(keys)).toBe("head");
    expect(keys).not.toContain(WAREHOUSE.opnameTolerance);
  });

  test("AC16: clearing warehouse:transfer:approve-loss gives Kustom", () => {
    const keys = warehouseRoleKeys("head").filter((key) => key !== WAREHOUSE.transferApproveLoss);
    expect(warehouseRoleOf(keys)).toBe("custom");
  });

  test("AC16: only transfer read and opname read gives Lihat saja", () => {
    expect(warehouseRoleOf([WAREHOUSE.transferRead, WAREHOUSE.opnameRead])).toBe("view");
  });

  test("Staf Gudang is read back as staff", () => {
    expect(warehouseRoleOf(warehouseRoleKeys("staff"))).toBe("staff");
  });

  test("AB5: a key set that no preset matches is Kustom", () => {
    expect(warehouseRoleOf([WAREHOUSE.transferWrite])).toBe("custom");
    expect(warehouseRoleOf([WAREHOUSE.transferRead])).toBe("custom");
    expect(warehouseRoleOf([WAREHOUSE.transferRead, WAREHOUSE.opnameRead, WAREHOUSE.opnameApprove])).toBe("custom");
  });

  test("a preset plus the tolerance key is Kustom: the tolerance key is in no preset", () => {
    expect(warehouseRoleOf([...warehouseRoleKeys("head"), WAREHOUSE.opnameTolerance])).toBe("custom");
    expect(warehouseRoleOf([WAREHOUSE.opnameTolerance])).toBe("custom");
  });

  test("a set with none of the twelve keys has no Peran Gudang", () => {
    expect(warehouseRoleOf([])).toBeNull();
    expect(warehouseRoleOf([WAREHOUSE.read, WAREHOUSE.stockRead, buildWarehouseReadKey("gfg-sby")])).toBeNull();
    expect(warehouseRoleOf(["supplier:read"])).toBeNull();
  });

  test("Cakupan and Level keys do not change the result", () => {
    const outside = [
      WAREHOUSE.read,
      buildWarehouseReadKey("gfg-sby"),
      WAREHOUSE.stockRead,
      WAREHOUSE.create,
      WAREHOUSE.update,
      WAREHOUSE.delete,
      WAREHOUSE.restore,
      "supplier:read",
    ];
    for (const role of WAREHOUSE_ROLES) expect(warehouseRoleOf([...outside, ...warehouseRoleKeys(role)])).toBe(role);
    expect(warehouseRoleOf([...outside, WAREHOUSE.transferWrite])).toBe("custom");
    expect(warehouseRoleOf(outside)).toBeNull();
  });

  test("the order and a duplicate of a key do not change the result", () => {
    const reversed = [...warehouseRoleKeys("head")].reverse();
    expect(warehouseRoleOf(reversed)).toBe("head");
    expect(warehouseRoleOf([...reversed, WAREHOUSE.transferRead])).toBe("head");
  });

  test("takes any iterable of keys", () => {
    expect(warehouseRoleOf(new Set(warehouseRoleKeys("staff")))).toBe("staff");
  });
});
